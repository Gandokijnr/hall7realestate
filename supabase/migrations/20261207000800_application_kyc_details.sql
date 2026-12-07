ALTER TABLE public.application_forms ADD COLUMN IF NOT EXISTS kyc_details jsonb NOT NULL DEFAULT '{}'::jsonb;

CREATE OR REPLACE FUNCTION public.erp_save_application_kyc(target uuid, command text, payload jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $application_kyc$
DECLARE
  details jsonb := payload->'kyc';
  result jsonb;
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
  IF command IN ('application_submit','kyc_record') AND (payload->>'passportPath') !~* '\.(jpg|png)$' THEN
    RAISE EXCEPTION 'Choose a JPG or PNG passport photograph' USING ERRCODE='22023';
  END IF;

  -- Existing actions authorize the actor, lock the sale and enforce application status and document requirements.
  IF command='application_save_draft' THEN
    result := public.erp_save_application_draft(target,payload->'applicationDraft');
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
