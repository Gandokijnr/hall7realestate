CREATE FUNCTION public.erp_operational_metrics() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  WITH visible AS MATERIALIZED (
    SELECT t.* FROM public.property_transactions t
    WHERE public.erp_role() IN ('ia','hod','director','coo','admin_officer','finance_officer','legal_officer','super_admin')
      AND public.erp_can_read_sale(t.advisor_id,t.customer_id,t.stage)
  ),
  paid AS (
    SELECT p.transaction_id, coalesce(sum(p.amount) FILTER(WHERE p.status='verified'),0) AS verified,
      count(*) FILTER(WHERE p.status='pending') AS pending
    FROM public.payments p JOIN visible t ON t.id=p.transaction_id GROUP BY p.transaction_id
  ),
  concessions AS (
    SELECT c.* FROM public.concession_requests c JOIN visible t ON t.id=c.transaction_id
  )
  SELECT jsonb_build_object(
    'new_prospects',count(*) FILTER (WHERE t.stage='prospect'),
    'active_sales',count(*) FILTER (WHERE t.stage NOT IN ('prospect','completed')),
    'pending_applications',count(*) FILTER (WHERE t.stage='application'),
    'issued_offers',count(*) FILTER (WHERE t.offer_status IN ('issued','customer_accepted','customer_declined')),
    'pending_agreements',count(*) FILTER (WHERE t.stage='sales_agreement'),
    'pending_documentation',count(*) FILTER (WHERE t.stage='documentation'),
    'completed_sales',count(*) FILTER (WHERE t.stage='completed'),
    'pending_concessions',(SELECT count(*) FROM concessions WHERE status IN ('submitted_to_hod','under_hod_review','pending_director_approval','counteroffer_proposed')),
    'director_queue',(SELECT count(*) FROM concessions WHERE status IN ('pending_director_approval','counteroffer_proposed')),
    'approved_concessions',(SELECT count(*) FROM concessions WHERE approved_amount IS NOT NULL),
    'rejected_concessions',(SELECT count(*) FROM concessions WHERE status='rejected'),
    'proposed_concession_value',(SELECT coalesce(sum(discount_amount),0) FROM concessions),
    'approved_concession_value',(SELECT coalesce(sum(standard_price_at_request-approved_amount),0) FROM concessions),
    'pending_payments',coalesce(sum(p.pending),0),
    'partial_payments',count(*) FILTER(WHERE t.payment_status='partial'),
    'confirmed_payments',count(*) FILTER(WHERE t.payment_status IN ('partial','full')),
    'expected_revenue',coalesce(sum(t.final_price),0),
    'verified_revenue',coalesce(sum(p.verified),0),
    'outstanding',coalesce(sum(greatest(t.final_price-coalesce(p.verified,0),0)),0),
    'advisors',CASE WHEN public.erp_role()='hod' THEN (SELECT count(*) FROM public.department_members m
      JOIN public.departments d ON d.id=m.department_id JOIN public.profiles staff ON staff.id=m.profile_id
      WHERE m.supervisor_id=auth.uid() AND d.code='MS' AND staff.system_role='ia' AND staff.status='active') END,
    'unassigned_enquiries',CASE WHEN public.erp_role() IN ('hod','admin_officer')
      THEN (SELECT count(*) FROM public.customer_enquiries WHERE status='unassigned') END,
    'upcoming_inspections',CASE WHEN public.erp_role() IN ('ia','hod','admin_officer') THEN (
      SELECT count(*) FROM public.inspection_bookings i
      WHERE i.preferred_date >= (now() AT TIME ZONE 'Africa/Lagos')::date AND i.status NOT IN ('cancelled','completed')
        AND (public.erp_role()='admin_officer' OR (public.erp_role()='ia' AND i.assigned_advisor_id=auth.uid())
          OR (public.erp_role()='hod' AND (i.assigned_advisor_id IS NULL OR public.erp_supervises(i.assigned_advisor_id))))
    ) END
  ) FROM visible t LEFT JOIN paid p ON p.transaction_id=t.id;
$$;
REVOKE ALL ON FUNCTION public.erp_operational_metrics() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.erp_operational_metrics() TO authenticated;

CREATE POLICY "Private ERP documents require signed links" ON storage.objects
AS RESTRICTIVE FOR ALL TO anon,authenticated
USING (bucket_id NOT IN ('application-documents','payment-evidence','investment-documents'))
WITH CHECK (bucket_id NOT IN ('application-documents','payment-evidence','investment-documents'));
