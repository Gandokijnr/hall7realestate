CREATE OR REPLACE FUNCTION public.erp_public_interest(kind text, project uuid, contact_name text, contact_phone text,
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

  IF kind = 'inspection' THEN
    IF inspection_date < (now() AT TIME ZONE 'Africa/Lagos')::date THEN
      RAISE EXCEPTION 'Inspection date is in the past';
    END IF;
    SELECT c.id INTO customer FROM public.customers c WHERE c.profile_id = actor;
    SELECT t.advisor_id INTO advisor FROM public.property_transactions t
    JOIN public.profiles ia ON ia.id=t.advisor_id AND ia.system_role='ia' AND ia.status='active'
    WHERE t.customer_id=customer
    ORDER BY (t.project_id=project) DESC NULLS LAST,t.created_at DESC,t.id DESC LIMIT 1;

    INSERT INTO public.inspection_bookings(customer_id, full_name, phone, project_id, preferred_date, preferred_time, remarks, assigned_advisor_id, requester_id)
    VALUES (customer, contact_name, contact_phone, project, inspection_date, inspection_time, message, advisor, actor)
    RETURNING id INTO record_id;
  ELSIF kind = 'enquiry' THEN
    SELECT c.id INTO customer FROM public.customers c WHERE c.profile_id=actor;
    SELECT t.advisor_id INTO advisor FROM public.property_transactions t WHERE t.customer_id=customer
      AND t.project_id=project ORDER BY t.created_at DESC LIMIT 1;
    INSERT INTO public.customer_enquiries(customer_id, project_id, contact_name, contact_phone, message, requester_id)
    VALUES (customer, project, contact_name, contact_phone, message, actor) RETURNING id INTO record_id;
  ELSE
    RAISE EXCEPTION 'Invalid interest type';
  END IF;

  INSERT INTO public.notifications(user_id,title,body,link,entity,entity_id)
  SELECT p.id, CASE kind WHEN 'inspection' THEN 'Inspection requested' ELSE 'Property enquiry received' END,
    CASE kind WHEN 'inspection' THEN 'A new inspection request is in the intake queue.' ELSE 'A new public request is in the intake queue.' END,
    '/dashboard/intake', kind, record_id
  FROM public.profiles p WHERE p.status='active' AND (
    p.id=advisor OR p.system_role='admin_officer'
    OR (kind='inspection' AND p.system_role='director')
    OR (p.system_role='hod' AND (kind='enquiry' OR advisor IS NULL OR EXISTS (
      SELECT FROM public.department_members m JOIN public.departments d ON d.id=m.department_id
      WHERE m.profile_id=advisor AND m.supervisor_id=p.id AND d.code='MS'
    )))
  );
  RETURN record_id;
END;
$$;
