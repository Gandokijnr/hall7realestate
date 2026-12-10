BEGIN;

ALTER TABLE public.construction_records
  ALTER COLUMN client_account_id DROP NOT NULL,
  ADD COLUMN current_milestone_id uuid
  REFERENCES public.construction_milestones(id) ON DELETE SET NULL;

CREATE INDEX construction_records_current_milestone
  ON public.construction_records(current_milestone_id);

CREATE OR REPLACE FUNCTION public.erp_construction_can_manage() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT public.erp_role() = 'super_admin';
$$;

CREATE OR REPLACE FUNCTION public.erp_client_construction_list() RETURNS jsonb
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
  WHERE customer.profile_id = auth.uid()
    AND c.client_account_id IS NOT NULL;
  RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION public.erp_client_construction_list() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.erp_client_construction_list() TO authenticated;

CREATE OR REPLACE FUNCTION public.erp_save_construction_milestone_template(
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
  IF public.erp_role() <> 'super_admin' THEN
    RAISE EXCEPTION 'Super Admin access required' USING ERRCODE = '42501';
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

CREATE OR REPLACE FUNCTION public.erp_activate_construction_after_payment() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  sale public.property_transactions;
  property public.prospects;
  new_record_id uuid;
  linked_record_id uuid;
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
  IF sale.id IS NULL THEN
    RETURN NEW;
  END IF;
  SELECT value #>> '{}' INTO required_payment_policy
  FROM public.system_settings WHERE key = 'agreement_payment_policy';
  SELECT coalesce(sum(p.amount), 0) INTO verified_total
  FROM public.payments p
  WHERE p.transaction_id = sale.id AND p.status = 'verified';
  IF verified_total <= 0 THEN
    RETURN NEW;
  END IF;

  IF sale.final_price IS NOT NULL
    AND (required_payment_policy IS DISTINCT FROM 'full' OR verified_total >= sale.final_price) THEN
    INSERT INTO public.client_accounts (customer_id, created_by)
    VALUES (sale.customer_id, coalesce(NEW.verified_by, sale.advisor_id))
    ON CONFLICT (customer_id) DO NOTHING;
    SELECT a.id, a.account_number INTO account_id, reference_number
    FROM public.client_accounts a WHERE a.customer_id = sale.customer_id;
  END IF;

  SELECT c.id INTO new_record_id FROM public.construction_records c
  WHERE c.transaction_id = sale.id;
  IF new_record_id IS NOT NULL THEN
    IF account_id IS NOT NULL THEN
      UPDATE public.construction_records
      SET client_account_id = account_id
      WHERE id = new_record_id AND client_account_id IS NULL
      RETURNING id INTO linked_record_id;
      IF linked_record_id IS NOT NULL THEN
        INSERT INTO public.notifications (user_id,title,body,link,entity,entity_id)
        SELECT customer.profile_id,'Project progress is now available',
          'Your Finance-verified payment has activated project progress updates.',
          '/portal/progress/' || new_record_id,'construction_record',new_record_id
        FROM public.customers customer
        JOIN public.profiles profile ON profile.id=customer.profile_id AND profile.status='active'
        WHERE customer.id=sale.customer_id;
      END IF;
    END IF;
    RETURN NEW;
  END IF;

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
  RETURNING id INTO new_record_id;

  IF new_record_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF tracking_kind <> 'not_applicable' THEN
    INSERT INTO public.construction_milestones (
      construction_id, template_id, sequence, name, description, weight
    )
    SELECT new_record_id, template.id, template.sequence, template.name, template.description, template.weight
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
    UPDATE public.construction_records
    SET current_milestone_id = (
      SELECT m.id FROM public.construction_milestones m
      WHERE m.construction_id = new_record_id ORDER BY m.sequence LIMIT 1
    )
    WHERE id = new_record_id;
  END IF;

  INSERT INTO public.audit_logs (action, entity, entity_id, user_id, user_role, new_value, remarks)
  VALUES (
    'construction_activated',
    'construction_record',
    new_record_id,
    coalesce(NEW.verified_by, sale.advisor_id),
    'finance_officer',
    jsonb_build_object('transaction_id', sale.id, 'client_reference', coalesce(reference_number,sale.reference_number,'Paid prospect'), 'tracking_type', tracking_kind),
    'Activated after the first verified payment was recorded.'
  );

  INSERT INTO public.notifications (user_id, title, body, link, entity, entity_id)
  SELECT DISTINCT
    p.id,
    'Paid prospect ready for project update',
    'A Finance-verified payment is ready for project-stage tracking: ' || coalesce(reference_number,sale.reference_number,'Paid prospect'),
    CASE
      WHEN p.system_role = 'customer' THEN '/portal/progress/' || new_record_id
      ELSE '/dashboard/construction'
    END,
    'construction_record',
    new_record_id
  FROM public.profiles p
  WHERE p.status = 'active'
    AND (
      p.system_role IN ('project_officer', 'admin_officer')
      OR p.id = sale.advisor_id
      OR (account_id IS NOT NULL AND p.system_role = 'customer' AND p.id = (
        SELECT c.profile_id FROM public.customers c WHERE c.id = sale.customer_id
      ))
    );
  RETURN NEW;
END;
$$;

DO $$
DECLARE
  sale record;
  property public.prospects;
  account_id uuid;
  new_record_id uuid;
  tracking_kind text;
  required_payment_policy text;
BEGIN
  SELECT value #>> '{}' INTO required_payment_policy
  FROM public.system_settings WHERE key = 'agreement_payment_policy';
  FOR sale IN
    SELECT DISTINCT ON (t.id) t.id,t.customer_id,t.project_id,t.advisor_id,t.prospect_id,
      t.final_price,sum(p.amount) OVER (PARTITION BY t.id) AS verified_total
    FROM public.property_transactions t
    JOIN public.payments p ON p.transaction_id = t.id AND p.status = 'verified' AND p.amount > 0
    WHERE NOT EXISTS (
      SELECT FROM public.construction_records c WHERE c.transaction_id = t.id
    )
    ORDER BY t.id
  LOOP
    account_id := NULL;
    IF sale.final_price IS NOT NULL
      AND (required_payment_policy IS DISTINCT FROM 'full' OR sale.verified_total >= sale.final_price) THEN
      INSERT INTO public.client_accounts (customer_id,created_by)
      VALUES (sale.customer_id,sale.advisor_id)
      ON CONFLICT (customer_id) DO NOTHING;
      SELECT a.id INTO account_id
      FROM public.client_accounts a WHERE a.customer_id=sale.customer_id;
    END IF;

    SELECT pr.* INTO property FROM public.prospects pr WHERE pr.id = sale.prospect_id;
    tracking_kind := CASE
      WHEN lower(btrim(coalesce(property.property_type,''))) IN ('land','lands','land only','plot','plots','plot of land')
        THEN 'not_applicable'
      ELSE 'building'
    END;
    INSERT INTO public.construction_records (
      transaction_id,customer_id,client_account_id,project_id,advisor_id,
      property_type,property_unit,tracking_type,status
    )
    VALUES (
      sale.id,sale.customer_id,account_id,sale.project_id,sale.advisor_id,
      coalesce(property.property_type,''),property.interested_unit,tracking_kind,
      CASE WHEN tracking_kind='not_applicable' THEN 'not_applicable' ELSE 'awaiting_commencement' END
    )
    ON CONFLICT (transaction_id) DO NOTHING
    RETURNING id INTO new_record_id;

    IF new_record_id IS NOT NULL AND tracking_kind <> 'not_applicable' THEN
      INSERT INTO public.construction_milestones (
        construction_id,template_id,sequence,name,description,weight
      )
      SELECT new_record_id,template.id,template.sequence,template.name,template.description,template.weight
      FROM public.construction_milestone_templates template
      WHERE template.property_type = CASE
        WHEN EXISTS (
          SELECT FROM public.construction_milestone_templates configured
          WHERE configured.property_type=lower(btrim(coalesce(property.property_type,'')))
            AND configured.is_active
        ) THEN lower(btrim(coalesce(property.property_type,'')))
        ELSE 'default'
      END AND template.is_active
      ORDER BY template.sequence;
      UPDATE public.construction_records
      SET current_milestone_id=(
        SELECT m.id FROM public.construction_milestones m
        WHERE m.construction_id=new_record_id ORDER BY m.sequence LIMIT 1
      )
      WHERE id=new_record_id;
    END IF;
  END LOOP;
END;
$$;

UPDATE public.construction_records c
SET current_milestone_id = (
  SELECT m.id FROM public.construction_milestones m
  WHERE m.construction_id = c.id ORDER BY m.sequence LIMIT 1
)
WHERE c.current_milestone_id IS NULL
  AND c.tracking_type <> 'not_applicable'
  AND EXISTS (SELECT FROM public.construction_milestones m WHERE m.construction_id = c.id);

COMMIT;
