CREATE FUNCTION public.erp_set_supervisor(advisor uuid, manager uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT public.erp_has_permission('manage_users') THEN RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501'; END IF;
  IF NOT EXISTS (SELECT FROM public.profiles WHERE id=advisor AND system_role='ia' AND status='active')
     OR NOT EXISTS (SELECT FROM public.profiles WHERE id=manager AND system_role='hod' AND status='active') THEN
     RAISE EXCEPTION 'An active IA and HOD are required';
  END IF;
  INSERT INTO public.department_members(department_id,profile_id,supervisor_id)
  SELECT id,advisor,manager FROM public.departments WHERE code='MS'
  ON CONFLICT (department_id,profile_id) DO UPDATE SET supervisor_id=excluded.supervisor_id;
  INSERT INTO public.audit_logs(action,entity,entity_id,user_id,user_role,new_value)
  VALUES ('set_supervisor','profile',advisor,auth.uid(),public.erp_role(),jsonb_build_object('supervisor',manager));
END;
$$;
REVOKE ALL ON FUNCTION public.erp_set_supervisor(uuid,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.erp_set_supervisor(uuid,uuid) TO authenticated;

CREATE FUNCTION public.erp_manage_intake(record_id uuid, kind text, new_status text, advisor uuid,
  new_date date DEFAULT NULL, new_time text DEFAULT NULL) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  actor_role text := public.erp_role();
  assigned uuid;
  previous text;
BEGIN
  IF actor_role IS NULL OR actor_role NOT IN ('hod','admin_officer','ia') THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;
  IF advisor IS NOT NULL AND (actor_role <> 'hod' OR NOT EXISTS (
    SELECT FROM public.department_members m JOIN public.profiles p ON p.id=m.profile_id JOIN public.departments d ON d.id=m.department_id
    WHERE m.supervisor_id=auth.uid() AND m.profile_id=advisor AND p.system_role='ia' AND p.status='active' AND d.code='MS'
  )) THEN RAISE EXCEPTION 'Advisor is outside your team' USING ERRCODE = '42501'; END IF;
  IF kind='enquiry' THEN
    SELECT status,assigned_advisor_id INTO STRICT previous,assigned FROM public.customer_enquiries WHERE id=record_id FOR UPDATE;
    IF assigned IS NOT NULL AND NOT public.erp_supervises(assigned) THEN RAISE EXCEPTION 'Forbidden' USING ERRCODE='42501'; END IF;
    IF advisor IS NULL OR new_status IS DISTINCT FROM 'assigned' OR previous NOT IN ('unassigned','assigned') THEN
      RAISE EXCEPTION 'Enquiry cannot be assigned';
    END IF;
    UPDATE public.customer_enquiries SET status='assigned',assigned_advisor_id=advisor WHERE id=record_id;
  ELSIF kind='inspection' THEN
    SELECT status,assigned_advisor_id INTO STRICT previous,assigned FROM public.inspection_bookings WHERE id=record_id FOR UPDATE;
    IF actor_role='ia' AND assigned IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'Forbidden' USING ERRCODE='42501'; END IF;
    IF actor_role='hod' AND assigned IS NOT NULL AND NOT public.erp_supervises(assigned) THEN RAISE EXCEPTION 'Forbidden' USING ERRCODE='42501'; END IF;
    IF previous IN ('completed','cancelled') OR new_status IS NULL
      OR new_status NOT IN ('requested','confirmed','rescheduled','completed','cancelled') THEN RAISE EXCEPTION 'Invalid inspection state'; END IF;
    IF new_status='rescheduled' AND (new_date IS NULL OR new_date < (now() AT TIME ZONE 'Africa/Lagos')::date
      OR new_time IS NULL OR new_time !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$') THEN
      RAISE EXCEPTION 'Choose a new inspection date and time';
    END IF;
    UPDATE public.inspection_bookings SET status=new_status,assigned_advisor_id=coalesce(advisor,assigned),
      preferred_date=CASE WHEN new_status='rescheduled' THEN new_date ELSE preferred_date END,
      preferred_time=CASE WHEN new_status='rescheduled' THEN new_time ELSE preferred_time END
    WHERE id=record_id;
    INSERT INTO public.notifications(user_id,title,body,link,entity,entity_id)
    SELECT coalesce(i.requester_id,c.profile_id),'Inspection updated','Your inspection is ' || new_status || '.',
      '/portal/intake','inspection',record_id
    FROM public.inspection_bookings i LEFT JOIN public.customers c ON c.id=i.customer_id
    WHERE i.id=record_id AND coalesce(i.requester_id,c.profile_id) IS NOT NULL;
  ELSE RAISE EXCEPTION 'Invalid intake type'; END IF;
  IF advisor IS NOT NULL AND advisor IS DISTINCT FROM assigned THEN
    INSERT INTO public.notifications(user_id,title,body,link,entity,entity_id)
    VALUES (advisor,'New assignment','An intake request was assigned to you.','/dashboard/intake',kind,record_id);
  END IF;
  INSERT INTO public.audit_logs(action,entity,entity_id,user_id,user_role,old_value,new_value)
  VALUES ('update_intake',kind,record_id,auth.uid(),actor_role,jsonb_build_object('status',previous,'advisor',assigned),
    jsonb_build_object('status',new_status,'advisor',coalesce(advisor,assigned),'date',new_date,'time',new_time));
END;
$$;
REVOKE ALL ON FUNCTION public.erp_manage_intake(uuid,text,text,uuid,date,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.erp_manage_intake(uuid,text,text,uuid,date,text) TO authenticated;

CREATE FUNCTION public.erp_supervises(advisor uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT FROM public.department_members m JOIN public.departments d ON d.id=m.department_id
    WHERE m.profile_id=advisor AND m.supervisor_id=auth.uid() AND d.code='MS');
$$;
REVOKE ALL ON FUNCTION public.erp_supervises(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.erp_supervises(uuid) TO authenticated;

DROP POLICY "Staff read all enquiries, customer own" ON public.customer_enquiries;
CREATE POLICY "Scoped enquiry queue" ON public.customer_enquiries FOR SELECT TO authenticated
USING (CASE public.erp_role()
  WHEN 'ia' THEN assigned_advisor_id = auth.uid()
  WHEN 'hod' THEN assigned_advisor_id IS NULL OR public.erp_supervises(assigned_advisor_id)
  WHEN 'admin_officer' THEN true
  WHEN 'customer' THEN EXISTS (SELECT FROM public.customers c WHERE c.id=customer_id AND c.profile_id=auth.uid())
  ELSE false END);
DROP POLICY "Read inspections" ON public.inspection_bookings;
CREATE POLICY "Scoped inspections" ON public.inspection_bookings FOR SELECT TO authenticated
USING (CASE public.erp_role()
  WHEN 'ia' THEN assigned_advisor_id=auth.uid()
  WHEN 'hod' THEN assigned_advisor_id IS NULL OR public.erp_supervises(assigned_advisor_id)
  WHEN 'admin_officer' THEN true
  WHEN 'customer' THEN EXISTS (SELECT FROM public.customers c WHERE c.id=customer_id AND c.profile_id=auth.uid())
  ELSE false END);

DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_publication WHERE pubname='supabase_realtime') AND NOT EXISTS (
    SELECT FROM pg_publication_tables WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename='notifications'
  ) THEN ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications; END IF;
END;
$$;
