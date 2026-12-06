CREATE FUNCTION public.erp_notify_directors_of_new_prospect() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  INSERT INTO public.notifications(user_id,title,body,link,entity,entity_id)
  SELECT id,'New prospect registered',NEW.reference_number,'/transactions/' || NEW.id,'property_transaction',NEW.id
  FROM public.profiles WHERE system_role='director' AND status='active';
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.erp_notify_directors_of_new_prospect() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER erp_notify_directors_of_new_prospect AFTER INSERT ON public.property_transactions
FOR EACH ROW WHEN (NEW.stage='prospect') EXECUTE FUNCTION public.erp_notify_directors_of_new_prospect();

-- The signing action inserts the version-specific signature before updating the
-- agreement. Returning the completed status lets the workflow advance atomically.
CREATE FUNCTION public.erp_complete_agreement_after_signature() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.document_signatures signature
    WHERE signature.agreement_id=NEW.id AND signature.agreement_version=NEW.version
      AND (signature.department='administration' AND signature.signed_by=NEW.admin_signed_by
        OR signature.department='finance' AND signature.signed_by=NEW.finance_signed_by)
  ) THEN
    NEW.status := 'internally_complete';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.erp_complete_agreement_after_signature() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER erp_complete_agreement_after_signature BEFORE UPDATE OF status ON public.sales_agreements
FOR EACH ROW WHEN (NEW.status IN ('admin_signed','finance_signed'))
EXECUTE FUNCTION public.erp_complete_agreement_after_signature();

-- Recognize existing valid signatures so agreements already in review need no re-signing.
WITH signed AS (
  UPDATE public.sales_agreements a SET status=a.status,updated_at=now()
  WHERE a.status IN ('admin_signed','finance_signed')
  RETURNING a.transaction_id,a.status
), advanced AS (
  UPDATE public.property_transactions t SET stage='documentation',agreement_status='internally_complete',
    documentation_status='pending',updated_at=now()
  FROM signed WHERE t.id=signed.transaction_id AND t.stage='sales_agreement' AND signed.status='internally_complete'
  RETURNING t.id,t.prospect_id,t.reference_number
), prospects AS (
  UPDATE public.prospects p SET status='documentation',updated_at=now()
  FROM advanced WHERE p.id=advanced.prospect_id
), history AS (
  INSERT INTO public.transaction_stage_history(transaction_id,from_stage,to_stage,remarks)
  SELECT id,'sales_agreement','documentation','Recognized an existing departmental signature' FROM advanced
), audit AS (
  INSERT INTO public.audit_logs(action,entity,entity_id,old_value,new_value)
  SELECT 'recognize_agreement_signature','property_transaction',id,
    jsonb_build_object('stage','sales_agreement'),jsonb_build_object('stage','documentation')
  FROM advanced
)
INSERT INTO public.notifications(user_id,title,body,link,entity,entity_id)
SELECT p.id,'Sales agreement signed',advanced.reference_number,'/transactions/' || advanced.id,'property_transaction',advanced.id
FROM advanced CROSS JOIN public.profiles p WHERE p.status='active' AND p.system_role='legal_officer';

CREATE FUNCTION public.erp_approve_project(project uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF public.erp_role() IS DISTINCT FROM 'director' THEN
    RAISE EXCEPTION 'Only a Director can approve a project' USING ERRCODE='42501';
  END IF;
  UPDATE public.property_projects SET status='active',updated_at=now()
  WHERE id=project AND status='upcoming';
  IF NOT FOUND THEN RAISE EXCEPTION 'Project is unavailable for approval'; END IF;
  INSERT INTO public.audit_logs(action,entity,entity_id,user_id,user_role,old_value,new_value)
  VALUES ('approve_project','property_project',project,auth.uid(),'director',
    jsonb_build_object('status','upcoming'),jsonb_build_object('status','active'));
END;
$$;
REVOKE ALL ON FUNCTION public.erp_approve_project(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.erp_approve_project(uuid) TO authenticated;
