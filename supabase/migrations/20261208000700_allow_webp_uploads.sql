UPDATE storage.buckets
SET allowed_mime_types = array_append(allowed_mime_types, 'image/webp')
WHERE id IN ('application-documents','payment-evidence')
  AND NOT ('image/webp' = ANY(allowed_mime_types));

DO $$
DECLARE
  definition text := pg_get_functiondef('public.erp_save_application_kyc(uuid,text,jsonb)'::regprocedure);
BEGIN
  IF strpos(definition, '(jpg|png)$') = 0 THEN
    RAISE EXCEPTION 'Expected passport validation was not found. Apply the preceding KYC migrations first.';
  END IF;
  EXECUTE replace(replace(definition, '(jpg|png)$', '(jpg|png|webp)$'),
    'Choose a JPG or PNG passport photograph', 'Choose a JPG, PNG or WebP passport photograph');
END;
$$;
