CREATE OR REPLACE FUNCTION public.erp_save_application_draft(target uuid, payload jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $application_draft$
DECLARE
  actor uuid := auth.uid();
  sale public.property_transactions;
  application_id uuid;
BEGIN
  SELECT * INTO sale FROM public.property_transactions WHERE id=target FOR UPDATE;
  IF public.erp_role() IS DISTINCT FROM 'ia' OR sale.id IS NULL OR sale.advisor_id IS DISTINCT FROM actor THEN
    RAISE EXCEPTION 'Only the assigned advisor can help fill this application' USING ERRCODE='42501';
  END IF;
  IF sale.stage <> 'application' THEN RAISE EXCEPTION 'The transaction is not at the application stage'; END IF;
  IF jsonb_typeof(payload) IS DISTINCT FROM 'object' OR EXISTS (
    SELECT 1
    FROM (VALUES ('address',300),('idType',80),('idNumber',100),('kinName',150),
      ('kinPhone',30),('kinRelationship',100),('arrangement',300)) AS field(key,max_length)
    WHERE jsonb_typeof(payload->field.key) IS DISTINCT FROM 'string'
      OR length(btrim(payload->>field.key)) > field.max_length
  ) THEN RAISE EXCEPTION 'Check the application details'; END IF;

  UPDATE public.application_forms
  SET address=nullif(btrim(payload->>'address'),''),
      id_type=nullif(btrim(payload->>'idType'),''),
      id_number=nullif(btrim(payload->>'idNumber'),''),
      next_of_kin_name=nullif(btrim(payload->>'kinName'),''),
      next_of_kin_phone=nullif(btrim(payload->>'kinPhone'),''),
      next_of_kin_relationship=nullif(btrim(payload->>'kinRelationship'),''),
      payment_arrangement=nullif(btrim(payload->>'arrangement'),''),
      updated_at=now()
  WHERE transaction_id=target AND status IN ('draft','correction_requested')
  RETURNING id INTO application_id;
  IF application_id IS NULL THEN RAISE EXCEPTION 'The application must be open for editing'; END IF;

  INSERT INTO public.audit_logs(action,entity,entity_id,user_id,user_role)
  VALUES ('application_save_draft','property_transaction',target,actor,'ia');
  RETURN jsonb_build_object('stage',sale.stage,'recordId',application_id);
END;
$application_draft$;

REVOKE ALL ON FUNCTION public.erp_save_application_draft(uuid,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.erp_save_application_draft(uuid,jsonb) TO authenticated;
