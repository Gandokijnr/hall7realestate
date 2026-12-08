CREATE OR REPLACE FUNCTION public.erp_client_folder(client_number text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE folder jsonb;
BEGIN
  IF public.erp_role() IS DISTINCT FROM 'admin_officer' THEN
    RAISE EXCEPTION 'Client folder access forbidden' USING ERRCODE='42501';
  END IF;

  SELECT jsonb_build_object(
    'clientId', a.account_number,
    'reference', matched.offer_reference,
    'clientName', c.full_name,
    'transactions', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', t.id, 'reference', coalesce(accepted.offer_reference,t.reference_number), 'stage', t.stage,
        'project', p.name, 'company', p.company_code
      ) ORDER BY t.created_at DESC, t.id)
      FROM public.property_transactions t
      JOIN public.property_projects p ON p.id=t.project_id
      LEFT JOIN LATERAL (
        SELECT o.offer_reference FROM public.offer_letters o
        WHERE o.transaction_id=t.id AND o.status='customer_accepted'
        ORDER BY o.version DESC LIMIT 1
      ) accepted ON true
      WHERE t.customer_id=a.customer_id
        AND public.erp_can_read_sale(t.advisor_id,t.customer_id,t.stage)
    ),'[]'::jsonb)
  ) INTO folder
  FROM public.client_accounts a JOIN public.customers c ON c.id=a.customer_id
  LEFT JOIN (
    SELECT f.account_id, o.offer_reference
    FROM public.offer_letters o
    JOIN public.client_files f ON f.transaction_id=o.transaction_id
    WHERE o.offer_reference=client_number AND o.status='customer_accepted'
  ) matched ON matched.account_id=a.id
  WHERE a.account_number=client_number OR matched.offer_reference IS NOT NULL;
  RETURN folder;
END;
$$;
