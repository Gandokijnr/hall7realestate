-- Finance client access restrictions and Administration approval workflow.
-- Finance sees only finance-related records for a client unless an Administrative Officer
-- approves a time-limited (default 24h) access request for that client.

CREATE TABLE public.finance_client_access_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  transaction_id uuid REFERENCES public.property_transactions(id) ON DELETE SET NULL,
  requested_by uuid NOT NULL REFERENCES public.profiles(id),
  reason text NOT NULL CHECK (length(btrim(reason)) BETWEEN 5 AND 1000),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'revoked')),
  reviewed_by uuid REFERENCES public.profiles(id),
  review_remarks text,
  reviewed_at timestamptz,
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX erp_finance_access_pending_unique
  ON public.finance_client_access_requests (customer_id, requested_by)
  WHERE status = 'pending';

CREATE INDEX erp_finance_access_lookup
  ON public.finance_client_access_requests (customer_id, requested_by, status, expires_at DESC);

CREATE INDEX erp_finance_access_status_created
  ON public.finance_client_access_requests (status, created_at DESC);

ALTER TABLE public.finance_client_access_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.finance_client_access_requests FROM anon, authenticated;
GRANT SELECT ON TABLE public.finance_client_access_requests TO authenticated;
GRANT ALL ON TABLE public.finance_client_access_requests TO service_role;

CREATE POLICY "Finance and Admin read client access requests"
  ON public.finance_client_access_requests FOR SELECT TO authenticated
  USING (
    (public.erp_role() = 'finance_officer' AND requested_by = auth.uid())
    OR public.erp_role() = 'admin_officer'
  );

CREATE FUNCTION public.erp_finance_has_client_access(
  target_customer uuid,
  viewer uuid DEFAULT auth.uid()
) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.finance_client_access_requests r
    WHERE r.customer_id = target_customer
      AND r.requested_by = viewer
      AND r.status = 'approved'
      AND r.expires_at > now()
  );
$$;

REVOKE ALL ON FUNCTION public.erp_finance_has_client_access(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.erp_finance_has_client_access(uuid, uuid) TO authenticated;

-- Enforce client access gating on direct reads of non-finance tables for Finance.
DROP POLICY "Staff read scoped prospects" ON public.prospects;
CREATE POLICY "Staff read scoped prospects" ON public.prospects FOR SELECT TO authenticated
USING (
  public.erp_role() <> 'customer'
  AND public.erp_can_read_sale(advisor_id, customer_id, 'prospect')
  AND (public.erp_role() <> 'finance_officer' OR public.erp_finance_has_client_access(customer_id))
);

DROP POLICY "Staff read scoped stage history" ON public.transaction_stage_history;
CREATE POLICY "Staff read scoped stage history" ON public.transaction_stage_history FOR SELECT TO authenticated
USING (
  public.erp_role() <> 'customer'
  AND EXISTS (
    SELECT 1 FROM public.property_transactions t
    WHERE t.id = transaction_id
      AND (public.erp_role() <> 'finance_officer' OR public.erp_finance_has_client_access(t.customer_id))
  )
);

DROP POLICY IF EXISTS "Read client files through the linked sale" ON public.client_files;
CREATE POLICY "Read client files through the linked sale" ON public.client_files FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.property_transactions t
    WHERE t.id = transaction_id
      AND (public.erp_role() <> 'finance_officer' OR public.erp_finance_has_client_access(t.customer_id))
  )
);

CREATE FUNCTION public.erp_request_finance_client_access(
  target_transaction uuid,
  request_reason text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  actor uuid := auth.uid();
  sale public.property_transactions;
  customer_name text;
  cleaned_reason text := btrim(coalesce(request_reason, ''));
  existing_req public.finance_client_access_requests;
  active_expires timestamptz;
  created_req public.finance_client_access_requests;
BEGIN
  IF public.erp_role() IS DISTINCT FROM 'finance_officer' THEN
    RAISE EXCEPTION 'Only Finance can request client details access' USING ERRCODE = '42501';
  END IF;
  IF length(cleaned_reason) NOT BETWEEN 5 AND 1000 THEN
    RAISE EXCEPTION 'Enter a reason for requesting full client access (5-1000 characters)' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO sale FROM public.property_transactions WHERE id = target_transaction;
  IF sale.id IS NULL THEN
    RAISE EXCEPTION 'Transaction not found' USING ERRCODE = 'P0001';
  END IF;

  SELECT r.expires_at INTO active_expires
  FROM public.finance_client_access_requests r
  WHERE r.customer_id = sale.customer_id
    AND r.requested_by = actor
    AND r.status = 'approved'
    AND r.expires_at > now()
  ORDER BY r.expires_at DESC
  LIMIT 1;

  IF active_expires IS NOT NULL THEN
    RETURN jsonb_build_object('status', 'approved', 'expiresAt', active_expires, 'alreadyActive', true);
  END IF;

  SELECT * INTO existing_req
  FROM public.finance_client_access_requests r
  WHERE r.customer_id = sale.customer_id
    AND r.requested_by = actor
    AND r.status = 'pending'
  LIMIT 1;

  IF existing_req.id IS NOT NULL THEN
    RETURN jsonb_build_object('id', existing_req.id, 'status', 'pending', 'alreadyPending', true);
  END IF;

  INSERT INTO public.finance_client_access_requests (customer_id, transaction_id, requested_by, reason, status)
  VALUES (sale.customer_id, sale.id, actor, cleaned_reason, 'pending')
  RETURNING * INTO created_req;

  SELECT c.full_name INTO customer_name FROM public.customers c WHERE c.id = sale.customer_id;

  INSERT INTO public.audit_logs (action, entity, entity_id, user_id, user_role, new_value, remarks)
  VALUES (
    'finance_access_requested',
    'finance_client_access_request',
    created_req.id,
    actor,
    'finance_officer',
    jsonb_build_object('customer_id', sale.customer_id, 'transaction_id', sale.id, 'reference', sale.reference_number),
    cleaned_reason
  );

  INSERT INTO public.notifications (user_id, title, body, link, entity, entity_id)
  SELECT
    p.id,
    'Finance access request',
    coalesce(customer_name, sale.reference_number) || ' · ' || sale.reference_number,
    '/dashboard/administration#finance-access-requests',
    'finance_client_access_request',
    created_req.id
  FROM public.profiles p
  WHERE p.system_role = 'admin_officer' AND p.status = 'active';

  RETURN jsonb_build_object('id', created_req.id, 'status', created_req.status);
END;
$$;

REVOKE ALL ON FUNCTION public.erp_request_finance_client_access(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.erp_request_finance_client_access(uuid, text) TO authenticated;

CREATE FUNCTION public.erp_review_finance_client_access(
  request_id uuid,
  decision text,
  remarks text DEFAULT NULL,
  duration_hours integer DEFAULT 24
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  actor uuid := auth.uid();
  req public.finance_client_access_requests;
  updated_req public.finance_client_access_requests;
  cleaned_remarks text := nullif(btrim(coalesce(remarks, '')), '');
  hours integer := coalesce(duration_hours, 24);
  customer_name text;
  target_tx uuid;
  audit_action text;
  notif_title text;
  notif_body text;
BEGIN
  IF public.erp_role() IS DISTINCT FROM 'admin_officer' THEN
    RAISE EXCEPTION 'Only Administration can review Finance access requests' USING ERRCODE = '42501';
  END IF;
  IF decision NOT IN ('approve', 'reject', 'revoke') THEN
    RAISE EXCEPTION 'Invalid access review decision' USING ERRCODE = '22023';
  END IF;
  IF hours NOT BETWEEN 1 AND 168 THEN
    RAISE EXCEPTION 'Access duration must be between 1 and 168 hours' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO req FROM public.finance_client_access_requests WHERE id = request_id FOR UPDATE;
  IF req.id IS NULL THEN
    RAISE EXCEPTION 'Access request not found' USING ERRCODE = 'P0001';
  END IF;

  IF decision IN ('approve', 'reject') AND req.status <> 'pending' THEN
    RAISE EXCEPTION 'This access request has already been reviewed' USING ERRCODE = 'P0001';
  END IF;
  IF decision = 'reject' AND cleaned_remarks IS NULL THEN
    RAISE EXCEPTION 'Enter a reason for declining the access request' USING ERRCODE = '22023';
  END IF;
  IF decision = 'revoke' AND (req.status <> 'approved' OR req.expires_at <= now()) THEN
    RAISE EXCEPTION 'Only active approved access can be revoked' USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.finance_client_access_requests
  SET
    status = CASE decision WHEN 'approve' THEN 'approved' WHEN 'reject' THEN 'rejected' ELSE 'revoked' END,
    reviewed_by = actor,
    reviewed_at = now(),
    review_remarks = coalesce(cleaned_remarks, review_remarks),
    expires_at = CASE decision
      WHEN 'approve' THEN now() + make_interval(hours => hours)
      WHEN 'revoke' THEN now()
      ELSE expires_at
    END,
    updated_at = now()
  WHERE id = req.id
  RETURNING * INTO updated_req;

  SELECT c.full_name INTO customer_name FROM public.customers c WHERE c.id = req.customer_id;
  target_tx := coalesce(
    req.transaction_id,
    (SELECT t.id FROM public.property_transactions t WHERE t.customer_id = req.customer_id ORDER BY t.created_at DESC LIMIT 1)
  );

  audit_action := CASE decision
    WHEN 'approve' THEN 'finance_access_approved'
    WHEN 'reject' THEN 'finance_access_rejected'
    ELSE 'finance_access_revoked'
  END;

  INSERT INTO public.audit_logs (action, entity, entity_id, user_id, user_role, old_value, new_value, remarks)
  VALUES (
    audit_action,
    'finance_client_access_request',
    req.id,
    actor,
    'admin_officer',
    jsonb_build_object('status', req.status, 'expires_at', req.expires_at),
    jsonb_build_object('status', updated_req.status, 'expires_at', updated_req.expires_at, 'customer_id', req.customer_id),
    cleaned_remarks
  );

  notif_title := CASE decision
    WHEN 'approve' THEN 'Full client access approved'
    WHEN 'reject' THEN 'Client access request declined'
    ELSE 'Client access revoked'
  END;
  notif_body := coalesce(customer_name, 'Client') || CASE decision
    WHEN 'approve' THEN ' · active for ' || hours || ' hours'
    ELSE coalesce(' · ' || cleaned_remarks, '')
  END;

  INSERT INTO public.notifications (user_id, title, body, link, entity, entity_id)
  VALUES (
    req.requested_by,
    notif_title,
    notif_body,
    CASE WHEN target_tx IS NOT NULL THEN '/transactions/' || target_tx ELSE '/dashboard/finance' END,
    'finance_client_access_request',
    req.id
  );

  RETURN jsonb_build_object(
    'id', updated_req.id,
    'status', updated_req.status,
    'expiresAt', updated_req.expires_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.erp_review_finance_client_access(uuid, text, text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.erp_review_finance_client_access(uuid, text, text, integer) TO authenticated;

