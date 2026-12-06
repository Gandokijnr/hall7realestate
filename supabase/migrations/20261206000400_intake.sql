ALTER TABLE public.customer_enquiries ALTER COLUMN customer_id DROP NOT NULL;
ALTER TABLE public.customer_enquiries ADD COLUMN contact_name text, ADD COLUMN contact_phone text;
ALTER TABLE public.customer_enquiries ADD COLUMN requester_id uuid REFERENCES public.profiles(id);
ALTER TABLE public.inspection_bookings ADD COLUMN requester_id uuid REFERENCES public.profiles(id);

-- Only the Nitro endpoint may submit unverified public contact information.
CREATE FUNCTION public.erp_public_interest(kind text, project uuid, contact_name text, contact_phone text,
  message text, inspection_date date, inspection_time text, actor uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  record_id uuid;
  customer uuid;
  advisor uuid;
BEGIN
  IF NOT EXISTS (SELECT FROM public.property_projects WHERE id = project AND status = 'active')
    OR length(btrim(contact_name)) NOT BETWEEN 2 AND 150 OR contact_phone !~ '^[+]?[0-9]{7,18}$'
  THEN RAISE EXCEPTION 'Invalid project or contact'; END IF;
  IF actor IS NOT NULL THEN
    SELECT c.id INTO customer FROM public.customers c WHERE c.profile_id = actor;
    SELECT t.advisor_id INTO advisor FROM public.property_transactions t WHERE t.customer_id = customer
      AND t.project_id = project ORDER BY t.created_at DESC LIMIT 1;
  END IF;
  IF kind = 'inspection' THEN
    IF inspection_date < (now() AT TIME ZONE 'Africa/Lagos')::date THEN
      RAISE EXCEPTION 'Inspection date is in the past';
    END IF;
    INSERT INTO public.inspection_bookings(customer_id, full_name, phone, project_id, preferred_date, preferred_time, remarks, assigned_advisor_id, requester_id)
    VALUES (customer, contact_name, contact_phone, project, inspection_date, inspection_time, message, advisor, actor)
    RETURNING id INTO record_id;
  ELSIF kind = 'enquiry' THEN
    INSERT INTO public.customer_enquiries(customer_id, project_id, contact_name, contact_phone, message, requester_id)
    VALUES (customer, project, contact_name, contact_phone, message, actor) RETURNING id INTO record_id;
  ELSE RAISE EXCEPTION 'Invalid interest type';
  END IF;
  INSERT INTO public.notifications(user_id,title,body,link,entity,entity_id)
  SELECT id, CASE kind WHEN 'inspection' THEN 'Inspection requested' ELSE 'Property enquiry received' END,
    'A new public request is in the intake queue.', '/dashboard/intake', kind, record_id
  FROM public.profiles WHERE status = 'active' AND (system_role IN ('admin_officer','hod') OR id = advisor);
  RETURN record_id;
END;
$$;
REVOKE ALL ON FUNCTION public.erp_public_interest(text,uuid,text,text,text,date,text,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.erp_public_interest(text,uuid,text,text,text,date,text,uuid) TO service_role;

CREATE FUNCTION public.erp_register_prospect(payload jsonb) RETURNS jsonb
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
  quantity integer := (payload->>'quantity')::integer;
  units text := nullif(btrim(payload->>'interestedUnit'), '');
  reference text;
  prospect_reference text;
  requires_negotiation boolean := coalesce((payload->>'negotiationRequired')::boolean, false);
BEGIN
  IF public.erp_role() IS DISTINCT FROM 'ia' THEN
    RAISE EXCEPTION 'Only an advisor can register a prospect' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO project FROM public.property_projects WHERE id = (payload->>'projectId')::uuid AND status = 'active' FOR SHARE;
  IF project.id IS NULL OR quantity IS NULL OR quantity NOT BETWEEN 1 AND 1000 OR normalized_phone IS NULL OR normalized_phone !~ '^[+]?[0-9]{7,18}$'
    OR payload->>'fullName' IS NULL OR length(btrim(payload->>'fullName')) NOT BETWEEN 2 AND 150
    OR length(units) > 200 THEN RAISE EXCEPTION 'Invalid prospect'; END IF;
  IF payload->>'enquiryId' IS NOT NULL THEN
    SELECT * INTO enquiry FROM public.customer_enquiries WHERE id = (payload->>'enquiryId')::uuid FOR UPDATE;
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
    SELECT c.id INTO customer FROM public.customers c
    WHERE regexp_replace(c.phone, '[^0-9+]', '', 'g') = normalized_phone
      AND (c.email IS NULL OR normalized_email IS NULL OR lower(c.email) = normalized_email);
    IF customer IS NULL THEN
      SELECT c.id INTO customer FROM public.customers c WHERE lower(c.email) = normalized_email;
    END IF;
    IF customer IS NULL THEN
      SELECT u.id INTO account FROM auth.users u JOIN public.profiles p ON p.id = u.id
      WHERE lower(u.email) = normalized_email AND u.email_confirmed_at IS NOT NULL AND p.system_role = 'customer';
      INSERT INTO public.customers(profile_id, full_name, email, phone, alt_phone, address, occupation)
      VALUES (account, btrim(payload->>'fullName'), normalized_email, normalized_phone, left(payload->>'altPhone',20),
        left(payload->>'address',300),left(payload->>'occupation',120)) RETURNING id INTO customer;
    END IF;
  END IF;
  price := project.standard_price * quantity;
  prospect_reference := public.next_reference_number('PRS');
  reference := public.next_reference_number('TRX');
  INSERT INTO public.prospects(reference_number, customer_id, enquiry_id, advisor_id, project_id, interested_unit,
    quantity, standard_price, payment_arrangement, lead_source, negotiation_required, remarks)
  VALUES (prospect_reference, customer, enquiry.id, actor, project.id, units, quantity, price,
    left(payload->>'paymentArrangement',300), left(payload->>'leadSource',120), requires_negotiation, left(payload->>'remarks',2000))
  RETURNING id INTO prospect;
  INSERT INTO public.property_transactions(reference_number, prospect_id, customer_id, advisor_id, project_id, standard_price)
  VALUES (reference, prospect, customer, actor, project.id, price) RETURNING id INTO sale;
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
REVOKE ALL ON FUNCTION public.erp_register_prospect(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.erp_register_prospect(jsonb) TO authenticated;

CREATE FUNCTION public.erp_link_customer() RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  UPDATE public.customers c SET profile_id = u.id
  FROM auth.users u WHERE c.profile_id IS NULL AND u.id = auth.uid() AND u.email_confirmed_at IS NOT NULL
    AND lower(c.email) = lower(u.email) AND public.erp_role() = 'customer'
    AND NOT EXISTS (SELECT FROM public.customers existing WHERE existing.profile_id = u.id);
$$;
REVOKE ALL ON FUNCTION public.erp_link_customer() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.erp_link_customer() TO authenticated;
