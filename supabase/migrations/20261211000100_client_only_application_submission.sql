CREATE OR REPLACE FUNCTION public.erp_sales_action(target uuid, command text, payload jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  actor uuid := auth.uid();
  sale public.property_transactions;
  payment_id uuid;
  reason text := btrim(payload->>'comment');
  result jsonb;
BEGIN
  IF command IN ('application_save_draft','kyc_record') THEN
    RAISE EXCEPTION 'Only the client can complete and submit the application' USING ERRCODE='42501';
  END IF;

  IF command NOT IN ('payment_reject','agreement_finance_sign','agreement_finance_return','agreement_admin_sign') THEN
    RETURN erp_private.erp_sales_action(target,command,payload);
  END IF;

  IF public.erp_role() IS DISTINCT FROM
    (CASE WHEN command='agreement_admin_sign' THEN 'admin_officer' ELSE 'finance_officer' END) THEN
    RAISE EXCEPTION 'Action forbidden' USING ERRCODE='42501';
  END IF;
  SELECT * INTO sale FROM public.property_transactions WHERE id=target FOR UPDATE;
  IF sale.id IS NULL OR public.erp_can_read_sale(sale.advisor_id,sale.customer_id,sale.stage) IS NOT TRUE THEN
    RAISE EXCEPTION 'Action forbidden' USING ERRCODE='42501';
  END IF;

  IF command IN ('agreement_finance_sign','agreement_finance_return') AND NOT EXISTS (
    SELECT FROM public.sales_agreements WHERE transaction_id=sale.id
      AND version=(payload->>'version')::integer AND admin_signed_at IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Administration must approve this agreement version before Finance review';
  END IF;

  IF command <> 'payment_reject' THEN
    result := erp_private.erp_sales_action(target,command,payload);
    IF command='agreement_admin_sign' AND result->>'stage'='sales_agreement' THEN
      INSERT INTO public.notifications(user_id,title,body,link,entity,entity_id)
      SELECT id,'Agreement ready for Finance review',sale.reference_number,
        '/transactions/'||sale.id,'property_transaction',sale.id
      FROM public.profiles WHERE system_role='finance_officer' AND status='active';
    END IF;
    RETURN result;
  END IF;

  IF public.erp_has_permission('verify_payments') IS NOT TRUE THEN
    RAISE EXCEPTION 'Payment review forbidden' USING ERRCODE='42501';
  END IF;
  IF coalesce(length(reason),0) NOT BETWEEN 1 AND 2000 THEN
    RAISE EXCEPTION 'Enter a reason for rejecting the payment' USING ERRCODE='22023';
  END IF;
  UPDATE public.payments SET status='rejected', verified_by=actor, verified_at=now(), verification_remarks=reason
  WHERE id=(payload->>'recordId')::uuid AND transaction_id=sale.id AND status='pending'
  RETURNING id INTO payment_id;
  IF payment_id IS NULL THEN RAISE EXCEPTION 'A pending payment is required'; END IF;

  INSERT INTO public.audit_logs(action,entity,entity_id,user_id,user_role,old_value,new_value,remarks)
  VALUES (command,'property_transaction',sale.id,actor,'finance_officer',
    jsonb_build_object('payment',payment_id,'status','pending'),
    jsonb_build_object('payment',payment_id,'status','rejected'),reason);
  INSERT INTO public.notifications(user_id,title,body,link,entity,entity_id)
  SELECT p.id,'Payment evidence rejected',sale.reference_number,
    '/transactions/'||sale.id,'property_transaction',sale.id
  FROM public.profiles p WHERE p.status='active'
    AND (p.id=sale.advisor_id OR p.system_role='admin_officer'
      OR p.id=(SELECT profile_id FROM public.customers WHERE id=sale.customer_id));
  RETURN jsonb_build_object('stage',sale.stage,'recordId',payment_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.erp_save_application_kyc(target uuid, command text, payload jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $application_kyc$
DECLARE
  details jsonb := payload->'kyc';
  photo text := nullif(payload->>'passportPath','');
  result jsonb;
BEGIN
  IF command IS DISTINCT FROM 'application_submit' OR public.erp_role() IS DISTINCT FROM 'customer' THEN
    RAISE EXCEPTION 'Only the client can complete and submit the application' USING ERRCODE='42501';
  END IF;
  IF details IS NOT NULL AND (jsonb_typeof(details) IS DISTINCT FROM 'object'
    OR details - ARRAY['dateOfBirth','nationality','occupation','employer','city','state','lga'] <> '{}'::jsonb) THEN
    RAISE EXCEPTION 'Invalid KYC details' USING ERRCODE='22023';
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_each(details) AS field WHERE jsonb_typeof(field.value) <> 'string'
    OR length(field.value #>> '{}') > 150) THEN
    RAISE EXCEPTION 'Invalid KYC details' USING ERRCODE='22023';
  END IF;
  IF nullif(details->>'dateOfBirth','') IS NOT NULL AND (details->>'dateOfBirth')::date > current_date THEN
    RAISE EXCEPTION 'Date of birth cannot be in the future' USING ERRCODE='22023';
  END IF;
  IF photo IS NULL OR photo !~* '\.(jpg|png|webp)$' THEN
    RAISE EXCEPTION 'Choose a JPG, PNG or WebP passport photograph' USING ERRCODE='22023';
  END IF;

  result := public.erp_sales_action(target,command,payload-'kyc');
  IF details IS NOT NULL THEN
    UPDATE public.application_forms SET kyc_details=details WHERE transaction_id=target;
  END IF;
  RETURN result;
END;
$application_kyc$;

REVOKE ALL ON FUNCTION public.erp_save_application_draft(uuid,jsonb) FROM PUBLIC, anon, authenticated;
REVOKE INSERT, UPDATE ON public.application_forms FROM authenticated;
