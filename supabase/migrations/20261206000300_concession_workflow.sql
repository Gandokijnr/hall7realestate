ALTER TABLE public.concession_requests DROP CONSTRAINT concession_requests_transaction_id_key;
CREATE INDEX erp_concession_transaction_versions ON public.concession_requests(transaction_id,created_at DESC,id DESC);

CREATE FUNCTION public.erp_concession(target uuid, command text, payload jsonb) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  actor uuid := auth.uid();
  actor_role text := public.erp_role();
  sale public.property_transactions;
  item public.concession_requests;
  next_status text;
  next_stage text;
  event_name text := command;
  recipients text[];
  decision text;
  amount numeric(16,2) := nullif(payload->>'amount', '')::numeric;
  comment text := left(payload->>'comment', 2000);
  customer_profile uuid;
BEGIN
  SELECT * INTO sale FROM public.property_transactions WHERE id = target FOR UPDATE;
  IF actor_role IS NULL OR sale.id IS NULL
     OR public.erp_can_read_sale(sale.advisor_id, sale.customer_id, sale.stage) IS NOT TRUE THEN
    RAISE EXCEPTION 'Concession access denied' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO item FROM public.concession_requests WHERE transaction_id = sale.id
    ORDER BY created_at DESC,id DESC LIMIT 1;
  SELECT profile_id INTO customer_profile FROM public.customers WHERE id = sale.customer_id;

  next_stage := sale.stage;
  IF command = 'submit' OR command = 'resubmit' THEN
    IF actor_role <> 'ia' OR sale.advisor_id <> actor THEN
      RAISE EXCEPTION 'Only the assigned advisor can submit' USING ERRCODE = '42501';
    END IF;
    IF item.status = 'submitted_to_hod' AND item.proposed_amount = amount THEN RETURN item.id; END IF;
    IF (sale.stage NOT IN ('prospect','concession') AND NOT (
         command = 'submit' AND sale.stage = 'application' AND sale.application_status = 'draft'
       )) OR amount IS NULL OR amount <= 0 OR amount >= sale.standard_price
       OR nullif(btrim(payload->>'reason'), '') IS NULL OR length(payload->>'reason') > 2000
       OR (command = 'submit' AND item.id IS NOT NULL AND item.status NOT IN ('rejected','customer_declined','customer_accepted'))
       OR (command = 'resubmit' AND item.status IS DISTINCT FROM 'returned_for_clarification') THEN
      RAISE EXCEPTION 'Invalid concession submission';
    END IF;
    IF command = 'submit' THEN
      INSERT INTO public.concession_requests(transaction_id, standard_price_at_request, proposed_amount, reason, remarks, created_by, status)
      VALUES (sale.id, sale.standard_price, amount, payload->>'reason', comment, actor, 'submitted_to_hod')
      RETURNING * INTO item;
    ELSE
      UPDATE public.concession_requests SET proposed_amount = amount, counteroffer_amount = NULL,
        reason = payload->>'reason', remarks = comment WHERE id = item.id;
    END IF;
    next_status := 'submitted_to_hod';
    next_stage := 'concession';
    event_name := CASE command WHEN 'submit' THEN 'submitted' ELSE 'resubmitted' END;
    recipients := ARRAY['hod','admin_officer','finance_officer'];
  ELSIF item.id IS NULL OR sale.stage <> 'concession' THEN
    IF command = 'customer_accept' AND item.customer_decision = 'accepted' AND customer_profile = actor THEN RETURN item.id; END IF;
    RAISE EXCEPTION 'There is no active concession';
  ELSIF command IN ('hod_forward','hod_return') THEN
    IF actor_role <> 'hod' OR NOT public.erp_has_permission('forward_requests') THEN
      RAISE EXCEPTION 'Only the supervising HOD can review' USING ERRCODE = '42501';
    END IF;
    IF item.status NOT IN ('submitted_to_hod','under_hod_review') THEN RAISE EXCEPTION 'Concession is outside HOD review'; END IF;
    next_status := CASE command WHEN 'hod_forward' THEN 'pending_director_approval' ELSE 'returned_for_clarification' END;
    event_name := CASE command WHEN 'hod_forward' THEN 'hod_forwarded' ELSE 'hod_returned' END;
    IF command = 'hod_forward' THEN recipients := ARRAY['director','coo','admin_officer','finance_officer']; END IF;
    UPDATE public.concession_requests SET hod_remarks = comment WHERE id = item.id;
  ELSIF command IN ('director_approve','director_reject','director_counteroffer','director_return') THEN
    IF actor_role <> 'director' OR NOT public.erp_has_permission('approve_concessions') THEN
      RAISE EXCEPTION 'Only an authorized Director can decide' USING ERRCODE = '42501';
    END IF;
    IF (command = 'director_approve' AND item.approved_at IS NOT NULL AND item.approved_amount IS NOT NULL)
       OR (command = 'director_reject' AND item.status = 'rejected') THEN RETURN item.id; END IF;
    IF item.status NOT IN ('pending_director_approval','counteroffer_proposed') THEN
      RAISE EXCEPTION 'Concession is outside Director review';
    END IF;
    CASE command
      WHEN 'director_approve' THEN
        amount := coalesce(item.counteroffer_amount, item.proposed_amount);
        next_status := 'awaiting_customer_acceptance';
        decision := 'approved';
        event_name := 'director_approved';
        UPDATE public.concession_requests SET approved_amount = amount, approved_by = actor, approved_at = now() WHERE id = item.id;
        recipients := ARRAY['hod','admin_officer','finance_officer','coo'];
      WHEN 'director_reject' THEN
        amount := NULL;
        next_status := 'rejected';
        decision := 'rejected';
        event_name := 'director_rejected';
      WHEN 'director_counteroffer' THEN
        IF amount IS NULL OR amount <= 0 OR amount >= sale.standard_price THEN RAISE EXCEPTION 'Invalid counteroffer'; END IF;
        IF item.counteroffer_amount = amount AND item.status = 'counteroffer_proposed' THEN RETURN item.id; END IF;
        next_status := 'counteroffer_proposed';
        decision := 'counteroffer';
        UPDATE public.concession_requests SET counteroffer_amount = amount WHERE id = item.id;
      WHEN 'director_return' THEN
        next_status := 'returned_for_clarification';
        decision := 'returned';
        event_name := 'director_returned';
    END CASE;
    INSERT INTO public.concession_approvals(concession_id, director_id, decision, amount, comment)
    VALUES (item.id, actor, decision, amount, comment);
  ELSIF command IN ('customer_accept','customer_decline') THEN
    IF actor_role <> 'customer' OR customer_profile IS DISTINCT FROM actor THEN
      RAISE EXCEPTION 'Only the customer can decide' USING ERRCODE = '42501';
    END IF;
    next_status := CASE command WHEN 'customer_accept' THEN 'customer_accepted' ELSE 'customer_declined' END;
    IF item.status = next_status THEN RETURN item.id; END IF;
    IF item.status <> 'awaiting_customer_acceptance' OR item.approved_amount IS NULL THEN
      RAISE EXCEPTION 'No approved price awaits a customer decision';
    END IF;
    IF command = 'customer_accept' THEN next_stage := 'application'; END IF;
    amount := item.approved_amount;
    event_name := next_status;
    UPDATE public.concession_requests SET customer_decision = CASE command WHEN 'customer_accept' THEN 'accepted' ELSE 'declined' END,
      customer_decision_at = now() WHERE id = item.id;
  ELSE
    RAISE EXCEPTION 'Unknown concession command';
  END IF;

  UPDATE public.concession_requests SET status = next_status, updated_at = now() WHERE id = item.id;
  UPDATE public.property_transactions SET stage = next_stage, concession_status = next_status, updated_at = now(),
    approved_amount = CASE WHEN command = 'director_approve' THEN amount WHEN command = 'submit' THEN NULL ELSE approved_amount END,
    final_price = CASE WHEN command = 'customer_accept' THEN amount ELSE NULL END,
    application_status = CASE WHEN command = 'customer_accept' THEN 'draft' ELSE application_status END,
    proposed_amount = CASE WHEN command IN ('submit','resubmit') THEN amount ELSE proposed_amount END
  WHERE id = sale.id;
  IF command = 'customer_accept' THEN
    UPDATE public.application_forms SET agreed_price = amount,updated_at = now() WHERE transaction_id = sale.id AND status = 'draft';
  END IF;
  UPDATE public.prospects SET status = CASE WHEN next_stage = 'application' THEN 'application' ELSE 'in_concession' END WHERE id = sale.prospect_id;
  INSERT INTO public.concession_negotiations(concession_id, actor_id, actor_role, event_type, amount, comment)
  VALUES (item.id, actor, actor_role, event_name, amount, comment);
  IF next_stage <> sale.stage THEN
    INSERT INTO public.transaction_stage_history(transaction_id, from_stage, to_stage, performed_by, performed_by_role)
    VALUES (sale.id, sale.stage, next_stage, actor, actor_role);
  END IF;
  INSERT INTO public.audit_logs(action, entity, entity_id, user_id, user_role, old_value, new_value, remarks)
  VALUES (event_name, 'concession', item.id, actor, actor_role, jsonb_build_object('status', item.status),
          jsonb_build_object('status', next_status, 'amount', amount), comment);
  INSERT INTO public.notifications(user_id, title, body, link, entity, entity_id)
  SELECT p.id, 'Concession updated', sale.reference_number || ' · ' || replace(next_status, '_', ' '),
         '/transactions/' || sale.id, 'concession', item.id
  FROM public.profiles p
  WHERE p.status = 'active' AND p.id <> actor AND
    (p.id = sale.advisor_id OR (command = 'director_approve' AND p.id = customer_profile)
     OR (p.system_role = ANY(recipients) AND (p.system_role <> 'hod' OR EXISTS (
       SELECT 1 FROM public.department_members m WHERE m.profile_id = sale.advisor_id AND m.supervisor_id = p.id
     ))));
  RETURN item.id;
END;
$$;
REVOKE ALL ON FUNCTION public.erp_concession(uuid,text,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.erp_concession(uuid,text,jsonb) TO authenticated;
