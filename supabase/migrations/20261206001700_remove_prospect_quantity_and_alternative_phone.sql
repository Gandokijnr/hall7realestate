-- Run this migration in full, from DO through the final $remove_lead_fields$;.
-- The column drops and both function updates run as one statement.
DO $remove_lead_fields$
BEGIN
  EXECUTE $sales_action_definition$

CREATE OR REPLACE FUNCTION public.erp_sales_action(target uuid, command text, payload jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  actor uuid := auth.uid();
  actor_role text := public.erp_role();
  sale public.property_transactions;
  customer public.customers;
  application public.application_forms;
  offer public.offer_letters;
  payment public.payments;
  first_receipt uuid;
  client_account uuid;
  bank jsonb;
  initial_deposit numeric(16,2);
  passport text := nullif(payload->>'passportPath','');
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
  sale := (SELECT erp_row FROM public.property_transactions AS erp_row WHERE id = target FOR UPDATE);
  IF actor_role IS NULL OR sale.id IS NULL OR public.erp_can_read_sale(sale.advisor_id, sale.customer_id, sale.stage) IS NOT TRUE THEN
    RAISE EXCEPTION 'Transaction access denied' USING ERRCODE = '42501';
  END IF;
  customer := (SELECT erp_row FROM public.customers AS erp_row WHERE id = sale.customer_id);
  prospect := (SELECT erp_row FROM public.prospects AS erp_row WHERE id = sale.prospect_id);
  next_stage := sale.stage;

  IF command IN ('accept_standard','application_submit','offer_accept','offer_decline') AND
    (actor_role <> 'customer' OR customer.profile_id IS DISTINCT FROM actor) THEN
    RAISE EXCEPTION 'Only the customer can perform this action' USING ERRCODE = '42501';
  END IF;
  IF command IN ('record_standard_acceptance','record_approved_price_acceptance','offer_record_signature','kyc_record') AND (actor_role <> 'ia' OR sale.advisor_id <> actor) THEN
    RAISE EXCEPTION 'Only the assigned advisor can record in-person onboarding' USING ERRCODE = '42501';
  END IF;
  IF command IN ('application_review','application_return','client_file_open','agreement_admin_sign','agreement_admin_return','handover_record','transfer_record')
      AND actor_role <> 'admin_officer' THEN
    RAISE EXCEPTION 'Administration authorization required' USING ERRCODE = '42501';
  END IF;
  IF command IN ('payment_verify','agreement_finance_sign','agreement_finance_return')
      AND actor_role <> 'finance_officer' THEN
    RAISE EXCEPTION 'Finance authorization required' USING ERRCODE = '42501';
  END IF;
  IF command IN ('agreement_submit','application_open','offer_issue','offer_reissue') AND (actor_role <> 'ia' OR sale.advisor_id <> actor) THEN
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

  bucket := CASE WHEN command IN ('application_submit','kyc_record') THEN 'application-documents'
    WHEN command = 'offer_record_signature' THEN 'signed-offer-letters'
    WHEN command = 'payment_submit' THEN 'payment-evidence' WHEN command = 'investment_prepare' THEN 'investment-documents' END;
  IF path IS NOT NULL AND (bucket IS NULL OR split_part(path,'/',1) <> sale.id::text
    OR split_part(path,'/',2) <> actor::text OR NOT EXISTS (
      SELECT FROM storage.objects o WHERE o.bucket_id = bucket AND o.name = path
    )) THEN RAISE EXCEPTION 'Invalid document attachment'; END IF;

  IF passport IS NOT NULL AND (
    command NOT IN ('application_submit','kyc_record') OR passport IS NOT DISTINCT FROM path
    OR split_part(passport,'/',1) <> sale.id::text OR split_part(passport,'/',2) <> actor::text
    OR NOT EXISTS (SELECT FROM storage.objects o WHERE o.bucket_id='application-documents' AND o.name=passport)
  ) THEN RAISE EXCEPTION 'Invalid passport attachment'; END IF;

  CASE command
    WHEN 'accept_standard','record_standard_acceptance' THEN
      IF command='record_standard_acceptance' AND nullif(btrim(comment),'') IS NULL THEN
        RAISE EXCEPTION 'Record how and when the client accepted the company price';
      END IF;
      IF sale.stage NOT IN ('prospect','concession') OR
        (sale.stage = 'concession' AND sale.concession_status NOT IN ('rejected','customer_declined')) THEN
        RAISE EXCEPTION 'Standard price acceptance is unavailable';
      END IF;
      next_stage := 'application';
      recipients := ARRAY['admin_officer'];
      UPDATE public.property_transactions SET final_price = standard_price, application_status = 'draft' WHERE id = sale.id;
      UPDATE public.application_forms SET agreed_price = sale.standard_price,updated_at = now()
      WHERE transaction_id = sale.id AND status = 'draft';
      UPDATE public.prospects SET price_accepted = true WHERE id = prospect.id;
    WHEN 'record_approved_price_acceptance' THEN
      IF sale.stage <> 'concession' OR sale.concession_status IS DISTINCT FROM 'awaiting_customer_acceptance'
        OR sale.approved_amount IS NULL OR nullif(btrim(comment),'') IS NULL THEN
        RAISE EXCEPTION 'A COO-approved price and acceptance details are required';
      END IF;
      UPDATE public.concession_requests SET status='customer_accepted',customer_decision='accepted',
        customer_decision_at=now(),updated_at=now()
      WHERE id=(SELECT id FROM public.concession_requests WHERE transaction_id=sale.id ORDER BY created_at DESC,id DESC LIMIT 1)
        AND status='awaiting_customer_acceptance' RETURNING id INTO document;
      IF document IS NULL THEN RAISE EXCEPTION 'Approved concession not found'; END IF;
      UPDATE public.property_transactions SET final_price=approved_amount,concession_status='customer_accepted',application_status='draft'
      WHERE id=sale.id;
      UPDATE public.application_forms SET agreed_price=sale.approved_amount,updated_at=now()
      WHERE transaction_id=sale.id AND status='draft';
      INSERT INTO public.concession_negotiations(concession_id,actor_id,actor_role,event_type,amount,comment)
      VALUES (document,actor,actor_role,'customer_accepted',sale.approved_amount,comment);
      next_stage := 'application';
      recipients := ARRAY['admin_officer'];
    WHEN 'application_open' THEN
      IF sale.stage <> 'application' OR sale.final_price IS NULL OR sale.application_status <> 'draft' THEN
        RAISE EXCEPTION 'Accept a price before opening the application';
      END IF;
      IF nullif(btrim(payload->>'clientEmail'),'') IS NOT NULL THEN
        IF length(payload->>'clientEmail')>254 OR btrim(payload->>'clientEmail') !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' THEN
          RAISE EXCEPTION 'Enter a valid client email';
        END IF;
        IF customer.email IS NOT NULL AND lower(customer.email)<>lower(btrim(payload->>'clientEmail')) THEN
          RAISE EXCEPTION 'The application must use the email already on the prospect record';
        END IF;
        IF customer.email IS NULL AND customer.profile_id IS NULL THEN
          UPDATE public.customers SET email=lower(btrim(payload->>'clientEmail'))
          WHERE id=sale.customer_id AND email IS NULL AND profile_id IS NULL
          RETURNING * INTO customer;
          IF customer.id IS NULL THEN RAISE EXCEPTION 'The prospect contact changed, reload the transaction'; END IF;
        END IF;
      END IF;
      INSERT INTO public.application_forms(transaction_id,full_name,email,phone,address,agreed_price,payment_arrangement)
      VALUES (sale.id, customer.full_name, customer.email, customer.phone, customer.address, sale.final_price, prospect.payment_arrangement)
      ON CONFLICT (transaction_id) DO NOTHING RETURNING id INTO document;
      IF document IS NULL THEN RETURN jsonb_build_object('stage',sale.stage); END IF;
    WHEN 'application_submit','kyc_record' THEN
      application := (SELECT erp_row FROM public.application_forms AS erp_row WHERE transaction_id = sale.id);
      IF (sale.stage <> 'application' AND NOT EXISTS (
          SELECT FROM public.offer_letters WHERE transaction_id=sale.id AND issued_at IS NOT NULL
        )) OR application.id IS NULL OR application.status NOT IN ('draft','correction_requested') THEN
        RAISE EXCEPTION 'KYC is unavailable for editing';
      END IF;
      IF coalesce(path,application.supporting_path) IS NULL OR coalesce(passport,application.passport_path) IS NULL
        OR coalesce(path,application.supporting_path)=coalesce(passport,application.passport_path) THEN
        RAISE EXCEPTION 'Attach the passport and KYC as separate files';
      END IF;
      IF coalesce((data->>'declaration')::boolean,false) IS NOT TRUE OR EXISTS (
        SELECT FROM unnest(ARRAY['address','idType','idNumber','kinName','kinPhone','kinRelationship','signature']) field
        WHERE nullif(btrim(data->>field),'') IS NULL OR length(data->>field) > 500
      ) THEN RAISE EXCEPTION 'Complete the application and declaration'; END IF;
      UPDATE public.application_forms SET submitted_by = actor, address = data->>'address', id_type = data->>'idType',
        id_number = data->>'idNumber', next_of_kin_name = data->>'kinName', next_of_kin_phone = data->>'kinPhone',
        next_of_kin_relationship = data->>'kinRelationship', signature_name = data->>'signature',
        payment_arrangement = CASE WHEN sale.stage='application'
          THEN coalesce(nullif(left(data->>'arrangement',300),''), payment_arrangement) ELSE payment_arrangement END,
        declaration_accepted = true, supporting_path = coalesce(path,supporting_path),
        passport_path = coalesce(passport,passport_path),
        status = CASE application.status WHEN 'draft' THEN 'submitted' ELSE 'resubmitted' END, updated_at = now()
      WHERE id = application.id RETURNING jsonb_build_object('status',status) INTO details;
      UPDATE public.property_transactions SET application_status = details->>'status' WHERE id = sale.id;
      recipients := ARRAY['admin_officer','finance_officer'];
    WHEN 'application_review', 'application_return' THEN
      IF sale.application_status IS NULL OR sale.application_status NOT IN ('submitted','resubmitted') THEN
        RAISE EXCEPTION 'A submitted application is required';
      END IF;
      UPDATE public.application_forms SET staff_remarks = comment, updated_at = now(),
        customer_correction = CASE command WHEN 'application_return' THEN comment ELSE NULL END,
        status = CASE command WHEN 'application_review' THEN 'reviewed' ELSE 'correction_requested' END
      WHERE transaction_id = sale.id RETURNING jsonb_build_object('status',status) INTO details;
      UPDATE public.property_transactions SET application_status = details->>'status' WHERE id = sale.id;
      IF command = 'application_review' AND sale.stage='application' THEN next_stage := 'offer_letter'; END IF;
    WHEN 'offer_issue', 'offer_reissue' THEN
      IF sale.stage <> 'offer_letter' OR sale.final_price IS NULL OR sale.application_status IS DISTINCT FROM 'reviewed' THEN
        RAISE EXCEPTION 'Administration must verify the application before the IA can issue an offer';
      END IF;
      bank := (SELECT value FROM public.system_settings WHERE key='offer_bank_account');
      IF bank IS NULL THEN RAISE EXCEPTION 'Set the company payment account in Users & settings first'; END IF;
      offer := (SELECT erp_row FROM public.offer_letters AS erp_row WHERE transaction_id = sale.id ORDER BY version DESC LIMIT 1);
      IF command = 'offer_issue' AND offer.id IS NOT NULL OR command = 'offer_reissue' AND offer.id IS NULL THEN
        RAISE EXCEPTION 'Invalid offer version';
      END IF;
      IF nullif(btrim(payload->>'terms'),'') IS NULL OR length(payload->>'terms') > 4000 THEN RAISE EXCEPTION 'Offer terms are required'; END IF;
      application := (SELECT erp_row FROM public.application_forms AS erp_row WHERE transaction_id = sale.id);
      INSERT INTO public.offer_letters(transaction_id,offer_reference,version,customer_name,customer_address,project_name,
        interested_unit,area_sqm,agreed_price,payment_arrangement,terms,status,issued_by,issued_at,
        property_location,property_type,payment_account)
      SELECT sale.id,public.next_reference_number('OFR'),coalesce(offer.version,0)+1,application.full_name,application.address,p.name,
        prospect.interested_unit,prospect.area_sqm,sale.final_price,application.payment_arrangement,payload->>'terms','issued',actor,now(),
        p.location,prospect.property_type,bank
      FROM public.property_projects p WHERE p.id = sale.project_id RETURNING * INTO offer;
      INSERT INTO public.document_versions(entity,entity_id,version,snapshot,created_by)
      VALUES ('offer_letter',offer.id,offer.version,to_jsonb(offer),actor);
      UPDATE public.property_transactions SET offer_status = 'issued', application_status=application.status WHERE id = sale.id;
      recipients := ARRAY['finance_officer'];
    WHEN 'offer_accept', 'offer_decline', 'offer_record_signature' THEN
      IF command='offer_record_signature' AND path IS NULL THEN RAISE EXCEPTION 'Attach the signed offer letter'; END IF;
      offer := (SELECT erp_row FROM public.offer_letters AS erp_row WHERE transaction_id = sale.id ORDER BY version DESC LIMIT 1);
      IF sale.stage <> 'offer_letter' OR offer.status IS DISTINCT FROM 'issued'
        OR (payload->>'recordId')::uuid IS DISTINCT FROM offer.id THEN RAISE EXCEPTION 'No matching issued offer'; END IF;
      UPDATE public.offer_letters SET status = CASE command WHEN 'offer_decline' THEN 'customer_declined' ELSE 'customer_accepted' END,
        customer_acknowledged_at = now(), signed_offer_path = CASE WHEN command='offer_record_signature' THEN path END,
        acceptance_method = CASE command WHEN 'offer_record_signature' THEN 'signed_copy' WHEN 'offer_accept' THEN 'customer_portal' END WHERE id = offer.id RETURNING jsonb_build_object('status',status) INTO details;
      UPDATE public.property_transactions SET offer_status = details->>'status' WHERE id = sale.id;
      IF command <> 'offer_decline' THEN
        next_stage := 'payment';
        recipients := ARRAY['admin_officer','finance_officer'];
      END IF;
    WHEN 'payment_submit' THEN
      IF sale.stage NOT IN ('payment','client_account','sales_agreement','documentation','handover','ownership_transfer','completed') OR sale.offer_status <> 'customer_accepted'
        OR path IS NULL OR nullif(btrim(payload->>'reference'),'') IS NULL OR length(payload->>'reference') > 120 THEN
        RAISE EXCEPTION 'An accepted offer and payment evidence are required';
      END IF;
      amount := (payload->>'amount')::numeric(16,2);
      IF amount IS NULL OR amount <= 0 OR amount > sale.final_price THEN RAISE EXCEPTION 'Invalid payment amount'; END IF;
      INSERT INTO public.payments(transaction_id,submitted_by,payment_type,amount,bank_transfer_reference,evidence_path)
      VALUES (sale.id,actor,payload->>'paymentType',amount,btrim(payload->>'reference'),path)
      RETURNING id INTO document;
      recipients := ARRAY['finance_officer','admin_officer'];
    WHEN 'payment_verify' THEN
      IF NOT public.erp_has_permission('verify_payments') THEN RAISE EXCEPTION 'Payment verification forbidden' USING ERRCODE = '42501'; END IF;
      payment := (SELECT erp_row FROM public.payments AS erp_row WHERE id = (payload->>'recordId')::uuid AND transaction_id = sale.id FOR UPDATE);
      IF payment.status = 'verified' THEN RETURN jsonb_build_object('stage',sale.stage); END IF;
      IF payment.status IS DISTINCT FROM 'pending' OR sale.offer_status <> 'customer_accepted' THEN
        RAISE EXCEPTION 'A pending payment is required';
      END IF;
      verified := (SELECT coalesce(sum(p.amount),0) FROM public.payments p WHERE transaction_id = sale.id AND status = 'verified');
      IF verified + payment.amount > sale.final_price THEN RAISE EXCEPTION 'Payment exceeds the outstanding balance'; END IF;
      verified := verified + payment.amount;
      UPDATE public.payments SET status = 'verified', verified_by = actor, verified_at = now(),
        verification_remarks = comment WHERE id = payment.id;
      INSERT INTO public.payment_verifications(payment_id,officer_id) VALUES (payment.id,actor);
      INSERT INTO public.payment_receipts(payment_id,receipt_number,amount,issued_by)
      VALUES (payment.id,public.next_reference_number('RCT'),payment.amount,actor);
      UPDATE public.property_transactions SET payment_status = CASE WHEN verified = sale.final_price THEN 'full' ELSE 'partial' END
      WHERE id = sale.id;
      IF sale.stage IN ('payment','client_account') THEN
        IF NOT EXISTS (SELECT FROM public.client_files WHERE transaction_id=sale.id AND account_id IS NOT NULL) THEN
          next_stage := 'client_account';
        ELSIF verified=sale.final_price OR (SELECT value FROM public.system_settings WHERE key='agreement_payment_policy')='"initial"'::jsonb THEN
          next_stage := 'sales_agreement';
        END IF;
      END IF;
      recipients := ARRAY['admin_officer'];
      details := jsonb_build_object('payment',payment.id,'amount',payment.amount,'verified_total',verified);
    WHEN 'client_file_open' THEN
      first_receipt := (SELECT r.id FROM public.payment_receipts r JOIN public.payments p ON p.id=r.payment_id
      WHERE p.transaction_id=sale.id AND p.status='verified' ORDER BY r.created_at,r.id LIMIT 1);
      IF first_receipt IS NULL THEN RAISE EXCEPTION 'A verified payment receipt is required'; END IF;
      INSERT INTO public.client_accounts(customer_id,created_by)
      VALUES (sale.customer_id,actor) ON CONFLICT (customer_id) DO NOTHING;
      client_account := (SELECT id FROM public.client_accounts WHERE customer_id=sale.customer_id);
      INSERT INTO public.client_files(transaction_id,first_receipt_id,opened_by,account_id)
      VALUES (sale.id,first_receipt,actor,client_account) ON CONFLICT (transaction_id) DO NOTHING RETURNING id INTO document;
      IF document IS NULL THEN
        document := (SELECT id FROM public.client_files WHERE transaction_id=sale.id);
        RETURN jsonb_build_object('stage',sale.stage,'recordId',document);
      END IF;
      details := jsonb_build_object('client_file',document,'first_receipt',first_receipt,'account',client_account);
      IF sale.stage IN ('payment','client_account') AND (sale.payment_status='full'
        OR (SELECT value FROM public.system_settings WHERE key='agreement_payment_policy')='"initial"'::jsonb) THEN
        next_stage := 'sales_agreement';
      END IF;
    WHEN 'agreement_submit' THEN
      IF sale.stage <> 'sales_agreement' OR sale.payment_status='pending'
        OR NOT EXISTS (SELECT FROM public.client_files WHERE transaction_id=sale.id AND account_id IS NOT NULL) THEN
        RAISE EXCEPTION 'Verify payment and generate the client account first';
      END IF;
      initial_deposit := (SELECT p.amount FROM public.payments p WHERE p.transaction_id=sale.id AND p.status='verified'
        ORDER BY p.verified_at NULLS LAST,p.created_at,p.id LIMIT 1);
      verified := (SELECT coalesce(sum(p.amount),0) FROM public.payments p WHERE transaction_id = sale.id AND status = 'verified');
      INSERT INTO public.sales_agreements(transaction_id,prepared_by,status) VALUES (sale.id,actor,'submitted')
      ON CONFLICT (transaction_id) DO UPDATE SET version = sales_agreements.version + 1,status = 'submitted',
        admin_signed_by = NULL, admin_signed_at = NULL, finance_signed_by = NULL, finance_signed_at = NULL,
        admin_comments = NULL, finance_comments = NULL, updated_at = now()
      WHERE sales_agreements.status IN ('draft','returned') RETURNING * INTO agreement;
      IF agreement.id IS NULL THEN RAISE EXCEPTION 'Agreement cannot be edited during review'; END IF;
      application := (SELECT erp_row FROM public.application_forms AS erp_row WHERE transaction_id = sale.id);
      details := (SELECT jsonb_build_object('transaction',sale.reference_number,'customer',application.full_name,
        'address',application.address,'project',p.name,'unit',prospect.interested_unit,'property_type',prospect.property_type,
        'price',sale.final_price,'initial_deposit',initial_deposit,'paid',verified,
        'outstanding_balance',sale.final_price-verified,'arrangement',application.payment_arrangement,
        'advisor',(SELECT concat_ws(' ', first_name, last_name) FROM public.profiles WHERE id=actor),'additional_information',comment) FROM public.property_projects p WHERE p.id = sale.project_id);
      INSERT INTO public.document_versions(entity,entity_id,version,snapshot,created_by)
      VALUES ('sales_agreement',agreement.id,agreement.version,details,actor);
      UPDATE public.property_transactions SET agreement_status = 'submitted' WHERE id = sale.id;
      recipients := ARRAY['admin_officer','finance_officer'];
      details := jsonb_build_object('version',agreement.version);
    WHEN 'agreement_admin_sign', 'agreement_finance_sign', 'agreement_admin_return', 'agreement_finance_return' THEN
      agreement := (SELECT erp_row FROM public.sales_agreements AS erp_row WHERE transaction_id = sale.id);
      IF sale.stage <> 'sales_agreement' OR NOT EXISTS (
          SELECT FROM public.client_files WHERE transaction_id=sale.id AND account_id IS NOT NULL
        ) OR agreement.status NOT IN ('submitted','admin_signed','finance_signed')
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
      investment := (SELECT erp_row FROM public.investment_documents AS erp_row
      WHERE id=(payload->>'recordId')::uuid AND transaction_id=sale.id);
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
          IF sale.stage='documentation' THEN next_stage := 'handover'; END IF;
        END IF;
      END IF;
      document := investment.id;
      recipients := ARRAY['admin_officer'];
    WHEN 'handover_record','transfer_record' THEN
      IF nullif(btrim(comment),'') IS NULL OR (command='handover_record' AND sale.stage <> 'handover')
        OR (command='transfer_record' AND sale.stage <> 'ownership_transfer') THEN
        RAISE EXCEPTION 'The preceding stage and a completion note are required';
      END IF;
      next_stage := CASE command WHEN 'handover_record' THEN 'ownership_transfer' ELSE 'completed' END;
      recipients := ARRAY['director','coo'];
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
      OR (p.system_role='admin_officer' AND next_stage<>sale.stage)
      OR (p.id = customer.profile_id AND command IN ('application_open','application_return','offer_issue','offer_reissue','offer_record_signature','payment_verify','client_file_open','investment_issue','handover_record','transfer_record')));
  RETURN jsonb_build_object('stage',next_stage,'recordId',document);
END;
$$;
$sales_action_definition$;
  REVOKE ALL ON FUNCTION public.erp_sales_action(uuid,text,jsonb) FROM PUBLIC, anon;
  GRANT EXECUTE ON FUNCTION public.erp_sales_action(uuid,text,jsonb) TO authenticated;

  EXECUTE $register_prospect_definition$
CREATE OR REPLACE FUNCTION public.erp_register_prospect(payload jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  actor uuid := auth.uid();
  project public.property_projects;
  enquiry public.customer_enquiries;
  customer uuid;
  prospect uuid;
  sale uuid;
  normalized_phone text := regexp_replace(payload->>'phone', '[^0-9+]', '', 'g');
  normalized_email text := nullif(lower(btrim(payload->>'email')), '');
  account uuid;
  price numeric(16,2);
  units text := nullif(btrim(payload->>'interestedUnit'), '');
  reference text;
  prospect_reference text;
  selected_type text := nullif(btrim(payload->>'propertyType'),'');
  source text := nullif(btrim(payload->>'leadSource'),'');
  proposal numeric(16,2) := nullif(payload->>'proposedAmount','')::numeric;
  property_area numeric(12,2) := nullif(payload->>'areaSqm','')::numeric;
  requires_negotiation boolean := coalesce((payload->>'negotiationRequired')::boolean, false);
BEGIN
  IF public.erp_role() IS DISTINCT FROM 'ia' THEN
    RAISE EXCEPTION 'Only an advisor can register a prospect' USING ERRCODE = '42501';
  END IF;
  project := (SELECT erp_row FROM public.property_projects AS erp_row WHERE id = (payload->>'projectId')::uuid AND status = 'active' FOR SHARE);
  IF project.id IS NULL OR normalized_phone IS NULL OR normalized_phone !~ '^[+]?[0-9]{7,18}$'
    OR payload->>'fullName' IS NULL OR length(btrim(payload->>'fullName')) NOT BETWEEN 2 AND 150
    OR selected_type IS NULL OR length(selected_type)>100
    OR (cardinality(project.property_types)>0 AND NOT (selected_type=ANY(project.property_types)))
    OR source IS NULL OR length(source)>120
    OR length(units) > 200 OR (property_area IS NOT NULL AND NOT (property_area > 0 AND property_area < 1000000000)) THEN RAISE EXCEPTION 'Invalid prospect'; END IF;
  IF payload->>'enquiryId' IS NOT NULL THEN
    enquiry := (SELECT erp_row FROM public.customer_enquiries AS erp_row WHERE id = (payload->>'enquiryId')::uuid FOR UPDATE);
    IF enquiry.id IS NULL OR enquiry.assigned_advisor_id IS DISTINCT FROM actor OR enquiry.status <> 'assigned'
      OR enquiry.project_id IS DISTINCT FROM project.id THEN
      RAISE EXCEPTION 'Enquiry is outside the advisor queue' USING ERRCODE = '42501';
    END IF;
  END IF;
  -- Serialize identity matching and insertion across concurrent prospect registrations.
  LOCK TABLE public.customers IN SHARE ROW EXCLUSIVE MODE;
  IF enquiry.customer_id IS NOT NULL THEN
    customer := enquiry.customer_id;
  ELSE
    customer := (SELECT c.id FROM public.customers c
    WHERE regexp_replace(c.phone, '[^0-9+]', '', 'g') = normalized_phone
      AND (c.email IS NULL OR normalized_email IS NULL OR lower(c.email) = normalized_email) LIMIT 1);
    IF customer IS NULL THEN
      customer := (SELECT c.id FROM public.customers c WHERE lower(c.email) = normalized_email);
    END IF;
    IF customer IS NULL THEN
      account := (SELECT u.id FROM auth.users u JOIN public.profiles p ON p.id = u.id
      WHERE lower(u.email) = normalized_email AND u.email_confirmed_at IS NOT NULL AND p.system_role = 'customer' LIMIT 1);
      INSERT INTO public.customers(profile_id, full_name, email, phone, address, occupation)
      VALUES (account, btrim(payload->>'fullName'), normalized_email, normalized_phone,
        left(payload->>'address',300),left(payload->>'occupation',120)) RETURNING id INTO customer;
    END IF;
  END IF;
  price := project.standard_price;
  IF proposal IS NOT NULL AND (proposal <= 0 OR proposal > price) THEN RAISE EXCEPTION 'Invalid proposed price'; END IF;
  prospect_reference := public.next_reference_number('PRS');
  reference := public.next_reference_number('TRX');
  INSERT INTO public.prospects(reference_number, customer_id, enquiry_id, advisor_id, project_id, interested_unit,
    area_sqm, property_type, standard_price, proposed_amount, payment_arrangement, lead_source, negotiation_required, remarks)
  VALUES (prospect_reference, customer, enquiry.id, actor, project.id, units, property_area, selected_type, price, proposal,
    left(payload->>'paymentArrangement',300), source, coalesce(proposal<price,requires_negotiation), left(payload->>'remarks',2000))
  RETURNING id INTO prospect;
  INSERT INTO public.property_transactions(reference_number, prospect_id, customer_id, advisor_id, project_id, standard_price, proposed_amount)
  VALUES (reference, prospect, customer, actor, project.id, price, proposal) RETURNING id INTO sale;
  UPDATE public.customer_enquiries SET status = 'converted', customer_id = customer WHERE id = enquiry.id;
  INSERT INTO public.transaction_stage_history(transaction_id,to_stage,performed_by,performed_by_role)
  VALUES (sale,'prospect',actor,'ia');
  INSERT INTO public.audit_logs(action,entity,entity_id,user_id,user_role,new_value)
  VALUES ('register','property_transaction',sale,actor,'ia',jsonb_build_object('reference',reference));
  INSERT INTO public.notifications(user_id,title,body,link,entity,entity_id)
  SELECT p.id,'New prospect registered',reference,'/transactions/' || sale,'property_transaction',sale
  FROM public.profiles p
  WHERE p.status = 'active' AND (p.system_role = 'admin_officer' OR (p.system_role = 'hod' AND EXISTS (
    SELECT FROM public.department_members m WHERE m.profile_id = actor AND m.supervisor_id = p.id
  )) OR p.id = (SELECT profile_id FROM public.customers WHERE id = customer));
  RETURN jsonb_build_object('prospect',jsonb_build_object('id',prospect,'reference_number',prospect_reference),
    'transaction',jsonb_build_object('id',sale,'reference_number',reference));
END;
$$;
$register_prospect_definition$;
  REVOKE ALL ON FUNCTION public.erp_register_prospect(jsonb) FROM PUBLIC, anon;
  GRANT EXECUTE ON FUNCTION public.erp_register_prospect(jsonb) TO authenticated;

  -- Stored transaction prices and issued documents keep their recorded terms.
  ALTER TABLE public.prospects DROP COLUMN IF EXISTS quantity;
  ALTER TABLE public.customers DROP COLUMN IF EXISTS alt_phone;
END;
$remove_lead_fields$;
