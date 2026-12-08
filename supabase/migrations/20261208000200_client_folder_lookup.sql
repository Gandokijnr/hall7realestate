CREATE FUNCTION public.erp_client_folder(client_number text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE folder jsonb;
BEGIN
  IF public.erp_role() IS DISTINCT FROM 'admin_officer' THEN
    RAISE EXCEPTION 'Client folder access forbidden' USING ERRCODE='42501';
  END IF;
  SELECT jsonb_build_object(
    'clientId', a.account_number,
    'clientName', c.full_name,
    'transactions', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', t.id, 'reference', t.reference_number, 'stage', t.stage,
        'project', p.name, 'company', p.company_code
      ) ORDER BY t.created_at DESC, t.id)
      FROM public.property_transactions t
      JOIN public.property_projects p ON p.id=t.project_id
      WHERE t.customer_id=a.customer_id
        AND public.erp_can_read_sale(t.advisor_id,t.customer_id,t.stage)
    ),'[]'::jsonb)
  ) INTO folder
  FROM public.client_accounts a JOIN public.customers c ON c.id=a.customer_id
  WHERE a.account_number=client_number;
  RETURN folder;
END;
$$;
REVOKE ALL ON FUNCTION public.erp_client_folder(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.erp_client_folder(text) TO authenticated;
