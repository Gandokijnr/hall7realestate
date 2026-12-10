BEGIN;

CREATE OR REPLACE FUNCTION public.erp_finance_can_read_sale(target_transaction uuid,target_customer uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT public.erp_role() <> 'finance_officer'
    OR public.erp_finance_has_client_access(target_customer)
    OR EXISTS (
      SELECT FROM public.payments p
      WHERE p.transaction_id=target_transaction AND p.status IN ('pending','verified')
    );
$$;
REVOKE ALL ON FUNCTION public.erp_finance_can_read_sale(uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.erp_finance_can_read_sale(uuid,uuid) TO authenticated;

CREATE POLICY "Finance may read paid or reviewable sales only" ON public.property_transactions
AS RESTRICTIVE FOR SELECT TO authenticated
USING (
  public.erp_role() <> 'finance_officer'
  OR public.erp_finance_can_read_sale(id,customer_id)
);

DROP POLICY "Scoped customer identity" ON public.customers;
CREATE POLICY "Scoped customer identity" ON public.customers FOR SELECT TO authenticated
USING (
  (public.erp_role() = 'customer' AND profile_id = auth.uid())
  OR (public.erp_role() <> 'customer' AND public.erp_role() <> 'finance_officer'
    AND EXISTS (SELECT FROM public.property_transactions t WHERE t.customer_id=customers.id))
  OR (public.erp_role() = 'finance_officer' AND public.erp_finance_has_client_access(customers.id))
);

CREATE OR REPLACE FUNCTION public.erp_request_finance_client_access(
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
  IF NOT public.erp_finance_can_read_sale(sale.id, sale.customer_id) THEN
    RAISE EXCEPTION 'Payment evidence is required before requesting client details' USING ERRCODE = '42501';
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

NOTIFY pgrst, 'reload schema';
COMMIT;
