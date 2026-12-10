BEGIN;

INSERT INTO public.departments (name, code)
VALUES ('Project Department', 'PROJECT')
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.roles (id, key, name, department_id, rank, is_default)
VALUES (
  '00000000-0000-0000-0000-000000000010',
  'project_officer',
  'Project Officer',
  (SELECT id FROM public.departments WHERE code = 'PROJECT'),
  40,
  false
)
ON CONFLICT (key) DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
CROSS JOIN public.permissions p
WHERE r.key = 'project_officer'
  AND p.key IN ('view_records', 'create_records', 'update_records', 'view_reports')
ON CONFLICT DO NOTHING;

CREATE TABLE public.construction_milestone_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  property_type text NOT NULL DEFAULT 'default',
  sequence integer NOT NULL CHECK (sequence > 0),
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  weight numeric(5,2) NOT NULL CHECK (weight BETWEEN 0 AND 100),
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES public.profiles(id),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (property_type, sequence),
  UNIQUE (property_type, name)
);

INSERT INTO public.construction_milestone_templates (property_type, sequence, name, description, weight)
VALUES
  ('default', 1, 'Setting Out', 'Survey and mark the building footprint.', 5),
  ('default', 2, 'Excavation / Foundation', 'Excavate and construct the foundation.', 15),
  ('default', 3, 'Substructure', 'Complete the work below ground-floor level.', 15),
  ('default', 4, 'Superstructure', 'Build the structural frame and walls.', 20),
  ('default', 5, 'Roofing', 'Install and complete the roof.', 10),
  ('default', 6, 'Mechanical & Electrical (M&E)', 'Install mechanical and electrical services.', 10),
  ('default', 7, 'Finishing', 'Complete internal and external finishes.', 15),
  ('default', 8, 'Snagging', 'Inspect and resolve outstanding defects.', 5),
  ('default', 9, 'Handover', 'Complete handover preparation and checks.', 5)
ON CONFLICT (property_type, sequence) DO NOTHING;
ALTER TABLE public.construction_milestone_templates
  DROP CONSTRAINT construction_milestone_templates_property_type_name_key;

CREATE TABLE public.construction_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  transaction_id uuid NOT NULL UNIQUE REFERENCES public.property_transactions(id),
  customer_id uuid NOT NULL REFERENCES public.customers(id),
  client_account_id uuid NOT NULL REFERENCES public.client_accounts(id),
  project_id uuid NOT NULL REFERENCES public.property_projects(id),
  advisor_id uuid NOT NULL REFERENCES public.profiles(id),
  property_type text NOT NULL DEFAULT '',
  property_unit text,
  tracking_type text NOT NULL CHECK (tracking_type IN ('building', 'infrastructure', 'not_applicable')),
  status text NOT NULL CHECK (status IN (
    'awaiting_commencement', 'in_progress', 'delayed', 'on_hold',
    'construction_completed', 'awaiting_handover', 'handed_over', 'not_applicable'
  )),
  assigned_officer_id uuid REFERENCES public.profiles(id),
  commencement_date date,
  expected_completion_date date,
  completed_at timestamptz,
  handed_over_at timestamptz,
  overall_progress numeric(5,2) NOT NULL DEFAULT 0 CHECK (overall_progress BETWEEN 0 AND 100),
  last_updated_by uuid REFERENCES public.profiles(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX construction_records_status_updated ON public.construction_records(status, updated_at DESC);
CREATE INDEX construction_records_project_status ON public.construction_records(project_id, status);
CREATE INDEX construction_records_officer_status ON public.construction_records(assigned_officer_id, status);
CREATE INDEX construction_records_advisor ON public.construction_records(advisor_id);

CREATE TABLE public.construction_milestones (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  construction_id uuid NOT NULL REFERENCES public.construction_records(id) ON DELETE CASCADE,
  template_id uuid REFERENCES public.construction_milestone_templates(id),
  sequence integer NOT NULL CHECK (sequence > 0),
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  weight numeric(5,2) NOT NULL CHECK (weight BETWEEN 0 AND 100),
  planned_start date,
  planned_completion date,
  actual_start date,
  actual_completion date,
  progress numeric(5,2) NOT NULL DEFAULT 0 CHECK (progress BETWEEN 0 AND 100),
  status text NOT NULL DEFAULT 'upcoming' CHECK (status IN (
    'upcoming', 'in_progress', 'completed', 'delayed', 'on_hold', 'not_applicable'
  )),
  assigned_officer_id uuid REFERENCES public.profiles(id),
  progress_remarks text,
  client_visible boolean NOT NULL DEFAULT false,
  updated_by uuid REFERENCES public.profiles(id),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (construction_id, sequence)
);
CREATE INDEX construction_milestones_record_sequence ON public.construction_milestones(construction_id, sequence);

CREATE TABLE public.construction_progress_updates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  construction_id uuid NOT NULL REFERENCES public.construction_records(id) ON DELETE CASCADE,
  milestone_id uuid REFERENCES public.construction_milestones(id) ON DELETE SET NULL,
  previous_progress numeric(5,2),
  new_progress numeric(5,2),
  previous_status text,
  new_status text,
  remarks text NOT NULL DEFAULT '',
  reason text,
  client_visible boolean NOT NULL DEFAULT false,
  created_by uuid NOT NULL REFERENCES public.profiles(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX construction_progress_updates_record_created ON public.construction_progress_updates(construction_id, created_at DESC);

CREATE TABLE public.construction_daily_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  construction_id uuid NOT NULL REFERENCES public.construction_records(id) ON DELETE CASCADE,
  report_date date NOT NULL,
  milestone_id uuid REFERENCES public.construction_milestones(id),
  activities text NOT NULL DEFAULT '',
  work_completed text NOT NULL DEFAULT '',
  materials_used text NOT NULL DEFAULT '',
  observations text NOT NULL DEFAULT '',
  challenges text NOT NULL DEFAULT '',
  next_activities text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'submitted')),
  submitted_by uuid NOT NULL REFERENCES public.profiles(id),
  submitted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (construction_id, report_date, submitted_by)
);
CREATE INDEX construction_daily_reports_record_date ON public.construction_daily_reports(construction_id, report_date DESC);

CREATE TABLE public.construction_weekly_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  construction_id uuid NOT NULL REFERENCES public.construction_records(id) ON DELETE CASCADE,
  period_start date NOT NULL,
  period_end date NOT NULL,
  previous_progress numeric(5,2) NOT NULL CHECK (previous_progress BETWEEN 0 AND 100),
  current_progress numeric(5,2) NOT NULL CHECK (current_progress BETWEEN 0 AND 100),
  activities_completed text NOT NULL DEFAULT '',
  current_stage text NOT NULL DEFAULT '',
  challenges text NOT NULL DEFAULT '',
  next_activities text NOT NULL DEFAULT '',
  management_remarks text NOT NULL DEFAULT '',
  client_summary text,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'submitted', 'published')),
  prepared_by uuid NOT NULL REFERENCES public.profiles(id),
  submitted_at timestamptz,
  published_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (period_end >= period_start),
  UNIQUE (construction_id, period_start, period_end)
);
CREATE INDEX construction_weekly_reports_record_period ON public.construction_weekly_reports(construction_id, period_start DESC);

CREATE TABLE public.construction_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  construction_id uuid NOT NULL REFERENCES public.construction_records(id) ON DELETE CASCADE,
  milestone_id uuid REFERENCES public.construction_milestones(id) ON DELETE SET NULL,
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 150),
  description text NOT NULL DEFAULT '',
  category text NOT NULL CHECK (category IN (
    'progress_photo', 'progress_video', 'inspection', 'architectural',
    'construction_report', 'completion_certificate', 'handover', 'other'
  )),
  storage_path text NOT NULL UNIQUE,
  mime_type text NOT NULL,
  file_size bigint NOT NULL CHECK (file_size > 0),
  visibility text NOT NULL DEFAULT 'internal' CHECK (visibility IN ('internal', 'client')),
  uploaded_by uuid NOT NULL REFERENCES public.profiles(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX construction_documents_record_category ON public.construction_documents(construction_id, category, created_at DESC);

CREATE TABLE public.construction_management_remarks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  construction_id uuid NOT NULL REFERENCES public.construction_records(id) ON DELETE CASCADE,
  body text NOT NULL CHECK (length(btrim(body)) BETWEEN 1 AND 3000),
  created_by uuid NOT NULL REFERENCES public.profiles(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX construction_management_remarks_record ON public.construction_management_remarks(construction_id, created_at DESC);

ALTER TABLE public.construction_milestone_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.construction_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.construction_milestones ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.construction_progress_updates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.construction_daily_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.construction_weekly_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.construction_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.construction_management_remarks ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.construction_milestone_templates, public.construction_records,
  public.construction_milestones, public.construction_progress_updates,
  public.construction_daily_reports, public.construction_weekly_reports,
  public.construction_documents, public.construction_management_remarks
FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.construction_milestone_templates, public.construction_records,
  public.construction_milestones, public.construction_progress_updates,
  public.construction_daily_reports, public.construction_weekly_reports,
  public.construction_documents, public.construction_management_remarks TO service_role;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'construction-media',
  'construction-media',
  false,
  52428800,
  ARRAY['image/webp', 'video/mp4', 'video/webm', 'video/quicktime', 'application/pdf']
)
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

CREATE FUNCTION public.erp_construction_can_manage() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT public.erp_role() IN ('project_officer', 'super_admin');
$$;
REVOKE ALL ON FUNCTION public.erp_construction_can_manage() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.erp_construction_can_manage() TO authenticated;

CREATE FUNCTION public.erp_save_construction_milestone_template(
  target_property_type text,
  milestone_templates jsonb
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  actor uuid := auth.uid();
  property_type_key text := lower(btrim(coalesce(target_property_type, '')));
  milestone record;
  weight_total numeric(7,2) := 0;
  template_count integer;
BEGIN
  IF public.erp_role() NOT IN ('project_officer', 'super_admin') THEN
    RAISE EXCEPTION 'Project Department access required' USING ERRCODE = '42501';
  END IF;
  IF property_type_key !~ '^[a-z0-9][a-z0-9 _-]{0,49}$'
    OR jsonb_typeof(milestone_templates) IS DISTINCT FROM 'array'
    OR jsonb_array_length(milestone_templates) NOT BETWEEN 1 AND 20 THEN
    RAISE EXCEPTION 'Invalid milestone template' USING ERRCODE = '22023';
  END IF;

  SELECT count(*), coalesce(sum(item.weight),0)
  INTO template_count, weight_total
  FROM jsonb_to_recordset(milestone_templates) AS item(
    sequence integer, name text, description text, weight numeric
  )
  WHERE item.sequence > 0 AND length(btrim(coalesce(item.name,''))) BETWEEN 1 AND 100
    AND length(coalesce(item.description,'')) <= 1000 AND item.weight BETWEEN 0 AND 100;
  IF template_count <> jsonb_array_length(milestone_templates) OR weight_total <> 100
    OR (SELECT count(DISTINCT item.sequence) FROM jsonb_to_recordset(milestone_templates)
      AS item(sequence integer, name text, description text, weight numeric)) <> template_count
    OR (SELECT count(DISTINCT lower(btrim(item.name))) FROM jsonb_to_recordset(milestone_templates)
      AS item(sequence integer, name text, description text, weight numeric)) <> template_count THEN
    RAISE EXCEPTION 'Templates need unique milestones with weights totalling 100 percent' USING ERRCODE = '22023';
  END IF;

  UPDATE public.construction_milestone_templates
  SET is_active = false, updated_at = now()
  WHERE property_type = property_type_key
    AND sequence NOT IN (
      SELECT item.sequence FROM jsonb_to_recordset(milestone_templates)
        AS item(sequence integer, name text, description text, weight numeric)
    );
  FOR milestone IN SELECT * FROM jsonb_to_recordset(milestone_templates)
    AS item(sequence integer, name text, description text, weight numeric)
  LOOP
    INSERT INTO public.construction_milestone_templates (
      property_type, sequence, name, description, weight, is_active, created_by, updated_at
    )
    VALUES (
      property_type_key, milestone.sequence, btrim(milestone.name),
      coalesce(milestone.description,''), milestone.weight, true, actor, now()
    )
    ON CONFLICT (property_type, sequence) DO UPDATE SET
      name = EXCLUDED.name, description = EXCLUDED.description, weight = EXCLUDED.weight,
      is_active = true, created_by = actor, updated_at = now();
  END LOOP;
END;
$$;
REVOKE ALL ON FUNCTION public.erp_save_construction_milestone_template(text,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.erp_save_construction_milestone_template(text,jsonb) TO authenticated;

CREATE FUNCTION public.erp_construction_summary() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  viewer_role text := public.erp_role();
  summary jsonb;
BEGIN
  IF viewer_role NOT IN ('project_officer', 'super_admin', 'admin_officer', 'coo', 'director', 'ia') THEN
    RAISE EXCEPTION 'Construction workspace access forbidden' USING ERRCODE = '42501';
  END IF;
  SELECT jsonb_build_object(
    'total', count(*),
    'active', count(*) FILTER (WHERE c.status IN ('in_progress','delayed','on_hold')),
    'awaiting_commencement', count(*) FILTER (WHERE c.status = 'awaiting_commencement'),
    'in_progress', count(*) FILTER (WHERE c.status = 'in_progress'),
    'delayed', count(*) FILTER (WHERE c.status = 'delayed'),
    'overdue', count(*) FILTER (WHERE c.status = 'delayed' OR EXISTS (
      SELECT FROM public.construction_milestones m WHERE m.construction_id = c.id
        AND m.planned_completion < current_date AND m.status NOT IN ('completed','not_applicable')
    )),
    'construction_completed', count(*) FILTER (WHERE c.status = 'construction_completed'),
    'awaiting_handover', count(*) FILTER (WHERE c.status = 'awaiting_handover'),
    'handed_over', count(*) FILTER (WHERE c.status = 'handed_over'),
    'newly_activated', count(*) FILTER (WHERE c.created_at >= now() - interval '7 days'),
    'outstandingReports', (
      SELECT count(*) FROM public.construction_daily_reports r
      JOIN public.construction_records eligible ON eligible.id = r.construction_id
      WHERE r.status = 'draft' AND (viewer_role <> 'ia' OR eligible.advisor_id = auth.uid())
    )
  ) INTO summary
  FROM public.construction_records c
  WHERE viewer_role <> 'ia' OR c.advisor_id = auth.uid();
  RETURN summary;
END;
$$;
REVOKE ALL ON FUNCTION public.erp_construction_summary() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.erp_construction_summary() TO authenticated;

CREATE FUNCTION public.erp_client_construction_progress(target_record uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  result jsonb;
BEGIN
  IF public.erp_role() IS DISTINCT FROM 'customer' THEN
    RAISE EXCEPTION 'Customer access required' USING ERRCODE = '42501';
  END IF;

  SELECT jsonb_build_object(
    'id', c.id,
    'clientReference', a.account_number,
    'project', p.name,
    'location', p.location,
    'propertyType', c.property_type,
    'propertyUnit', c.property_unit,
    'trackingType', c.tracking_type,
    'status', c.status,
    'progress', c.overall_progress,
    'currentStage', (
      SELECT m.name FROM public.construction_milestones m
      WHERE m.construction_id = c.id AND m.client_visible
      ORDER BY CASE m.status WHEN 'in_progress' THEN 0 WHEN 'delayed' THEN 0 WHEN 'upcoming' THEN 1 ELSE 2 END,
        m.sequence LIMIT 1
    ),
    'commencementDate', c.commencement_date,
    'expectedCompletionDate', c.expected_completion_date,
    'updatedAt', c.updated_at,
    'advisor', (
      SELECT jsonb_build_object('name', concat_ws(' ', profile.first_name, profile.last_name),
        'email', profile.email, 'phone', profile.phone)
      FROM public.profiles profile WHERE profile.id = c.advisor_id
    ),
    'milestones', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'name', m.name, 'description', m.description, 'sequence', m.sequence,
        'plannedCompletion', m.planned_completion, 'progress', m.progress,
        'status', m.status, 'updatedAt', m.updated_at
      ) ORDER BY m.sequence)
      FROM public.construction_milestones m
      WHERE m.construction_id = c.id AND m.client_visible
    ), '[]'::jsonb),
    'reports', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'periodStart', w.period_start, 'periodEnd', w.period_end,
        'progress', w.current_progress, 'summary', w.client_summary, 'publishedAt', w.published_at
      ) ORDER BY w.period_start DESC)
      FROM public.construction_weekly_reports w
      WHERE w.construction_id = c.id AND w.status = 'published'
        AND w.client_summary IS NOT NULL
    ), '[]'::jsonb),
    'media', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', d.id, 'title', d.title, 'category', d.category, 'createdAt', d.created_at
      ) ORDER BY d.created_at DESC)
      FROM public.construction_documents d
      WHERE d.construction_id = c.id AND d.visibility = 'client'
    ), '[]'::jsonb)
  ) INTO result
  FROM public.construction_records c
  JOIN public.customers customer ON customer.id = c.customer_id
  JOIN public.client_accounts a ON a.id = c.client_account_id
  JOIN public.property_projects p ON p.id = c.project_id
  WHERE c.id = target_record AND customer.profile_id = auth.uid();

  IF result IS NULL THEN
    RAISE EXCEPTION 'Construction record not found' USING ERRCODE = 'P0002';
  END IF;
  RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION public.erp_client_construction_progress(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.erp_client_construction_progress(uuid) TO authenticated;

CREATE FUNCTION public.erp_client_construction_list() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  result jsonb;
BEGIN
  IF public.erp_role() IS DISTINCT FROM 'customer' THEN
    RAISE EXCEPTION 'Customer access required' USING ERRCODE = '42501';
  END IF;
  SELECT coalesce(jsonb_agg(public.erp_client_construction_progress(c.id)
    ORDER BY c.created_at DESC, c.id), '[]'::jsonb)
  INTO result
  FROM public.construction_records c
  JOIN public.customers customer ON customer.id = c.customer_id
  WHERE customer.profile_id = auth.uid();
  RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION public.erp_client_construction_list() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.erp_client_construction_list() TO authenticated;

CREATE FUNCTION public.erp_client_construction_document(target_document uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  result jsonb;
BEGIN
  IF public.erp_role() IS DISTINCT FROM 'customer' THEN
    RAISE EXCEPTION 'Customer access required' USING ERRCODE = '42501';
  END IF;
  SELECT jsonb_build_object('storagePath', d.storage_path, 'mimeType', d.mime_type, 'title', d.title)
  INTO result
  FROM public.construction_documents d
  JOIN public.construction_records construction ON construction.id = d.construction_id
  JOIN public.customers customer ON customer.id = construction.customer_id
  WHERE d.id = target_document AND d.visibility = 'client' AND customer.profile_id = auth.uid();
  IF result IS NULL THEN
    RAISE EXCEPTION 'Published construction document not found' USING ERRCODE = 'P0002';
  END IF;
  RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION public.erp_client_construction_document(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.erp_client_construction_document(uuid) TO authenticated;

CREATE FUNCTION public.erp_activate_construction_after_payment() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  sale public.property_transactions;
  property public.prospects;
  construction_id uuid;
  account_id uuid;
  reference_number text;
  required_payment_policy text;
  verified_total numeric(16,2);
  tracking_kind text;
BEGIN
  IF NEW.status <> 'verified' OR OLD.status = 'verified' THEN
    RETURN NEW;
  END IF;

  SELECT t.* INTO sale FROM public.property_transactions t WHERE t.id = NEW.transaction_id;
  IF sale.id IS NULL OR sale.final_price IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT value #>> '{}' INTO required_payment_policy
  FROM public.system_settings WHERE key = 'agreement_payment_policy';
  SELECT coalesce(sum(p.amount), 0) INTO verified_total
  FROM public.payments p
  WHERE p.transaction_id = sale.id AND p.status = 'verified';
  IF required_payment_policy = 'full' AND verified_total < sale.final_price THEN
    RETURN NEW;
  END IF;
  IF verified_total <= 0 THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.client_accounts (customer_id, created_by)
  VALUES (sale.customer_id, coalesce(NEW.verified_by, sale.advisor_id))
  ON CONFLICT (customer_id) DO NOTHING;
  SELECT a.id, a.account_number INTO account_id, reference_number
  FROM public.client_accounts a WHERE a.customer_id = sale.customer_id;

  SELECT pr.* INTO property FROM public.prospects pr WHERE pr.id = sale.prospect_id;
  tracking_kind := CASE
    WHEN lower(btrim(coalesce(property.property_type, ''))) IN ('land', 'lands', 'land only', 'plot', 'plots', 'plot of land')
      THEN 'not_applicable'
    ELSE 'building'
  END;

  INSERT INTO public.construction_records (
    transaction_id, customer_id, client_account_id, project_id, advisor_id,
    property_type, property_unit, tracking_type, status
  )
  VALUES (
    sale.id, sale.customer_id, account_id, sale.project_id, sale.advisor_id,
    coalesce(property.property_type, ''), property.interested_unit, tracking_kind,
    CASE WHEN tracking_kind = 'not_applicable' THEN 'not_applicable' ELSE 'awaiting_commencement' END
  )
  ON CONFLICT (transaction_id) DO NOTHING
  RETURNING id INTO construction_id;

  IF construction_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF tracking_kind <> 'not_applicable' THEN
    INSERT INTO public.construction_milestones (
      construction_id, template_id, sequence, name, description, weight
    )
    SELECT construction_id, template.id, template.sequence, template.name, template.description, template.weight
    FROM public.construction_milestone_templates template
    WHERE template.property_type = CASE
      WHEN EXISTS (
        SELECT FROM public.construction_milestone_templates configured
        WHERE configured.property_type = lower(btrim(coalesce(property.property_type, '')))
          AND configured.is_active
      ) THEN lower(btrim(coalesce(property.property_type, '')))
      ELSE 'default'
    END
      AND template.is_active
    ORDER BY template.sequence;
  END IF;

  INSERT INTO public.audit_logs (action, entity, entity_id, user_id, user_role, new_value, remarks)
  VALUES (
    'construction_activated',
    'construction_record',
    construction_id,
    coalesce(NEW.verified_by, sale.advisor_id),
    'finance_officer',
    jsonb_build_object('transaction_id', sale.id, 'client_reference', reference_number, 'tracking_type', tracking_kind),
    'Activated after the required verified payment was recorded.'
  );

  INSERT INTO public.notifications (user_id, title, body, link, entity, entity_id)
  SELECT DISTINCT
    p.id,
    'Construction tracking activated',
    'A verified client deposit is ready for construction tracking: ' || reference_number,
    CASE
      WHEN p.system_role = 'customer' THEN '/portal/progress/' || construction_id
      ELSE '/dashboard/construction/' || construction_id
    END,
    'construction_record',
    construction_id
  FROM public.profiles p
  WHERE p.status = 'active'
    AND (
      p.system_role IN ('project_officer', 'admin_officer')
      OR p.id = sale.advisor_id
      OR (p.system_role = 'customer' AND p.id = (
        SELECT c.profile_id FROM public.customers c WHERE c.id = sale.customer_id
      ))
    );
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.erp_activate_construction_after_payment() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER erp_activate_construction_after_payment
AFTER UPDATE OF status ON public.payments
FOR EACH ROW
WHEN (NEW.status = 'verified' AND OLD.status IS DISTINCT FROM 'verified')
EXECUTE FUNCTION public.erp_activate_construction_after_payment();

CREATE FUNCTION public.erp_update_construction_milestone(
  target_milestone uuid,
  next_progress numeric,
  next_status text,
  next_planned_start date,
  next_planned_completion date,
  next_actual_start date,
  next_actual_completion date,
  next_assigned_officer uuid,
  next_remarks text,
  change_reason text,
  publish_to_client boolean
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  actor uuid := auth.uid();
  milestone public.construction_milestones;
  record public.construction_records;
  clean_reason text := nullif(btrim(coalesce(change_reason, '')), '');
  clean_remarks text := btrim(coalesce(next_remarks, ''));
  computed_progress numeric(5,2);
  resulting_status text;
BEGIN
  IF NOT public.erp_construction_can_manage() THEN
    RAISE EXCEPTION 'Project Department access required' USING ERRCODE = '42501';
  END IF;
  IF next_progress IS NULL OR next_progress NOT BETWEEN 0 AND 100
    OR next_status NOT IN ('upcoming', 'in_progress', 'completed', 'delayed', 'on_hold', 'not_applicable')
    OR length(clean_remarks) > 2000 OR (next_planned_start IS NOT NULL AND next_planned_completion IS NOT NULL
      AND next_planned_completion < next_planned_start)
    OR (next_actual_start IS NOT NULL AND next_actual_completion IS NOT NULL
      AND next_actual_completion < next_actual_start) THEN
    RAISE EXCEPTION 'Invalid construction milestone update' USING ERRCODE = '22023';
  END IF;

  SELECT m.* INTO milestone FROM public.construction_milestones m
  WHERE m.id = target_milestone FOR UPDATE;
  IF milestone.id IS NULL THEN
    RAISE EXCEPTION 'Construction milestone not found' USING ERRCODE = 'P0002';
  END IF;
  SELECT c.* INTO record FROM public.construction_records c
  WHERE c.id = milestone.construction_id FOR UPDATE;

  IF next_assigned_officer IS NOT NULL AND NOT EXISTS (
    SELECT FROM public.profiles p WHERE p.id = next_assigned_officer
      AND p.status = 'active' AND p.system_role = 'project_officer'
  ) THEN
    RAISE EXCEPTION 'Choose an active Project Officer' USING ERRCODE = '22023';
  END IF;
  IF (next_status = 'completed' AND next_progress <> 100)
    OR (next_status = 'upcoming' AND next_progress <> 0)
    OR (next_status = 'not_applicable' AND next_progress <> 0) THEN
    RAISE EXCEPTION 'Milestone progress must match its status' USING ERRCODE = '22023';
  END IF;
  IF next_progress < milestone.progress AND clean_reason IS NULL THEN
    RAISE EXCEPTION 'A reason is required when progress is reduced' USING ERRCODE = '22023';
  END IF;

  UPDATE public.construction_milestones SET
    progress = next_progress,
    status = next_status,
    planned_start = next_planned_start,
    planned_completion = next_planned_completion,
    actual_start = next_actual_start,
    actual_completion = next_actual_completion,
    assigned_officer_id = next_assigned_officer,
    progress_remarks = clean_remarks,
    client_visible = publish_to_client,
    updated_by = actor,
    updated_at = now()
  WHERE id = target_milestone;

  SELECT CASE WHEN sum(weight) FILTER (WHERE status <> 'not_applicable') = 0 THEN 0
    ELSE round(sum(weight * progress) FILTER (WHERE status <> 'not_applicable')
      / sum(weight) FILTER (WHERE status <> 'not_applicable'), 2) END
  INTO computed_progress
  FROM public.construction_milestones WHERE construction_id = record.id;

  SELECT CASE
    WHEN bool_and(status IN ('completed', 'not_applicable')) THEN 'construction_completed'
    WHEN bool_or(status = 'delayed') THEN 'delayed'
    WHEN bool_or(status = 'in_progress') THEN 'in_progress'
    WHEN bool_or(status = 'on_hold') THEN 'on_hold'
    ELSE 'awaiting_commencement'
  END INTO resulting_status
  FROM public.construction_milestones WHERE construction_id = record.id;

  UPDATE public.construction_records SET
    overall_progress = computed_progress,
    status = CASE
      WHEN status IN ('awaiting_handover', 'handed_over') THEN status
      ELSE resulting_status
    END,
    commencement_date = coalesce(commencement_date, next_actual_start),
    completed_at = CASE WHEN resulting_status = 'construction_completed' THEN coalesce(completed_at, now()) ELSE NULL END,
    last_updated_by = actor,
    updated_at = now()
  WHERE id = record.id;

  IF milestone.progress IS DISTINCT FROM next_progress OR milestone.status IS DISTINCT FROM next_status
    OR milestone.progress_remarks IS DISTINCT FROM clean_remarks OR milestone.client_visible IS DISTINCT FROM publish_to_client THEN
    INSERT INTO public.construction_progress_updates (
      construction_id, milestone_id, previous_progress, new_progress, previous_status, new_status,
      remarks, reason, client_visible, created_by
    )
    VALUES (
      record.id, milestone.id, milestone.progress, next_progress, milestone.status, next_status,
      clean_remarks, clean_reason, publish_to_client, actor
    );
    INSERT INTO public.audit_logs (action, entity, entity_id, user_id, user_role, old_value, new_value, remarks)
    VALUES (
      'construction_milestone_updated', 'construction_milestone', milestone.id, actor, public.erp_role(),
      jsonb_build_object('progress', milestone.progress, 'status', milestone.status),
      jsonb_build_object('progress', next_progress, 'status', next_status, 'overall_progress', computed_progress),
      coalesce(clean_reason, clean_remarks)
    );
  END IF;

  IF milestone.status IS DISTINCT FROM next_status AND next_status IN ('completed', 'delayed') THEN
    INSERT INTO public.notifications (user_id, title, body, link, entity, entity_id)
    SELECT p.id,
      CASE next_status WHEN 'completed' THEN 'Construction milestone completed' ELSE 'Construction delay reported' END,
      milestone.name || ' · ' || computed_progress || '% overall progress',
      CASE WHEN p.system_role = 'customer' THEN '/portal/progress/' || record.id
        ELSE '/dashboard/construction/' || record.id END,
      'construction_record',
      record.id
    FROM public.profiles p
    WHERE p.status = 'active'
      AND (
        p.system_role IN ('admin_officer', 'coo')
        OR p.id = record.advisor_id
        OR (next_status = 'completed' AND publish_to_client AND p.system_role = 'customer'
          AND p.id = (SELECT c.profile_id FROM public.customers c WHERE c.id = record.customer_id))
      );
  END IF;

  RETURN jsonb_build_object('constructionId', record.id, 'progress', computed_progress, 'status', resulting_status);
END;
$$;
REVOKE ALL ON FUNCTION public.erp_update_construction_milestone(uuid,numeric,text,date,date,date,date,uuid,text,text,boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.erp_update_construction_milestone(uuid,numeric,text,date,date,date,date,uuid,text,text,boolean) TO authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
