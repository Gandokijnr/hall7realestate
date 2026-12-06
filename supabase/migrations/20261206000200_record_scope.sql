CREATE TABLE public.department_members (
  department_id uuid NOT NULL REFERENCES public.departments(id),
  profile_id uuid NOT NULL REFERENCES public.profiles(id),
  supervisor_id uuid REFERENCES public.profiles(id),
  PRIMARY KEY (department_id, profile_id),
  CHECK (profile_id IS DISTINCT FROM supervisor_id)
);
ALTER TABLE public.department_members ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION public.erp_role() RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT p.system_role FROM public.profiles p
  JOIN auth.users u ON u.id = p.id
  WHERE p.id = auth.uid() AND p.status = 'active' AND u.email_confirmed_at IS NOT NULL;
$$;

CREATE FUNCTION public.erp_can_read_sale(advisor uuid, customer uuid, stage text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT CASE public.erp_role()
    WHEN 'ia' THEN advisor = auth.uid()
    WHEN 'hod' THEN EXISTS (
      SELECT FROM public.department_members m JOIN public.departments d ON d.id = m.department_id
      WHERE m.profile_id = advisor AND m.supervisor_id = auth.uid() AND d.code = 'MS'
    )
    WHEN 'customer' THEN EXISTS (SELECT FROM public.customers c WHERE c.id = customer AND c.profile_id = auth.uid())
    WHEN 'legal_officer' THEN stage IN ('documentation','completed')
    ELSE public.erp_role() IN ('super_admin','director','coo','admin_officer','finance_officer')
  END;
$$;

REVOKE ALL ON FUNCTION public.erp_role(), public.erp_can_read_sale(uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.erp_role(), public.erp_can_read_sale(uuid, uuid, text) TO authenticated;

DROP POLICY "Scoped transaction read access" ON public.property_transactions;
CREATE POLICY "Scoped sale read" ON public.property_transactions FOR SELECT TO authenticated
USING (public.erp_can_read_sale(advisor_id, customer_id, stage));
DROP POLICY "Scoped prospect read access" ON public.prospects;
CREATE POLICY "Staff read scoped prospects" ON public.prospects FOR SELECT TO authenticated
USING (public.erp_role() <> 'customer' AND public.erp_can_read_sale(advisor_id, customer_id, 'prospect'));
DROP POLICY "Scoped stage history read" ON public.transaction_stage_history;
CREATE POLICY "Staff read scoped stage history" ON public.transaction_stage_history FOR SELECT TO authenticated
USING (public.erp_role() <> 'customer' AND EXISTS (
  SELECT 1 FROM public.property_transactions t WHERE t.id = transaction_id
));

DROP POLICY "Staff read customers, customers own record" ON public.customers;
CREATE POLICY "Scoped customer identity" ON public.customers FOR SELECT TO authenticated
USING (
  (public.erp_role() = 'customer' AND profile_id = auth.uid())
  OR (public.erp_role() <> 'customer' AND EXISTS (
    SELECT 1 FROM public.property_transactions t WHERE t.customer_id = customers.id
  ))
);

REVOKE INSERT, UPDATE, DELETE ON public.customers, public.prospects, public.customer_enquiries,
  public.inspection_bookings FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.next_reference_number(text) FROM authenticated;
CREATE UNIQUE INDEX erp_signature_per_version ON public.document_signatures (agreement_id, agreement_version, department);
CREATE UNIQUE INDEX erp_final_concession_decision ON public.concession_approvals (concession_id)
WHERE decision IN ('approved','rejected');

-- Workflow tables contain internal comments. Expose selected fields through checked APIs.
REVOKE SELECT ON public.concession_requests, public.concession_negotiations, public.concession_approvals,
  public.application_forms, public.offer_letters, public.payments, public.payment_receipts,
  public.sales_agreements, public.document_signatures, public.investment_documents, public.document_versions
FROM anon, authenticated;

CREATE INDEX erp_transactions_stage_created ON public.property_transactions(stage, created_at DESC);
CREATE INDEX erp_departments_supervisor ON public.department_members(supervisor_id, profile_id);
