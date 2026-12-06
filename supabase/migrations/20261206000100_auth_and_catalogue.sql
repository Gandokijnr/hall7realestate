-- Registration data is untrusted. Only copy contact fields.
CREATE FUNCTION public.erp_create_profile() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  INSERT INTO public.profiles (id, email, first_name, last_name, phone)
  VALUES (NEW.id, NEW.email,
          left(coalesce(NEW.raw_user_meta_data->>'first_name', ''), 80),
          left(coalesce(NEW.raw_user_meta_data->>'last_name', ''), 80),
          nullif(left(NEW.raw_user_meta_data->>'phone', 25), ''));
  INSERT INTO public.user_roles (user_id, role_id)
  SELECT NEW.id, id FROM public.roles WHERE key = 'customer';
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.erp_create_profile() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER erp_create_profile AFTER INSERT ON auth.users
FOR EACH ROW WHEN (NEW.email IS NOT NULL) EXECUTE FUNCTION public.erp_create_profile();

INSERT INTO public.profiles (id, email, first_name, last_name, phone)
SELECT id, email, left(coalesce(raw_user_meta_data->>'first_name', ''), 80),
       left(coalesce(raw_user_meta_data->>'last_name', ''), 80),
       nullif(left(raw_user_meta_data->>'phone', 25), '')
FROM auth.users WHERE email IS NOT NULL ON CONFLICT DO NOTHING;

INSERT INTO public.user_roles (user_id, role_id)
SELECT p.id, r.id FROM public.profiles p JOIN public.roles r ON r.key = p.system_role
ON CONFLICT DO NOTHING;

DELETE FROM public.role_permissions rp USING public.roles r, public.permissions p
WHERE rp.role_id = r.id AND rp.permission_id = p.id AND r.key = 'super_admin'
  AND p.key IN ('approve_concessions', 'verify_payments', 'sign_documents', 'issue_documents');

REVOKE INSERT, UPDATE, DELETE ON public.profiles, public.user_roles FROM anon, authenticated;
GRANT UPDATE (first_name, last_name, phone) ON public.profiles TO authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.audit_logs, public.notifications,
  public.property_transactions, public.transaction_stage_history, public.concession_requests,
  public.concession_negotiations, public.concession_approvals, public.application_forms,
  public.offer_letters, public.payments, public.payment_receipts, public.sales_agreements,
  public.document_signatures, public.investment_documents, public.document_versions
FROM anon, authenticated;
GRANT UPDATE (is_read) ON public.notifications TO authenticated;

CREATE FUNCTION public.erp_has_permission(permission_key text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles profile
    JOIN public.user_roles ur ON ur.user_id = profile.id
    JOIN public.role_permissions rp ON rp.role_id = ur.role_id
    JOIN public.permissions p ON p.id = rp.permission_id
    JOIN auth.users account ON account.id = profile.id
    WHERE profile.id = auth.uid() AND profile.status = 'active'
      AND account.email_confirmed_at IS NOT NULL AND p.key = permission_key
  );
$$;
REVOKE ALL ON FUNCTION public.erp_has_permission(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.erp_has_permission(text) TO authenticated;

CREATE FUNCTION public.erp_assign_role(target_user uuid, role_key text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  previous_role text;
  next_role uuid;
BEGIN
  IF NOT public.erp_has_permission('manage_users') OR target_user = auth.uid() THEN
    RAISE EXCEPTION 'Role assignment is forbidden' USING ERRCODE = '42501';
  END IF;
  SELECT id INTO STRICT next_role FROM public.roles WHERE key = role_key;
  SELECT system_role INTO STRICT previous_role FROM public.profiles WHERE id = target_user FOR UPDATE;
  IF previous_role = role_key THEN RETURN; END IF;
  DELETE FROM public.user_roles WHERE user_id = target_user;
  INSERT INTO public.user_roles (user_id, role_id, assigned_by) VALUES (target_user, next_role, auth.uid());
  UPDATE public.profiles SET system_role = role_key, updated_at = now() WHERE id = target_user;
  INSERT INTO public.audit_logs (action, entity, entity_id, user_id, user_role, old_value, new_value)
  VALUES ('assign_role', 'profile', target_user, auth.uid(), 'super_admin',
          jsonb_build_object('role', previous_role), jsonb_build_object('role', role_key));
END;
$$;
REVOKE ALL ON FUNCTION public.erp_assign_role(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.erp_assign_role(uuid, text) TO authenticated;

GRANT SELECT (id, name, location, category, description, standard_price, property_types, status, image_url)
ON public.property_projects TO anon;
CREATE POLICY "Public reads active projects" ON public.property_projects
FOR SELECT TO anon USING (status = 'active');
