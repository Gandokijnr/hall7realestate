ALTER TABLE public.concession_requests ADD COLUMN counteroffer_token uuid,
  ADD COLUMN counteroffer_message text,
  ADD COLUMN counteroffer_reply text CHECK (counteroffer_reply IN ('accepted','declined'));
ALTER TABLE public.concession_negotiations DROP CONSTRAINT concession_negotiations_event_type_check,
  ADD CONSTRAINT concession_negotiations_event_type_check CHECK (event_type IN (
    'submitted','hod_comment','hod_returned','hod_forwarded','director_approved','director_rejected',
    'director_counteroffer','director_returned','director_recommended','admin_escalated','coo_approved','coo_rejected','coo_returned',
    'customer_accepted','customer_declined','resubmitted','customer_counteroffer_accepted','customer_counteroffer_declined'));
UPDATE public.permissions SET description='Give the final decision on a negotiated property price' WHERE key='approve_concessions';
DELETE FROM public.role_permissions WHERE permission_id=(SELECT id FROM public.permissions WHERE key='finalize_concessions');

-- Return undecided concessions to the Director; keep the earlier recommendations in the decision history.
WITH queued AS (
  SELECT DISTINCT ON (c.transaction_id) c.id,c.transaction_id,c.status
  FROM public.concession_requests c JOIN public.property_transactions t ON t.id=c.transaction_id
  WHERE c.status IN ('awaiting_admin_escalation','pending_coo_approval')
    AND t.stage='concession' AND t.concession_status=c.status
  ORDER BY c.transaction_id,c.created_at DESC,c.id DESC
), changed AS (
  UPDATE public.concession_requests c SET status='pending_director_approval',counteroffer_amount=NULL,updated_at=now()
  FROM queued q WHERE c.id=q.id RETURNING c.id,c.transaction_id,q.status
), sales AS (
  UPDATE public.property_transactions t SET concession_status='pending_director_approval',updated_at=now()
  FROM changed c WHERE t.id=c.transaction_id RETURNING t.id,t.reference_number,c.id AS concession_id
), audit AS (
  INSERT INTO public.audit_logs(action,entity,entity_id,old_value,new_value)
  SELECT 'return_for_director_decision','concession',id,jsonb_build_object('status',status),
    jsonb_build_object('status','pending_director_approval') FROM changed
)
INSERT INTO public.notifications(user_id,title,body,link,entity,entity_id)
SELECT p.id,'Concession awaiting Director approval',s.reference_number,'/transactions/' || s.id,'concession',s.concession_id
FROM sales s CROSS JOIN public.profiles p WHERE p.system_role='director' AND p.status='active';

UPDATE public.concession_requests SET counteroffer_token=gen_random_uuid() WHERE status='counteroffer_proposed';

CREATE OR REPLACE FUNCTION public.erp_concession(target uuid, command text, payload jsonb) RETURNS uuid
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
  sale := (SELECT erp_row FROM public.property_transactions AS erp_row WHERE id = target FOR UPDATE);
  IF actor_role IS NULL OR sale.id IS NULL
     OR public.erp_can_read_sale(sale.advisor_id, sale.customer_id, sale.stage) IS NOT TRUE THEN
    RAISE EXCEPTION 'Concession access denied' USING ERRCODE = '42501';
  END IF;
  item := (SELECT erp_row FROM public.concession_requests AS erp_row WHERE transaction_id = sale.id
    ORDER BY created_at DESC,id DESC LIMIT 1);
  customer_profile := (SELECT profile_id FROM public.customers WHERE id = sale.customer_id);

  next_stage := sale.stage;
  IF command = 'submit' OR command = 'resubmit' THEN
    IF actor_role <> 'ia' OR sale.advisor_id <> actor THEN
      RAISE EXCEPTION 'Only the assigned advisor can submit' USING ERRCODE = '42501';
    END IF;
    IF item.status = 'submitted_to_hod' AND item.proposed_amount = amount THEN RETURN item.id; END IF;
    IF (sale.stage NOT IN ('prospect','concession') AND NOT (
         command = 'submit' AND (sale.stage = 'application' AND sale.application_status = 'draft'
           OR sale.stage = 'offer_letter' AND sale.offer_status IS NULL AND coalesce(sale.application_status,'draft') = 'draft')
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
      UPDATE public.concession_requests SET proposed_amount = amount, counteroffer_amount = NULL,counteroffer_token=NULL,counteroffer_reply=NULL,counteroffer_message=NULL,
        reason = payload->>'reason', remarks = comment WHERE id = item.id;
    END IF;
    next_status := 'submitted_to_hod';
    next_stage := 'concession';
    event_name := CASE command WHEN 'submit' THEN 'submitted' ELSE 'resubmitted' END;
    recipients := ARRAY['hod','admin_officer','finance_officer'];
  ELSIF item.id IS NULL OR sale.stage <> 'concession' THEN
    IF command = 'customer_accept' AND item.customer_decision = 'accepted' AND customer_profile = actor THEN RETURN item.id; END IF;
    IF command='director_approve' AND actor_role='director' AND public.erp_has_permission('approve_concessions')
      AND item.status='customer_accepted' AND item.approved_by=actor THEN RETURN item.id; END IF;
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
    IF (command = 'director_approve' AND item.status = 'awaiting_customer_acceptance')
       OR (command = 'director_reject' AND item.status = 'rejected') THEN RETURN item.id; END IF;
    IF item.status NOT IN ('pending_director_approval','counteroffer_proposed') THEN
      RAISE EXCEPTION 'Concession is outside Director review';
    END IF;
    CASE command
      WHEN 'director_approve' THEN
        amount := coalesce(item.counteroffer_amount, item.proposed_amount);
        IF item.status='counteroffer_proposed' THEN RAISE EXCEPTION 'Wait for the client to reply to the current counteroffer'; END IF;
        decision := 'approved';
        event_name := 'director_approved';
        next_status := 'awaiting_customer_acceptance';
        IF item.counteroffer_reply='accepted' THEN
          next_status := 'customer_accepted';
          next_stage := 'application';
        END IF;
        UPDATE public.concession_requests SET approved_amount=amount,approved_by=actor,approved_at=now(),
          customer_decision=CASE WHEN next_status='customer_accepted' THEN 'accepted' ELSE NULL END,
          customer_decision_at=CASE WHEN next_status='customer_accepted' THEN item.updated_at ELSE NULL END
        WHERE id=item.id;
        recipients := ARRAY['hod','admin_officer','finance_officer','coo'];
      WHEN 'director_reject' THEN
        amount := NULL;
        next_status := 'rejected';
        decision := 'rejected';
        event_name := 'director_rejected';
      WHEN 'director_counteroffer' THEN
        IF amount IS NULL OR amount <= 0 OR amount >= sale.standard_price THEN RAISE EXCEPTION 'Invalid counteroffer'; END IF;
        IF item.counteroffer_amount=amount AND item.status='counteroffer_proposed'
          AND item.counteroffer_message IS NOT DISTINCT FROM comment THEN RETURN item.id; END IF;
        next_status := 'counteroffer_proposed';
        decision := 'counteroffer';
        recipients := ARRAY['hod','admin_officer'];
        UPDATE public.concession_requests SET counteroffer_amount=amount,counteroffer_token=gen_random_uuid(),
          counteroffer_reply=NULL,counteroffer_message=comment WHERE id=item.id;
      WHEN 'director_return' THEN
        next_status := 'returned_for_clarification';
        decision := 'returned';
        event_name := 'director_returned';
    END CASE;
    INSERT INTO public.concession_approvals(concession_id, decided_by, decided_by_role, decision, amount, comment)
    VALUES (item.id, actor, actor_role, decision, amount, comment);
  ELSIF command IN ('customer_counteroffer_accept','customer_counteroffer_decline') THEN
    IF actor_role <> 'customer' OR customer_profile IS DISTINCT FROM actor THEN
      RAISE EXCEPTION 'Only the client can reply to a counteroffer' USING ERRCODE='42501';
    END IF;
    IF item.counteroffer_token IS NULL OR payload->>'recordId' IS DISTINCT FROM item.counteroffer_token::text THEN
      RAISE EXCEPTION 'This counteroffer has changed. Reload the transaction.';
    END IF;
    decision := CASE command WHEN 'customer_counteroffer_accept' THEN 'accepted' ELSE 'declined' END;
    IF item.counteroffer_reply=decision THEN RETURN item.id; END IF;
    IF item.status <> 'counteroffer_proposed' OR item.counteroffer_amount IS NULL THEN
      RAISE EXCEPTION 'There is no counteroffer awaiting a reply';
    END IF;
    next_status := CASE decision WHEN 'accepted' THEN 'pending_director_approval' ELSE 'returned_for_clarification' END;
    event_name := CASE decision WHEN 'accepted' THEN 'customer_counteroffer_accepted' ELSE 'customer_counteroffer_declined' END;
    amount := item.counteroffer_amount;
    UPDATE public.concession_requests SET counteroffer_reply=decision WHERE id=item.id;
    recipients := ARRAY['director','hod','admin_officer'];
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
    IF command = 'customer_accept' THEN recipients := ARRAY['admin_officer']; END IF;
    UPDATE public.concession_requests SET customer_decision = CASE command WHEN 'customer_accept' THEN 'accepted' ELSE 'declined' END,
      customer_decision_at = now() WHERE id = item.id;
  ELSE
    RAISE EXCEPTION 'Unknown concession command';
  END IF;

  UPDATE public.concession_requests SET status = next_status, updated_at = now() WHERE id = item.id;
  UPDATE public.property_transactions SET stage = next_stage, concession_status = next_status, updated_at = now(),
    approved_amount = CASE WHEN command = 'director_approve' THEN amount WHEN command = 'submit' THEN NULL ELSE approved_amount END,
    final_price = CASE WHEN next_stage='application' THEN amount ELSE NULL END,
    application_status = CASE WHEN next_stage='application' THEN 'draft' ELSE application_status END,
    proposed_amount = CASE WHEN command IN ('submit','resubmit') THEN amount ELSE proposed_amount END
  WHERE id = sale.id;
  IF next_stage='application' THEN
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
    (p.id = sale.advisor_id OR (command IN ('director_approve','director_counteroffer') AND p.id=customer_profile)
     OR (p.system_role = ANY(recipients) AND (p.system_role <> 'hod' OR EXISTS (
       SELECT 1 FROM public.department_members m WHERE m.profile_id = sale.advisor_id AND m.supervisor_id = p.id
     ))));
  RETURN item.id;
END;
$$;
REVOKE ALL ON FUNCTION public.erp_concession(uuid,text,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.erp_concession(uuid,text,jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.erp_operational_metrics() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  WITH visible AS MATERIALIZED (
    SELECT t.* FROM public.property_transactions t
    WHERE public.erp_role() IN ('ia','hod','director','coo','admin_officer','finance_officer','legal_officer','super_admin')
      AND public.erp_can_read_sale(t.advisor_id,t.customer_id,t.stage)
  ),
  paid AS (
    SELECT p.transaction_id, coalesce(sum(p.amount) FILTER(WHERE p.status='verified'),0) AS verified,
      count(*) FILTER(WHERE p.status='pending') AS pending
    FROM public.payments p JOIN visible t ON t.id=p.transaction_id GROUP BY p.transaction_id
  ),
  concessions AS (
    SELECT c.* FROM public.concession_requests c JOIN visible t ON t.id=c.transaction_id
  )
  SELECT jsonb_build_object(
    'new_prospects',count(*) FILTER (WHERE t.stage='prospect'),
    'active_sales',count(*) FILTER (WHERE t.stage NOT IN ('prospect','completed')),
    'pending_applications',count(*) FILTER (WHERE t.stage='application'),
    'issued_offers',count(*) FILTER (WHERE t.offer_status IN ('issued','customer_accepted','customer_declined')),
    'pending_agreements',count(*) FILTER (WHERE t.stage='sales_agreement'),
    'pending_documentation',count(*) FILTER (WHERE t.stage='documentation'),
    'completed_sales',count(*) FILTER (WHERE t.stage='completed'),
    'pending_concessions',(SELECT count(*) FROM concessions WHERE status IN ('submitted_to_hod','under_hod_review','pending_director_approval','counteroffer_proposed','awaiting_admin_escalation','pending_coo_approval')),
    'director_queue',(SELECT count(*) FROM concessions WHERE status='pending_director_approval'),
    'counteroffers_awaiting_reply',(SELECT count(*) FROM concessions WHERE status='counteroffer_proposed'),
    'admin_concession_queue',(SELECT count(*) FROM concessions WHERE status='awaiting_admin_escalation'),
    'coo_concession_queue',(SELECT count(*) FROM concessions WHERE status='pending_coo_approval'),
    'approved_concessions',(SELECT count(*) FROM concessions WHERE approved_amount IS NOT NULL),
    'rejected_concessions',(SELECT count(*) FROM concessions WHERE status='rejected'),
    'proposed_concession_value',(SELECT coalesce(sum(discount_amount),0) FROM concessions),
    'approved_concession_value',(SELECT coalesce(sum(standard_price_at_request-approved_amount),0) FROM concessions),
    'pending_payments',coalesce(sum(p.pending),0),
    'partial_payments',count(*) FILTER(WHERE t.payment_status='partial'),
    'confirmed_payments',count(*) FILTER(WHERE t.payment_status IN ('partial','full')),
    'expected_revenue',coalesce(sum(t.final_price),0),
    'verified_revenue',coalesce(sum(p.verified),0),
    'outstanding',coalesce(sum(greatest(t.final_price-coalesce(p.verified,0),0)),0),
    'advisors',CASE WHEN public.erp_role()='hod' THEN (SELECT count(*) FROM public.department_members m
      JOIN public.departments d ON d.id=m.department_id JOIN public.profiles staff ON staff.id=m.profile_id
      WHERE m.supervisor_id=auth.uid() AND d.code='MS' AND staff.system_role='ia' AND staff.status='active') END,
    'unassigned_enquiries',CASE WHEN public.erp_role() IN ('hod','admin_officer')
      THEN (SELECT count(*) FROM public.customer_enquiries WHERE status='unassigned') END,
    'upcoming_inspections',CASE WHEN public.erp_role() IN ('ia','hod','admin_officer') THEN (
      SELECT count(*) FROM public.inspection_bookings i
      WHERE i.preferred_date >= (now() AT TIME ZONE 'Africa/Lagos')::date AND i.status NOT IN ('cancelled','completed')
        AND (public.erp_role()='admin_officer' OR (public.erp_role()='ia' AND i.assigned_advisor_id=auth.uid())
          OR (public.erp_role()='hod' AND (i.assigned_advisor_id IS NULL OR public.erp_supervises(i.assigned_advisor_id))))
    ) END
  ) FROM visible t LEFT JOIN paid p ON p.transaction_id=t.id;
$$;
REVOKE ALL ON FUNCTION public.erp_operational_metrics() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.erp_operational_metrics() TO authenticated;
