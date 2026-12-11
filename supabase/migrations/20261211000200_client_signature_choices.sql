ALTER TABLE public.application_forms
  ADD COLUMN IF NOT EXISTS signature_method text NOT NULL DEFAULT 'typed_name'
    CHECK (signature_method IN ('typed_name','signed_copy'));

DO $$
DECLARE
  definition text := pg_get_functiondef('erp_private.erp_sales_action(uuid,text,jsonb)'::regprocedure);
  original text;
BEGIN
  original := definition;
  definition := replace(definition,
    $old$IF command IN ('accept_standard','application_submit','offer_accept','offer_decline') AND$old$,
    $new$IF command IN ('accept_standard','application_submit','offer_accept','offer_decline','offer_record_signature') AND$new$);
  definition := replace(definition,
    $old$IF command IN ('record_standard_acceptance','record_approved_price_acceptance','offer_record_signature','kyc_record') AND$old$,
    $new$IF command IN ('record_standard_acceptance','record_approved_price_acceptance','kyc_record') AND$new$);
  definition := replace(definition,
    $old$ARRAY['address','idType','idNumber','kinName','kinPhone','kinRelationship','signature']$old$,
    $new$ARRAY['address','idType','idNumber','kinName','kinPhone','kinRelationship']$new$);
  definition := replace(definition,
    $old$IF coalesce((data->>'declaration')::boolean,false) IS NOT TRUE OR EXISTS ($old$,
    $new$IF coalesce((data->>'declaration')::boolean,false) IS NOT TRUE
        OR coalesce(data->>'signatureMethod','') NOT IN ('typed_name','signed_copy')
        OR (data->>'signatureMethod'='typed_name' AND
          (nullif(btrim(data->>'signature'),'') IS NULL OR length(btrim(data->>'signature')) > 150))
        OR (data->>'signatureMethod'='signed_copy' AND path IS NULL)
        OR EXISTS ($new$);
  definition := replace(definition,
    $old$next_of_kin_relationship = data->>'kinRelationship', signature_name = data->>'signature',$old$,
    $new$next_of_kin_relationship = data->>'kinRelationship', signature_name = CASE WHEN data->>'signatureMethod'='typed_name' THEN btrim(data->>'signature') END,
        signature_method = data->>'signatureMethod',$new$);
  definition := replace(definition,
    $old$declaration_accepted = true, advisor_signed_copy = (command='kyc_record'), supporting_path = coalesce(path,supporting_path),$old$,
    $new$declaration_accepted = true, advisor_signed_copy = false,
        supporting_path = CASE WHEN data->>'signatureMethod'='signed_copy' THEN coalesce(path,supporting_path) ELSE NULL END,$new$);
  IF definition = original
    OR position($check$signature_method = data->>'signatureMethod'$check$ in definition) = 0
    OR position($check$signatureMethod'='signed_copy' AND path IS NULL$check$ in definition) = 0
    OR position($check$offer_record_signature') AND$check$ in definition) = 0
    OR position($check$offer_record_signature','kyc_record') AND$check$ in definition) > 0
    OR position($check$ARRAY['address','idType','idNumber','kinName','kinPhone','kinRelationship','signature']$check$ in definition) > 0 THEN
    RAISE EXCEPTION 'Could not safely update sales action signature rules: unchanged=%, app_update=%, app_validation=%, customer_role=%',
      definition=original,
      position($check$signature_method = data->>'signatureMethod'$check$ in definition),
      position($check$signatureMethod'='signed_copy' AND path IS NULL$check$ in definition),
      position($check$offer_record_signature') AND$check$ in definition);
  END IF;
  EXECUTE definition;
END;
$$;

CREATE OR REPLACE FUNCTION public.erp_require_client_offer_signature() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF (NEW.status, NEW.transaction_id, NEW.acceptance_method, NEW.signer_name,
        NEW.signed_offer_path, NEW.customer_acknowledged_at)
      IS NOT DISTINCT FROM
       (OLD.status, OLD.transaction_id, OLD.acceptance_method, OLD.signer_name,
        OLD.signed_offer_path, OLD.customer_acknowledged_at) THEN
      RETURN NEW;
    END IF;
  END IF;

  IF NEW.acceptance_method IS NULL OR NEW.acceptance_method NOT IN ('customer_portal','signed_copy')
    OR (NEW.acceptance_method='customer_portal' AND (
      NEW.signed_offer_path IS NOT NULL OR nullif(btrim(NEW.signer_name), '') IS NULL
    ))
    OR (NEW.acceptance_method='signed_copy' AND NEW.signed_offer_path IS NULL)
    OR NEW.customer_acknowledged_at IS NULL
    OR public.erp_role() IS DISTINCT FROM 'customer'
    OR NOT EXISTS (
      SELECT 1 FROM public.property_transactions AS sale
      JOIN public.customers AS customer ON customer.id = sale.customer_id
      WHERE sale.id = NEW.transaction_id AND customer.profile_id = auth.uid()
    ) THEN
    RAISE EXCEPTION 'Only the client can sign their offer letter' USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.erp_save_client_application_draft(target uuid, payload jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  actor uuid := auth.uid();
  sale public.property_transactions;
  customer public.customers;
  data jsonb := payload->'application';
  application public.application_forms;
BEGIN
  SELECT * INTO sale FROM public.property_transactions WHERE id=target FOR UPDATE;
  SELECT * INTO customer FROM public.customers WHERE id=sale.customer_id;
  IF public.erp_role() IS DISTINCT FROM 'customer' OR customer.profile_id IS DISTINCT FROM actor
    OR NOT public.erp_can_read_sale(sale.advisor_id,sale.customer_id,sale.stage) THEN
    RAISE EXCEPTION 'Only the client can complete the application' USING ERRCODE='42501';
  END IF;
  SELECT * INTO application FROM public.application_forms
    WHERE transaction_id=sale.id AND status IN ('draft','correction_requested') FOR UPDATE;
  IF application.id IS NULL OR (sale.stage <> 'application' AND NOT EXISTS (
    SELECT FROM public.offer_letters WHERE transaction_id=sale.id AND issued_at IS NOT NULL
  )) THEN
    RAISE EXCEPTION 'Application is unavailable for editing';
  END IF;
  IF jsonb_typeof(data) IS DISTINCT FROM 'object'
    OR EXISTS (
      SELECT FROM unnest(ARRAY['address','idType','idNumber','kinName','kinPhone','kinRelationship']) field
      WHERE nullif(btrim(data->>field),'') IS NULL OR length(btrim(data->>field)) > 500
    )
    OR length(coalesce(data->>'arrangement','')) > 300 THEN
    RAISE EXCEPTION 'Complete the application details before downloading';
  END IF;
  UPDATE public.application_forms SET
    address=data->>'address', id_type=data->>'idType', id_number=data->>'idNumber',
    next_of_kin_name=data->>'kinName', next_of_kin_phone=data->>'kinPhone',
    next_of_kin_relationship=data->>'kinRelationship',
    payment_arrangement=CASE WHEN sale.stage='application'
      THEN coalesce(nullif(btrim(data->>'arrangement'),''),payment_arrangement)
      ELSE payment_arrangement END,
    updated_at=now()
  WHERE id=application.id;
  RETURN jsonb_build_object('saved',true);
END;
$$;

REVOKE ALL ON FUNCTION public.erp_save_client_application_draft(uuid,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.erp_save_client_application_draft(uuid,jsonb) TO authenticated;
