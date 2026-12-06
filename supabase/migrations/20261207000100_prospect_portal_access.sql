CREATE OR REPLACE FUNCTION public.erp_prospect_portal_contact(target uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $portal_contact$
  SELECT jsonb_build_object(
    'email', c.email,
    'fullName', c.full_name,
    'phone', c.phone,
    'status', CASE
      WHEN c.profile_id IS NOT NULL THEN 'existing'
      WHEN p.id IS NOT NULL AND (p.system_role <> 'customer' OR p.status <> 'active') THEN 'unavailable'
      WHEN u.email_confirmed_at IS NOT NULL THEN 'existing'
      ELSE 'invite'
    END
  )
  FROM public.property_transactions t
  JOIN public.customers c ON c.id = t.customer_id
  LEFT JOIN auth.users u ON lower(u.email) = lower(c.email)
  LEFT JOIN public.profiles p ON p.id = u.id
  WHERE t.id = target AND t.advisor_id = auth.uid() AND public.erp_role() = 'ia';
$portal_contact$;
REVOKE ALL ON FUNCTION public.erp_prospect_portal_contact(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.erp_prospect_portal_contact(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.erp_register_portal_prospect(payload jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $portal_prospect$
DECLARE
  email_address text := nullif(lower(btrim(payload->>'email')), '');
  registration jsonb;
  transaction_id uuid;
  contact public.customers;
  portal jsonb;
BEGIN
  IF email_address IS NULL THEN
    RAISE EXCEPTION 'A client email is required';
  END IF;
  registration := public.erp_register_prospect(payload);
  transaction_id := (registration #>> '{transaction,id}')::uuid;
  SELECT c.* INTO STRICT contact FROM public.property_transactions t
    JOIN public.customers c ON c.id = t.customer_id WHERE t.id = transaction_id FOR UPDATE OF c;

  IF (contact.email IS NOT NULL AND lower(contact.email) <> email_address)
    OR (contact.profile_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM auth.users u WHERE u.id = contact.profile_id AND lower(u.email) = email_address
    )) THEN
    RAISE EXCEPTION 'Email does not match the existing customer';
  END IF;
  IF contact.email IS NULL THEN
    UPDATE public.customers SET email = email_address WHERE id = contact.id;
  END IF;
  portal := public.erp_prospect_portal_contact(transaction_id);
  IF portal->>'status' = 'unavailable' THEN
    RAISE EXCEPTION 'This email cannot be used for a client portal';
  END IF;
  RETURN registration || jsonb_build_object('portal', portal);
END;
$portal_prospect$;
REVOKE ALL ON FUNCTION public.erp_register_portal_prospect(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.erp_register_portal_prospect(jsonb) TO authenticated;
