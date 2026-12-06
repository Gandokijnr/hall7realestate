REVOKE SELECT ON public.property_transactions FROM anon, authenticated;
GRANT SELECT (id, reference_number, prospect_id, customer_id, advisor_id, project_id, stage, standard_price,
  approved_amount, final_price, concession_status, application_status, offer_status, payment_status, agreement_status,
  documentation_status, created_at, updated_at) ON public.property_transactions TO authenticated;

CREATE FUNCTION public.erp_set_payment_policy(policy text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE previous jsonb;
BEGIN
  IF NOT public.erp_has_permission('manage_users') THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;
  IF policy IS NULL OR policy NOT IN ('full','initial') THEN RAISE EXCEPTION 'Invalid payment policy'; END IF;
  SELECT value INTO STRICT previous FROM public.system_settings WHERE key='agreement_payment_policy' FOR UPDATE;
  UPDATE public.system_settings SET value=to_jsonb(policy) WHERE key='agreement_payment_policy';
  INSERT INTO public.audit_logs(action,entity,user_id,user_role,old_value,new_value)
  VALUES ('set_payment_policy','system_settings',auth.uid(),public.erp_role(),previous,to_jsonb(policy));
END;
$$;
REVOKE ALL ON FUNCTION public.erp_set_payment_policy(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.erp_set_payment_policy(text) TO authenticated;
