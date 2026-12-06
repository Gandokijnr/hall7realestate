/*
# Marketing and Sales workflow tables

1. Purpose
Stage-specific workflow tables for the Marketing & Sales pipeline:
concession negotiation/approval, application forms, offer letters,
payment verification, sales agreement signing, legal investment
documents, and property inspections.

2. New Tables
- `concession_requests`: one per transaction; proposed amount, generated discount amount/percent, status lifecycle, HOD remarks, counteroffer, customer decision, Director approval fields.
- `concession_negotiations`: full negotiation history.
- `concession_approvals`: Director decision records.
- `application_forms`: customer application data with status and staff remarks.
- `offer_letters`: issued offers with version, status, terms snapshot.
- `payments`: payment records with verification state.
- `payment_receipts`: receipts referencing verified payments.
- `sales_agreements`: internal signing state for Administration and Finance.
- `document_signatures`: per-department signatures against an agreement version.
- `investment_documents`: legal workspace documents.
- `document_versions`: version history for official documents.
- `inspection_bookings`: independent inspection requests.

3. Security
- RLS enabled on all tables; grants to `authenticated` limited to needed verbs; `service_role` full access.
- Staff (non-customer roles) can read workflow rows; customers can read rows tied to transactions whose customer links to their profile.
- Signature inserts restricted to admin_officer/finance_officer/super_admin roles.

4. Notes
- Monetary values NUMERIC(16,2). Discount columns are generated.
*/

CREATE TABLE IF NOT EXISTS concession_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  transaction_id uuid NOT NULL UNIQUE REFERENCES property_transactions(id),
  standard_price_at_request numeric(16,2) NOT NULL,
  proposed_amount numeric(16,2) NOT NULL CHECK (proposed_amount >= 0),
  discount_amount numeric(16,2) NOT NULL GENERATED ALWAYS AS (standard_price_at_request - proposed_amount) STORED,
  discount_percent numeric(6,2) NOT NULL GENERATED ALWAYS AS (
    CASE WHEN standard_price_at_request > 0
      THEN ROUND(((standard_price_at_request - proposed_amount) / standard_price_at_request * 100)::numeric, 2)
      ELSE 0 END
  ) STORED,
  reason text NOT NULL,
  remarks text,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','submitted_to_hod','under_hod_review','returned_for_clarification','pending_director_approval','counteroffer_proposed','approved','rejected','awaiting_customer_acceptance','customer_accepted','customer_declined')),
  hod_remarks text,
  counteroffer_amount numeric(16,2),
  customer_decision text CHECK (customer_decision IN ('accepted','declined')),
  customer_decision_at timestamptz,
  approved_amount numeric(16,2),
  approved_by uuid REFERENCES profiles(id),
  approved_at timestamptz,
  created_by uuid REFERENCES profiles(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_concessions_status ON concession_requests(status);

CREATE TABLE IF NOT EXISTS concession_negotiations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  concession_id uuid NOT NULL REFERENCES concession_requests(id) ON DELETE CASCADE,
  actor_id uuid REFERENCES profiles(id),
  actor_role text,
  event_type text NOT NULL CHECK (event_type IN ('submitted','hod_comment','hod_returned','hod_forwarded','director_approved','director_rejected','director_counteroffer','director_returned','customer_accepted','customer_declined','resubmitted')),
  amount numeric(16,2),
  comment text,
  created_ts timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS concession_approvals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  concession_id uuid NOT NULL REFERENCES concession_requests(id) ON DELETE CASCADE,
  director_id uuid NOT NULL REFERENCES profiles(id),
  decision text NOT NULL CHECK (decision IN ('approved','rejected','counteroffer','returned')),
  amount numeric(16,2),
  comment text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS application_forms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  transaction_id uuid NOT NULL UNIQUE REFERENCES property_transactions(id),
  submitted_by uuid REFERENCES profiles(id),
  full_name text NOT NULL,
  email text,
  phone text NOT NULL,
  address text,
  id_type text,
  id_number text,
  next_of_kin_name text,
  next_of_kin_phone text,
  next_of_kin_relationship text,
  agreed_price numeric(16,2) NOT NULL,
  payment_arrangement text,
  declaration_accepted boolean NOT NULL DEFAULT false,
  signature_name text,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','submitted','correction_requested','resubmitted','reviewed')),
  staff_remarks text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS offer_letters (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  transaction_id uuid NOT NULL REFERENCES property_transactions(id),
  offer_reference text NOT NULL UNIQUE,
  version integer NOT NULL DEFAULT 1,
  customer_name text NOT NULL,
  customer_address text,
  project_name text NOT NULL,
  interested_unit text,
  agreed_price numeric(16,2) NOT NULL,
  payment_arrangement text,
  terms text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','issued','customer_accepted','customer_declined')),
  issued_by uuid REFERENCES profiles(id),
  issued_at timestamptz,
  customer_acknowledged_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_offers_tx ON offer_letters(transaction_id);

CREATE TABLE IF NOT EXISTS payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  transaction_id uuid NOT NULL REFERENCES property_transactions(id),
  submitted_by uuid REFERENCES profiles(id),
  payment_type text NOT NULL CHECK (payment_type IN ('full','installment')),
  amount numeric(16,2) NOT NULL CHECK (amount > 0),
  bank_transfer_reference text,
  evidence_path text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','verified','rejected')),
  verified_by uuid REFERENCES profiles(id),
  verified_at timestamptz,
  verification_remarks text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_payments_tx ON payments(transaction_id);

CREATE TABLE IF NOT EXISTS payment_receipts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_id uuid NOT NULL UNIQUE REFERENCES payments(id) ON DELETE CASCADE,
  receipt_number text NOT NULL UNIQUE,
  amount numeric(16,2) NOT NULL,
  issued_by uuid REFERENCES profiles(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sales_agreements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  transaction_id uuid NOT NULL UNIQUE REFERENCES property_transactions(id),
  version integer NOT NULL DEFAULT 1,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','submitted','admin_signed','finance_signed','internally_complete','returned')),
  admin_signed_by uuid REFERENCES profiles(id),
  admin_signed_at timestamptz,
  admin_comments text,
  finance_signed_by uuid REFERENCES profiles(id),
  finance_signed_at timestamptz,
  finance_comments text,
  prepared_by uuid REFERENCES profiles(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS document_signatures (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agreement_id uuid NOT NULL REFERENCES sales_agreements(id) ON DELETE CASCADE,
  agreement_version integer NOT NULL,
  department text NOT NULL CHECK (department IN ('administration','finance')),
  signed_by uuid NOT NULL REFERENCES profiles(id),
  signed_by_role text,
  comments text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS investment_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  transaction_id uuid NOT NULL REFERENCES property_transactions(id),
  title text NOT NULL,
  description text,
  status text NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress','ready','issued')),
  file_path text,
  issued_by uuid REFERENCES profiles(id),
  issued_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_invest_docs_tx ON investment_documents(transaction_id);

CREATE TABLE IF NOT EXISTS document_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entity text NOT NULL CHECK (entity IN ('offer_letter','sales_agreement','investment_document')),
  entity_id uuid NOT NULL,
  version integer NOT NULL,
  file_path text,
  note text,
  created_by uuid REFERENCES profiles(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS inspection_bookings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid REFERENCES customers(id),
  full_name text NOT NULL,
  phone text NOT NULL,
  project_id uuid REFERENCES property_projects(id),
  preferred_date date NOT NULL,
  preferred_time text NOT NULL,
  remarks text,
  status text NOT NULL DEFAULT 'requested' CHECK (status IN ('requested','confirmed','rescheduled','completed','cancelled')),
  assigned_advisor_id uuid REFERENCES profiles(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_inspections_date ON inspection_bookings(preferred_date);

ALTER TABLE concession_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE concession_negotiations ENABLE ROW LEVEL SECURITY;
ALTER TABLE concession_approvals ENABLE ROW LEVEL SECURITY;
ALTER TABLE application_forms ENABLE ROW LEVEL SECURITY;
ALTER TABLE offer_letters ENABLE ROW LEVEL SECURITY;
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE payment_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales_agreements ENABLE ROW LEVEL SECURITY;
ALTER TABLE document_signatures ENABLE ROW LEVEL SECURITY;
ALTER TABLE investment_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE document_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE inspection_bookings ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE ON concession_requests, concession_negotiations, concession_approvals, application_forms, offer_letters, payments, payment_receipts, sales_agreements, document_signatures, investment_documents, document_versions, inspection_bookings TO authenticated;
GRANT ALL ON concession_requests, concession_negotiations, concession_approvals, application_forms, offer_letters, payments, payment_receipts, sales_agreements, document_signatures, investment_documents, document_versions, inspection_bookings TO service_role;

CREATE POLICY "Staff read concessions"
ON concession_requests FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id
    WHERE ur.user_id = auth.uid() AND r.key <> 'customer'
  )
  OR EXISTS (
    SELECT 1 FROM property_transactions t JOIN customers c ON c.id = t.customer_id
    WHERE t.id = concession_requests.transaction_id AND c.profile_id = auth.uid()
  )
);

CREATE POLICY "Staff write concessions"
ON concession_requests FOR INSERT TO authenticated WITH CHECK (true);

CREATE POLICY "Staff or customer update concessions"
ON concession_requests FOR UPDATE TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id
    WHERE ur.user_id = auth.uid() AND r.key <> 'customer'
  )
  OR EXISTS (
    SELECT 1 FROM property_transactions t JOIN customers c ON c.id = t.customer_id
    WHERE t.id = concession_requests.transaction_id AND c.profile_id = auth.uid()
  )
);

CREATE POLICY "Read concession negotiations"
ON concession_negotiations FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id
    WHERE ur.user_id = auth.uid() AND r.key <> 'customer'
  )
  OR EXISTS (
    SELECT 1 FROM concession_requests cr
    JOIN property_transactions t ON t.id = cr.transaction_id
    JOIN customers c ON c.id = t.customer_id
    WHERE cr.id = concession_negotiations.concession_id AND c.profile_id = auth.uid()
  )
);

CREATE POLICY "Write concession negotiations"
ON concession_negotiations FOR INSERT TO authenticated WITH CHECK (true);

CREATE POLICY "Read concession approvals"
ON concession_approvals FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id
    WHERE ur.user_id = auth.uid() AND r.key <> 'customer'
  )
);

CREATE POLICY "Write concession approvals"
ON concession_approvals FOR INSERT TO authenticated WITH CHECK (true);

CREATE POLICY "Read application forms"
ON application_forms FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id
    WHERE ur.user_id = auth.uid() AND r.key <> 'customer'
  )
  OR EXISTS (
    SELECT 1 FROM property_transactions t JOIN customers c ON c.id = t.customer_id
    WHERE t.id = application_forms.transaction_id AND c.profile_id = auth.uid()
  )
);

CREATE POLICY "Write application forms"
ON application_forms FOR INSERT TO authenticated WITH CHECK (true);

CREATE POLICY "Update application forms"
ON application_forms FOR UPDATE TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id
    WHERE ur.user_id = auth.uid() AND r.key <> 'customer'
  )
  OR EXISTS (
    SELECT 1 FROM property_transactions t JOIN customers c ON c.id = t.customer_id
    WHERE t.id = application_forms.transaction_id AND c.profile_id = auth.uid()
  )
);

CREATE POLICY "Read offer letters"
ON offer_letters FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id
    WHERE ur.user_id = auth.uid() AND r.key <> 'customer'
  )
  OR EXISTS (
    SELECT 1 FROM property_transactions t JOIN customers c ON c.id = t.customer_id
    WHERE t.id = offer_letters.transaction_id AND c.profile_id = auth.uid()
  )
);

CREATE POLICY "Write offer letters"
ON offer_letters FOR INSERT TO authenticated WITH CHECK (true);

CREATE POLICY "Update offer letters"
ON offer_letters FOR UPDATE TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id
    WHERE ur.user_id = auth.uid() AND r.key <> 'customer'
  )
);

CREATE POLICY "Read payments"
ON payments FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id
    WHERE ur.user_id = auth.uid() AND r.key <> 'customer'
  )
  OR EXISTS (
    SELECT 1 FROM property_transactions t JOIN customers c ON c.id = t.customer_id
    WHERE t.id = payments.transaction_id AND c.profile_id = auth.uid()
  )
);

CREATE POLICY "Submit payments"
ON payments FOR INSERT TO authenticated WITH CHECK (true);

CREATE POLICY "Staff verify payments"
ON payments FOR UPDATE TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id
    WHERE ur.user_id = auth.uid() AND r.key <> 'customer'
  )
);

CREATE POLICY "Read receipts"
ON payment_receipts FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id
    WHERE ur.user_id = auth.uid() AND r.key <> 'customer'
  )
  OR EXISTS (
    SELECT 1 FROM payments p
    JOIN property_transactions t ON t.id = p.transaction_id
    JOIN customers c ON c.id = t.customer_id
    WHERE p.id = payment_receipts.payment_id AND c.profile_id = auth.uid()
  )
);

CREATE POLICY "Write receipts"
ON payment_receipts FOR INSERT TO authenticated WITH CHECK (true);

CREATE POLICY "Read agreements"
ON sales_agreements FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id
    WHERE ur.user_id = auth.uid() AND r.key <> 'customer'
  )
  OR EXISTS (
    SELECT 1 FROM property_transactions t JOIN customers c ON c.id = t.customer_id
    WHERE t.id = sales_agreements.transaction_id AND c.profile_id = auth.uid()
  )
);

CREATE POLICY "Write agreements"
ON sales_agreements FOR INSERT TO authenticated WITH CHECK (true);

CREATE POLICY "Update agreements"
ON sales_agreements FOR UPDATE TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id
    WHERE ur.user_id = auth.uid() AND r.key <> 'customer'
  )
);

CREATE POLICY "Read signatures"
ON document_signatures FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id
    WHERE ur.user_id = auth.uid() AND r.key <> 'customer'
  )
  OR EXISTS (
    SELECT 1 FROM sales_agreements sa
    JOIN property_transactions t ON t.id = sa.transaction_id
    JOIN customers c ON c.id = t.customer_id
    WHERE sa.id = document_signatures.agreement_id AND c.profile_id = auth.uid()
  )
);

CREATE POLICY "Sign documents"
ON document_signatures FOR INSERT TO authenticated
WITH CHECK (
  EXISTS (
    SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id
    WHERE ur.user_id = auth.uid() AND r.key IN ('admin_officer','finance_officer','super_admin')
  )
);

CREATE POLICY "Read investment documents"
ON investment_documents FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id
    WHERE ur.user_id = auth.uid() AND r.key <> 'customer'
  )
  OR EXISTS (
    SELECT 1 FROM property_transactions t JOIN customers c ON c.id = t.customer_id
    WHERE t.id = investment_documents.transaction_id AND c.profile_id = auth.uid()
  )
);

CREATE POLICY "Write investment documents"
ON investment_documents FOR INSERT TO authenticated WITH CHECK (true);

CREATE POLICY "Update investment documents"
ON investment_documents FOR UPDATE TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id
    WHERE ur.user_id = auth.uid() AND r.key <> 'customer'
  )
);

CREATE POLICY "Read document versions"
ON document_versions FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id
    WHERE ur.user_id = auth.uid() AND r.key <> 'customer'
  )
);

CREATE POLICY "Write document versions"
ON document_versions FOR INSERT TO authenticated WITH CHECK (true);

CREATE POLICY "Read inspections"
ON inspection_bookings FOR SELECT TO authenticated
USING (
  assigned_advisor_id = auth.uid()
  OR customer_id IN (SELECT id FROM customers WHERE profile_id = auth.uid())
  OR EXISTS (
    SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id
    WHERE ur.user_id = auth.uid() AND r.key <> 'customer'
  )
  OR (customer_id IS NULL)
);

CREATE POLICY "Submit inspections"
ON inspection_bookings FOR INSERT TO authenticated WITH CHECK (true);

CREATE POLICY "Update inspections"
ON inspection_bookings FOR UPDATE TO authenticated
USING (
  assigned_advisor_id = auth.uid()
  OR EXISTS (
    SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id
    WHERE ur.user_id = auth.uid() AND r.key <> 'customer'
  )
  OR customer_id IN (SELECT id FROM customers WHERE profile_id = auth.uid())
);
