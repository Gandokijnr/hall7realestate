ALTER TABLE public.profiles
ADD CONSTRAINT profiles_system_role_fkey FOREIGN KEY (system_role) REFERENCES public.roles(key);

CREATE FUNCTION public.erp_sync_profile_role() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  selected_role uuid;
  actor uuid;
  actor_role text;
BEGIN
  SELECT id INTO STRICT selected_role FROM public.roles WHERE key = NEW.system_role;
  SELECT id,system_role INTO actor,actor_role FROM public.profiles WHERE id = auth.uid();

  DELETE FROM public.user_roles WHERE user_id = NEW.id AND role_id <> selected_role;
  INSERT INTO public.user_roles(user_id,role_id,assigned_by)
  VALUES (NEW.id,selected_role,actor)
  ON CONFLICT (user_id,role_id) DO NOTHING;

  INSERT INTO public.audit_logs(action,entity,entity_id,user_id,user_role,old_value,new_value)
  VALUES ('assign_role','profile',NEW.id,actor,coalesce(actor_role,'database_operator'),
    jsonb_build_object('role',OLD.system_role),jsonb_build_object('role',NEW.system_role));
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.erp_sync_profile_role() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER erp_sync_profile_role
AFTER UPDATE OF system_role ON public.profiles
FOR EACH ROW WHEN (OLD.system_role IS DISTINCT FROM NEW.system_role)
EXECUTE FUNCTION public.erp_sync_profile_role();

CREATE OR REPLACE FUNCTION public.erp_assign_role(target_user uuid, role_key text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT public.erp_has_permission('manage_users') OR target_user = auth.uid() THEN
    RAISE EXCEPTION 'Role assignment is forbidden' USING ERRCODE = '42501';
  END IF;
  UPDATE public.profiles SET system_role = role_key, updated_at = now()
  WHERE id = target_user AND system_role IS DISTINCT FROM role_key;
  IF NOT FOUND AND NOT EXISTS (SELECT FROM public.profiles WHERE id = target_user) THEN
    RAISE EXCEPTION 'User was not found' USING ERRCODE = 'P0002';
  END IF;
END;
$$;
