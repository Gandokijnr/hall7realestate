CREATE OR REPLACE FUNCTION public.erp_assign_unassigned_marketing_advisors() RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $assign_advisors$
  WITH sole_head AS (
    SELECT (array_agg(p.id))[1] AS id
    FROM public.profiles p
    WHERE p.system_role = 'hod' AND p.status = 'active'
    HAVING count(*) = 1
  )
  INSERT INTO public.department_members AS member (department_id, profile_id, supervisor_id)
  SELECT d.id, advisor.id, head.id
  FROM public.departments d
  CROSS JOIN sole_head head
  JOIN public.profiles advisor ON advisor.system_role = 'ia' AND advisor.status = 'active'
  WHERE d.code = 'MS'
    AND NOT EXISTS (
      SELECT 1 FROM public.department_members existing
      WHERE existing.department_id = d.id AND existing.profile_id = advisor.id
        AND existing.supervisor_id IS NOT NULL
    )
  ON CONFLICT (department_id, profile_id) DO UPDATE SET supervisor_id = excluded.supervisor_id
  WHERE member.supervisor_id IS NULL;
$assign_advisors$;
REVOKE ALL ON FUNCTION public.erp_assign_unassigned_marketing_advisors() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.erp_sync_marketing_supervision() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $sync_supervision$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.system_role IS NOT DISTINCT FROM OLD.system_role AND NEW.status IS NOT DISTINCT FROM OLD.status THEN
      RETURN NEW;
    END IF;
  END IF;
  PERFORM public.erp_assign_unassigned_marketing_advisors();
  RETURN NEW;
END;
$sync_supervision$;
REVOKE ALL ON FUNCTION public.erp_sync_marketing_supervision() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS erp_sync_marketing_supervision ON public.profiles;
CREATE TRIGGER erp_sync_marketing_supervision
AFTER INSERT OR UPDATE OF system_role, status ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.erp_sync_marketing_supervision();

SELECT public.erp_assign_unassigned_marketing_advisors();
