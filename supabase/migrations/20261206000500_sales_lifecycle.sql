CREATE TABLE public.system_settings (
  key text PRIMARY KEY,
  value jsonb NOT NULL
);
ALTER TABLE public.system_settings ENABLE ROW LEVEL SECURITY;
INSERT INTO public.system_settings VALUES ('agreement_payment_policy','"full"');

CREATE TABLE public.payment_verifications (
  payment_id uuid PRIMARY KEY REFERENCES public.payments(id),
  officer_id uuid NOT NULL REFERENCES public.profiles(id),
  verified_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.payment_verifications ENABLE ROW LEVEL SECURITY;
CREATE UNIQUE INDEX erp_unique_transfer ON public.payments(transaction_id, lower(bank_transfer_reference))
  WHERE bank_transfer_reference IS NOT NULL;
ALTER TABLE public.document_versions ADD COLUMN snapshot jsonb;
ALTER TABLE public.document_signatures ADD COLUMN integrity_hash text;
CREATE UNIQUE INDEX erp_document_version ON public.document_versions(entity,entity_id,version);

INSERT INTO public.role_permissions (role_id,permission_id)
SELECT r.id,p.id FROM public.roles r, public.permissions p
WHERE r.key = 'admin_officer' AND p.key IN ('issue_documents','review_requests','sign_documents','manage_projects')
ON CONFLICT DO NOTHING;

INSERT INTO storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
VALUES
  ('application-documents','application-documents',false,10485760,ARRAY['application/pdf','image/jpeg','image/png']),
  ('payment-evidence','payment-evidence',false,10485760,ARRAY['application/pdf','image/jpeg','image/png']),
  ('investment-documents','investment-documents',false,10485760,ARRAY['application/pdf'])
ON CONFLICT (id) DO NOTHING;
ALTER TABLE public.application_forms ADD COLUMN supporting_path text;
ALTER TABLE public.application_forms ADD COLUMN customer_correction text;

CREATE FUNCTION public.erp_sales_action(target uuid, command text, payload jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  actor uuid := auth.uid();
  actor_role text := public.erp_role();
  sale public.property_transactions;
  customer public.customers;
  application public.application_forms;
  offer public.offer_letters;
  payment public.payments;
  agreement public.sales_agreements;
  investment public.investment_documents;
  prospect public.prospects;
  next_stage text;
  department text;
  details jsonb;
  document uuid;
  amount numeric(16,2);
  verified numeric(16,2);
  path text := nullif(payload->>'path','');
  bucket text;
  recipients text[];
  comment text := left(payload->>'comment',2000);
  data jsonb := payload->'application';
BEGIN
  SELECT * INTO sale FROM public.property_transactions WHERE id = target FOR UPDATE;
  IF actor_role IS NULL OR sale.id IS NULL OR public.erp_can_read_sale(sale.advisor_id, sale.customer_id, sale.stage) IS NOT TRUE THEN
    RAISE EXCEPTION 'Transaction access denied' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO customer FROM public.customers WHERE id = sale.customer_id;
  SELECT * INTO prospect FROM public.prospects WHERE id = sale.prospect_id;
  next_stage := sale.stage;

  IF command IN ('accept_standard','application_submit','offer_accept','offer_decline') AND
    (actor_role <> 'customer' OR customer.profile_id IS DISTINCT FROM actor) THEN
    RAISE EXCEPTION 'Only the customer can perform this action' USING ERRCODE = '42501';
  END IF;
  IF command IN ('application_review','application_return','offer_issue','offer_reissue','agreement_admin_sign','agreement_admin_return')
      AND actor_role <> 'admin_officer' THEN
    RAISE EXCEPTION 'Administration authorization required' USING ERRCODE = '42501';
  END IF;
  IF command IN ('payment_verify','agreement_finance_sign','agreement_finance_return')
      AND actor_role <> 'finance_officer' THEN
    RAISE EXCEPTION 'Finance authorization required' USING ERRCODE = '42501';
  END IF;
  IF command IN ('agreement_submit','application_open') AND (actor_role <> 'ia' OR sale.advisor_id <> actor) THEN
    RAISE EXCEPTION 'Assigned advisor authorization required' USING ERRCODE = '42501';
  END IF;
  IF command IN ('investment_prepare','investment_ready','investment_issue','investment_correction')
      AND (actor_role <> 'legal_officer' OR NOT public.erp_has_permission('issue_documents')) THEN
    RAISE EXCEPTION 'Legal authorization required' USING ERRCODE = '42501';
  END IF;
  IF command = 'payment_submit' AND NOT ((actor_role = 'customer' AND customer.profile_id = actor)
    OR (actor_role = 'ia' AND sale.advisor_id = actor)) THEN
    RAISE EXCEPTION 'Only the customer or assigned advisor can submit payment evidence' USING ERRCODE = '42501';
  END IF;

  bucket := CASE command WHEN 'application_submit' THEN 'application-documents'
    WHEN 'payment_submit' THEN 'payment-evidence' WHEN 'investment_prepare' THEN 'investment-documents' END;
  IF path IS NOT NULL AND (bucket IS NULL OR split_part(path,'/',1) <> sale.id::text
    OR split_part(path,'/',2) <> actor::text OR NOT EXISTS (
      SELECT FROM storage.objects o WHERE o.bucket_id = bucket AND o.name = path
    )) THEN RAISE EXCEPTION 'Invalid document attachment'; END IF;

  CASE command
    WHEN 'accept_standard' THEN
      IF sale.stage NOT IN ('prospect','concession') OR
        (sale.stage = 'concession' AND sale.concession_status NOT IN ('rejected','customer_declined')) THEN
        RAISE EXCEPTION 'Standard price acceptance is unavailable';
      END IF;
      next_stage := 'application';
      UPDATE public.property_transactions SET final_price = standard_price, application_status = 'draft' WHERE id = sale.id;
      UPDATE public.application_forms SET agreed_price = sale.standard_price,updated_at = now()
      WHERE transaction_id = sale.id AND status = 'draft';
      UPDATE public.prospects SET price_accepted = true WHERE id = prospect.id;
    WHEN 'application_open' THEN
      IF sale.stage <> 'application' OR sale.final_price IS NULL OR sale.application_status <> 'draft' THEN
        RAISE EXCEPTION 'Accept a price before opening the application';
      END IF;
      INSERT INTO public.application_forms(transaction_id,full_name,email,phone,address,agreed_price,payment_arrangement)
      VALUES (sale.id, customer.full_name, customer.email, customer.phone, customer.address, sale.final_price, prospect.payment_arrangement)
      ON CONFLICT (transaction_id) DO NOTHING RETURNING id INTO document;
      IF document IS NULL THEN RETURN jsonb_build_object('stage',sale.stage); END IF;
    WHEN 'application_submit' THEN
      SELECT * INTO application FROM public.application_forms WHERE transaction_id = sale.id;
      IF sale.stage <> 'application' OR application.id IS NULL OR application.status NOT IN ('draft','correction_requested') THEN
        RAISE EXCEPTION 'Application is unavailable for editing';
      END IF;
      IF coalesce((data->>'declaration')::boolean,false) IS NOT TRUE OR EXISTS (
        SELECT FROM unnest(ARRAY['address','idType','idNumber','kinName','kinPhone','kinRelationship','signature']) field
        WHERE nullif(btrim(data->>field),'') IS NULL OR length(data->>field) > 500
      ) THEN RAISE EXCEPTION 'Complete the application and declaration'; END IF;
      UPDATE public.application_forms SET submitted_by = actor, address = data->>'address', id_type = data->>'idType',
        id_number = data->>'idNumber', next_of_kin_name = data->>'kinName', next_of_kin_phone = data->>'kinPhone',
        next_of_kin_relationship = data->>'kinRelationship', signature_name = data->>'signature',
        payment_arrangement = coalesce(nullif(left(data->>'arrangement',300),''), payment_arrangement),
        declaration_accepted = true, supporting_path = coalesce(path,supporting_path),
        status = CASE application.status WHEN 'draft' THEN 'submitted' ELSE 'resubmitted' END, updated_at = now()
      WHERE id = application.id RETURNING jsonb_build_object('status',status) INTO details;
      UPDATE public.property_transactions SET application_status = details->>'status' WHERE id = sale.id;
      recipients := ARRAY['admin_officer','finance_officer'];
    WHEN 'application_review', 'application_return' THEN
      IF sale.stage <> 'application' OR sale.application_status NOT IN ('submitted','resubmitted') THEN
        RAISE EXCEPTION 'A submitted application is required';
      END IF;
      UPDATE public.application_forms SET staff_remarks = comment, updated_at = now(),
        customer_correction = CASE command WHEN 'application_return' THEN comment ELSE NULL END,
        status = CASE command WHEN 'application_review' THEN 'reviewed' ELSE 'correction_requested' END
      WHERE transaction_id = sale.id RETURNING jsonb_build_object('status',status) INTO details;
      UPDATE public.property_transactions SET application_status = details->>'status' WHERE id = sale.id;
      IF command = 'application_review' THEN next_stage := 'offer_letter'; END IF;
    WHEN 'offer_issue', 'offer_reissue' THEN
      IF sale.stage <> 'offer_letter' OR sale.application_status <> 'reviewed' THEN RAISE EXCEPTION 'Review the application first'; END IF;
      SELECT * INTO offer FROM public.offer_letters WHERE transaction_id = sale.id ORDER BY version DESC LIMIT 1;
      IF command = 'offer_issue' AND offer.id IS NOT NULL OR command = 'offer_reissue' AND offer.id IS NULL THEN
        RAISE EXCEPTION 'Invalid offer version';
      END IF;
      IF nullif(btrim(payload->>'terms'),'') IS NULL OR length(payload->>'terms') > 4000 THEN RAISE EXCEPTION 'Offer terms are required'; END IF;
      SELECT * INTO application FROM public.application_forms WHERE transaction_id = sale.id;
      INSERT INTO public.offer_letters(transaction_id,offer_reference,version,customer_name,customer_address,project_name,
        interested_unit,agreed_price,payment_arrangement,terms,status,issued_by,issued_at)
      SELECT sale.id,public.next_reference_number('OFR'),coalesce(offer.version,0)+1,application.full_name,application.address,p.name,
        prospect.interested_unit,sale.final_price,application.payment_arrangement,payload->>'terms','issued',actor,now()
      FROM public.property_projects p WHERE p.id = sale.project_id RETURNING * INTO offer;
      INSERT INTO public.document_versions(entity,entity_id,version,snapshot,created_by)
      VALUES ('offer_letter',offer.id,offer.version,to_jsonb(offer),actor);
      UPDATE public.property_transactions SET offer_status = 'issued' WHERE id = sale.id;
      recipients := ARRAY['finance_officer'];
    WHEN 'offer_accept', 'offer_decline' THEN
      SELECT * INTO offer FROM public.offer_letters WHERE transaction_id = sale.id ORDER BY version DESC LIMIT 1;
      IF sale.stage <> 'offer_letter' OR offer.status IS DISTINCT FROM 'issued'
        OR (payload->>'recordId')::uuid IS DISTINCT FROM offer.id THEN RAISE EXCEPTION 'No matching issued offer'; END IF;
      UPDATE public.offer_letters SET status = CASE command WHEN 'offer_accept' THEN 'customer_accepted' ELSE 'customer_declined' END,
        customer_acknowledged_at = now() WHERE id = offer.id RETURNING jsonb_build_object('status',status) INTO details;
      UPDATE public.property_transactions SET offer_status = details->>'status' WHERE id = sale.id;
      IF command = 'offer_accept' THEN next_stage := 'payment'; END IF;
    WHEN 'payment_submit' THEN
      IF sale.stage NOT IN ('payment','sales_agreement','documentation','completed') OR sale.offer_status <> 'customer_accepted'
        OR path IS NULL OR nullif(btrim(payload->>'reference'),'') IS NULL OR length(payload->>'reference') > 120 THEN
        RAISE EXCEPTION 'An accepted offer and payment evidence are required';
      END IF;
      amount := (payload->>'amount')::numeric(16,2);
      IF amount IS NULL OR amount <= 0 OR amount > sale.final_price THEN RAISE EXCEPTION 'Invalid payment amount'; END IF;
      INSERT INTO public.payments(transaction_id,submitted_by,payment_type,amount,bank_transfer_reference,evidence_path)
      VALUES (sale.id,actor,payload->>'paymentType',amount,btrim(payload->>'reference'),path)
      RETURNING id INTO document;
      recipients := ARRAY['finance_officer'];
    WHEN 'payment_verify' THEN
      IF NOT public.erp_has_permission('verify_payments') THEN RAISE EXCEPTION 'Payment verification forbidden' USING ERRCODE = '42501'; END IF;
      SELECT * INTO payment FROM public.payments WHERE id = (payload->>'recordId')::uuid AND transaction_id = sale.id FOR UPDATE;
      IF payment.status = 'verified' THEN RETURN jsonb_build_object('stage',sale.stage); END IF;
      IF payment.status IS DISTINCT FROM 'pending' OR sale.offer_status <> 'customer_accepted' THEN
        RAISE EXCEPTION 'A pending payment is required';
      END IF;
      SELECT coalesce(sum(p.amount),0) INTO verified FROM public.payments p WHERE transaction_id = sale.id AND status = 'verified';
      IF verified + payment.amount > sale.final_price THEN RAISE EXCEPTION 'Payment exceeds the outstanding balance'; END IF;
      verified := verified + payment.amount;
      UPDATE public.payments SET status = 'verified', verified_by = actor, verified_at = now(),
        verification_remarks = comment WHERE id = payment.id;
      INSERT INTO public.payment_verifications(payment_id,officer_id) VALUES (payment.id,actor);
      INSERT INTO public.payment_receipts(payment_id,receipt_number,amount,issued_by)
      VALUES (payment.id,public.next_reference_number('RCT'),payment.amount,actor);
      UPDATE public.property_transactions SET payment_status = CASE WHEN verified = sale.final_price THEN 'full' ELSE 'partial' END
      WHERE id = sale.id;
      IF sale.stage = 'payment' AND (verified = sale.final_price OR
        (SELECT value FROM public.system_settings WHERE key = 'agreement_payment_policy') = '"initial"'::jsonb) THEN next_stage := 'sales_agreement'; END IF;
      recipients := ARRAY['admin_officer'];
      details := jsonb_build_object('payment',payment.id,'amount',payment.amount,'verified_total',verified);
    WHEN 'agreement_submit' THEN
      IF sale.stage <> 'sales_agreement' OR sale.payment_status = 'pending' THEN RAISE EXCEPTION 'Required payment is missing'; END IF;
      SELECT coalesce(sum(p.amount),0) INTO verified FROM public.payments p WHERE transaction_id = sale.id AND status = 'verified';
      INSERT INTO public.sales_agreements(transaction_id,prepared_by,status) VALUES (sale.id,actor,'submitted')
      ON CONFLICT (transaction_id) DO UPDATE SET version = sales_agreements.version + 1,status = 'submitted',
        admin_signed_by = NULL, admin_signed_at = NULL, finance_signed_by = NULL, finance_signed_at = NULL,
        admin_comments = NULL, finance_comments = NULL, updated_at = now()
      WHERE sales_agreements.status IN ('draft','returned') RETURNING * INTO agreement;
      IF agreement.id IS NULL THEN RAISE EXCEPTION 'Agreement cannot be edited during review'; END IF;
      SELECT * INTO application FROM public.application_forms WHERE transaction_id = sale.id;
      SELECT jsonb_build_object('transaction',sale.reference_number,'customer',application.full_name,
        'address',application.address,'project',p.name,'unit',prospect.interested_unit,'price',sale.final_price,'paid',verified,
        'balance',sale.final_price-verified,'arrangement',application.payment_arrangement,
        'advisor',(SELECT concat_ws(' ', first_name, last_name) FROM public.profiles WHERE id=actor),'additional_information',comment)
      INTO details FROM public.property_projects p WHERE p.id = sale.project_id;
      INSERT INTO public.document_versions(entity,entity_id,version,snapshot,created_by)
      VALUES ('sales_agreement',agreement.id,agreement.version,details,actor);
      UPDATE public.property_transactions SET agreement_status = 'submitted' WHERE id = sale.id;
      recipients := ARRAY['admin_officer','finance_officer'];
      details := jsonb_build_object('version',agreement.version);
    WHEN 'agreement_admin_sign', 'agreement_finance_sign', 'agreement_admin_return', 'agreement_finance_return' THEN
      SELECT * INTO agreement FROM public.sales_agreements WHERE transaction_id = sale.id;
      IF sale.stage <> 'sales_agreement' OR agreement.status NOT IN ('submitted','admin_signed','finance_signed')
        OR (payload->>'version')::integer IS DISTINCT FROM agreement.version THEN
        RAISE EXCEPTION 'The agreement version is unavailable for review';
      END IF;
      department := CASE actor_role WHEN 'admin_officer' THEN 'administration' ELSE 'finance' END;
      IF command LIKE '%_return' THEN
        UPDATE public.sales_agreements SET status = 'returned',updated_at = now(),
          admin_comments = CASE WHEN department='administration' THEN comment ELSE admin_comments END,
          finance_comments = CASE WHEN department='finance' THEN comment ELSE finance_comments END
        WHERE id = agreement.id;
        UPDATE public.property_transactions SET agreement_status = 'returned' WHERE id = sale.id;
      ELSE
        IF NOT public.erp_has_permission('sign_documents') THEN RAISE EXCEPTION 'Signing forbidden' USING ERRCODE = '42501'; END IF;
        INSERT INTO public.document_signatures(agreement_id,agreement_version,department,signed_by,signed_by_role,comments,integrity_hash)
        SELECT agreement.id,agreement.version,department,actor,actor_role,comment,
          encode(sha256(convert_to(snapshot::text,'UTF8')),'hex')
        FROM public.document_versions WHERE entity = 'sales_agreement' AND entity_id = agreement.id AND version = agreement.version
        ON CONFLICT DO NOTHING RETURNING id INTO document;
        IF document IS NULL THEN RAISE EXCEPTION 'This version was already signed or is missing'; END IF;
        IF department = 'administration' THEN
          UPDATE public.sales_agreements SET admin_signed_by=actor,admin_signed_at=now(),admin_comments=comment WHERE id = agreement.id;
        ELSE
          UPDATE public.sales_agreements SET finance_signed_by=actor,finance_signed_at=now(),finance_comments=comment WHERE id = agreement.id;
        END IF;
        UPDATE public.sales_agreements SET status = CASE WHEN admin_signed_at IS NOT NULL AND finance_signed_at IS NOT NULL
          THEN 'internally_complete' WHEN admin_signed_at IS NOT NULL THEN 'admin_signed' ELSE 'finance_signed' END,
          updated_at = now() WHERE id = agreement.id RETURNING * INTO agreement;
        UPDATE public.property_transactions SET agreement_status = agreement.status WHERE id = sale.id;
        IF agreement.status = 'internally_complete' THEN
          next_stage := 'documentation';
          UPDATE public.property_transactions SET documentation_status = 'pending' WHERE id = sale.id;
          recipients := ARRAY['legal_officer'];
        END IF;
      END IF;
    WHEN 'investment_prepare' THEN
      IF sale.stage NOT IN ('documentation','completed') OR sale.agreement_status <> 'internally_complete'
        OR path IS NULL OR nullif(btrim(payload->>'title'),'') IS NULL OR length(payload->>'title') > 150 THEN
        RAISE EXCEPTION 'A signed agreement and investment document are required';
      END IF;
      INSERT INTO public.investment_documents(transaction_id,title,status,file_path)
      VALUES (sale.id,btrim(payload->>'title'),'in_progress',path) RETURNING id INTO document;
      INSERT INTO public.document_versions(entity,entity_id,version,file_path,created_by)
      VALUES ('investment_document',document,1,path,actor);
      UPDATE public.property_transactions SET documentation_status='in_progress' WHERE id=sale.id AND stage='documentation';
    WHEN 'investment_ready','investment_issue' THEN
      IF sale.stage NOT IN ('documentation','completed') OR sale.agreement_status <> 'internally_complete' THEN
        RAISE EXCEPTION 'An internally completed sales agreement is required';
      END IF;
      SELECT * INTO investment FROM public.investment_documents
      WHERE id=(payload->>'recordId')::uuid AND transaction_id=sale.id;
      IF (command='investment_issue' AND investment.status='issued') OR (command='investment_ready' AND investment.status='ready') THEN
        RETURN jsonb_build_object('stage',sale.stage,'recordId',investment.id);
      END IF;
      IF command='investment_ready' THEN
        IF investment.status IS DISTINCT FROM 'in_progress' THEN RAISE EXCEPTION 'A draft investment document is required'; END IF;
        UPDATE public.investment_documents SET status='ready' WHERE id=investment.id;
        UPDATE public.property_transactions SET documentation_status='ready' WHERE id=sale.id AND stage='documentation';
      ELSE
        IF investment.status IS DISTINCT FROM 'ready' THEN RAISE EXCEPTION 'Mark the investment document ready first'; END IF;
        UPDATE public.investment_documents SET status='issued',issued_by=actor,issued_at=now() WHERE id=investment.id;
        IF NOT EXISTS(SELECT FROM public.investment_documents WHERE transaction_id=sale.id AND status<>'issued') THEN
          UPDATE public.property_transactions SET documentation_status='issued' WHERE id=sale.id;
          next_stage := 'completed';
        END IF;
      END IF;
      document := investment.id;
      recipients := ARRAY['admin_officer'];
    WHEN 'investment_correction' THEN
      IF sale.stage <> 'documentation' OR nullif(btrim(comment),'') IS NULL THEN
        RAISE EXCEPTION 'A pending legal review and correction message are required';
      END IF;
      recipients := ARRAY['admin_officer'];
    ELSE RAISE EXCEPTION 'Unknown transaction action';
  END CASE;

  UPDATE public.property_transactions SET stage = next_stage,updated_at = now() WHERE id = sale.id;
  IF next_stage <> sale.stage THEN
    UPDATE public.prospects SET status = next_stage,updated_at = now() WHERE id = sale.prospect_id;
    INSERT INTO public.transaction_stage_history(transaction_id,from_stage,to_stage,performed_by,performed_by_role)
    VALUES (sale.id,sale.stage,next_stage,actor,actor_role);
  END IF;
  INSERT INTO public.audit_logs(action,entity,entity_id,user_id,user_role,old_value,new_value,remarks)
  VALUES (command,'property_transaction',sale.id,actor,actor_role,jsonb_build_object('stage',sale.stage),
    jsonb_build_object('stage',next_stage,'details',details),comment);
  INSERT INTO public.notifications(user_id,title,body,link,entity,entity_id)
  SELECT p.id,initcap(replace(command,'_',' ')),sale.reference_number,'/transactions/'||sale.id,'property_transaction',sale.id
  FROM public.profiles p WHERE p.status = 'active' AND p.id <> actor
    AND (p.id = sale.advisor_id OR p.system_role = ANY(recipients)
      OR (p.id = customer.profile_id AND command IN ('application_open','application_return','offer_issue','offer_reissue','payment_verify','investment_issue')));
  RETURN jsonb_build_object('stage',next_stage,'recordId',document);
END;
$$;
REVOKE ALL ON FUNCTION public.erp_sales_action(uuid,text,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.erp_sales_action(uuid,text,jsonb) TO authenticated;
