CREATE OR REPLACE FUNCTION public.erp_save_application_kyc(target uuid, command text, payload jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $application_kyc$
DECLARE
  details jsonb := payload->'kyc';
  result jsonb;
  actor uuid := auth.uid();
  sale public.property_transactions;
  supporting text := nullif(payload->>'path','');
  photo text := nullif(payload->>'passportPath','');
  attachment text;
BEGIN
  IF command NOT IN ('application_save_draft','application_submit','kyc_record') OR command IS NULL THEN
    RAISE EXCEPTION 'Invalid application action' USING ERRCODE='22023';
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
  IF photo !~* '\.(jpg|png)$' THEN
    RAISE EXCEPTION 'Choose a JPG or PNG passport photograph' USING ERRCODE='22023';
  END IF;

  -- Existing actions authorize the actor, lock the sale and enforce application status and document requirements.
  IF command='application_save_draft' THEN
    SELECT * INTO sale FROM public.property_transactions WHERE id=target FOR UPDATE;
    IF public.erp_role() IS DISTINCT FROM 'ia' OR sale.id IS NULL OR sale.advisor_id IS DISTINCT FROM actor THEN
      RAISE EXCEPTION 'Only the assigned advisor can help fill this application' USING ERRCODE='42501';
    END IF;
    FOREACH attachment IN ARRAY ARRAY[supporting,photo] LOOP
      IF attachment IS NOT NULL AND (split_part(attachment,'/',1) <> target::text
        OR split_part(attachment,'/',2) <> actor::text OR NOT EXISTS (
          SELECT 1 FROM storage.objects o WHERE o.bucket_id='application-documents' AND o.name=attachment
        )) THEN RAISE EXCEPTION 'Invalid KYC attachment' USING ERRCODE='22023'; END IF;
    END LOOP;
    IF NOT EXISTS (SELECT 1 FROM public.application_forms WHERE transaction_id=target) THEN
      PERFORM public.erp_sales_action(target,'application_open','{}'::jsonb);
    END IF;
    result := public.erp_save_application_draft(target,payload->'applicationDraft');
    UPDATE public.application_forms
    SET supporting_path=coalesce(supporting,supporting_path),passport_path=coalesce(photo,passport_path)
    WHERE transaction_id=target
    RETURNING supporting_path,passport_path INTO supporting,photo;
    IF supporting = photo THEN
      RAISE EXCEPTION 'Attach the passport photograph and supporting KYC document as separate files' USING ERRCODE='22023';
    END IF;
  ELSE
    result := public.erp_sales_action(target,command,payload-'kyc');
  END IF;
  IF details IS NOT NULL THEN
    UPDATE public.application_forms SET kyc_details=details WHERE transaction_id=target;
  END IF;
  RETURN result;
END;
$application_kyc$;

REVOKE ALL ON FUNCTION public.erp_save_application_kyc(uuid,text,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.erp_save_application_kyc(uuid,text,jsonb) TO authenticated;
