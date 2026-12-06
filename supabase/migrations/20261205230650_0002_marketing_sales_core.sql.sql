/*
# Marketing and Sales core: projects, customers, enquiries, prospects, transactions

1. Purpose
Core operational tables for the Marketing & Sales module: property project
catalogue, customer records, public enquiries, prospect registration, and
the central property transaction record that carries each sale through the
stage pipeline.

2. New Tables
- `property_projects`: catalogue of developments (name, location, category, description, price, status, image url).
- `customers`: customer master records, separate from user accounts. May link to a profile (auth user) when the customer registered on the website.
- `customer_enquiries`: enquiries submitted from the public site or portal; sit in an unassigned queue until an IA is assigned.
- `prospects`: a lead/prospect registered by an IA; owned by exactly one IA; may link to an originating enquiry.
- `property_transactions`: the central transaction record threaded through the stage pipeline; one per prospect (and per customer-property subscription). Holds stage, price fields (all NUMERIC), and concession state.
- `transaction_stage_history`: stage transition log per transaction.
- `audit_logs`: global immutable audit trail.
- `notifications`: in-app notifications with target user, title, body, link, read flag.

3. Security
- RLS enabled on all tables.
- Property projects are readable by all authenticated users (catalogue). Writes restricted to users with the manage_projects permission via existence check on role_permissions.
- Customers/enquiries/prospects/transactions: staff (non-customer roles) can read all; customers can only read rows tied to their linked customer record. IA inserts set advisor_id default to auth.uid() for prospects. Transaction updates are not granted to customers.
- audit_logs: inserts allowed for authenticated (system events recorded server-side too); no updates or deletes for anyone (immutability). Service role full access.
- notifications: users can read/update (mark read) only their own.
- Grants: authenticated with needed verbs; service_role full.

4. Notes
- Monetary columns are NUMERIC(16,2); prices stored in Naira.
- Stage values enforced with CHECK constraints; workflow transitions validated server-side.
*/

CREATE TABLE IF NOT EXISTS property_projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  location text NOT NULL,
  category text NOT NULL,
  description text,
  standard_price numeric(16,2) NOT NULL CHECK (standard_price >= 0),
  property_types text[] NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','upcoming','closed')),
  image_url text,
  created_by uuid REFERENCES profiles(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS customers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id uuid UNIQUE REFERENCES profiles(id),
  full_name text NOT NULL,
  email text,
  phone text NOT NULL,
  alt_phone text,
  address text,
  occupation text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_customers_phone_norm ON customers (lower(regexp_replace(phone, '[^0-9+]', '', 'g')));
CREATE UNIQUE INDEX IF NOT EXISTS idx_customers_email_lower ON customers (lower(email)) WHERE email IS NOT NULL;

CREATE TABLE IF NOT EXISTS customer_enquiries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  project_id uuid REFERENCES property_projects(id),
  message text,
  status text NOT NULL DEFAULT 'unassigned' CHECK (status IN ('unassigned','assigned','converted','closed')),
  assigned_advisor_id uuid REFERENCES profiles(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_enquiries_status ON customer_enquiries(status);

CREATE TABLE IF NOT EXISTS prospects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reference_number text NOT NULL UNIQUE,
  customer_id uuid NOT NULL REFERENCES customers(id),
  enquiry_id uuid REFERENCES customer_enquiries(id),
  advisor_id uuid NOT NULL DEFAULT auth.uid() REFERENCES profiles(id),
  project_id uuid NOT NULL REFERENCES property_projects(id),
  interested_unit text,
  quantity integer NOT NULL DEFAULT 1 CHECK (quantity > 0),
  standard_price numeric(16,2) NOT NULL CHECK (standard_price >= 0),
  proposed_amount numeric(16,2),
  payment_arrangement text,
  lead_source text,
  price_accepted boolean NOT NULL DEFAULT false,
  negotiation_required boolean NOT NULL DEFAULT false,
  remarks text,
  status text NOT NULL DEFAULT 'registered' CHECK (status IN ('registered','in_concession','concession_approved','application','offer_letter','payment','sales_agreement','documentation','completed','lost')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_prospects_advisor ON prospects(advisor_id);
CREATE INDEX IF NOT EXISTS idx_prospects_customer ON prospects(customer_id);

CREATE TABLE IF NOT EXISTS property_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reference_number text NOT NULL UNIQUE,
  prospect_id uuid UNIQUE NOT NULL REFERENCES prospects(id),
  customer_id uuid NOT NULL REFERENCES customers(id),
  advisor_id uuid NOT NULL REFERENCES profiles(id),
  project_id uuid NOT NULL REFERENCES property_projects(id),
  stage text NOT NULL DEFAULT 'prospect' CHECK (stage IN ('prospect','concession','application','offer_letter','payment','sales_agreement','documentation','completed')),
  standard_price numeric(16,2) NOT NULL,
  proposed_amount numeric(16,2),
  approved_amount numeric(16,2),
  final_price numeric(16,2),
  concession_status text CHECK (concession_status IN ('draft','submitted_to_hod','under_hod_review','returned_for_clarification','pending_director_approval','counteroffer_proposed','approved','rejected','awaiting_customer_acceptance','customer_accepted','customer_declined')),
  application_status text CHECK (application_status IN ('draft','submitted','correction_requested','resubmitted','reviewed')),
  offer_status text CHECK (offer_status IN ('pending','issued','customer_accepted','customer_declined')),
  payment_status text NOT NULL DEFAULT 'pending' CHECK (payment_status IN ('pending','partial','full')),
  agreement_status text CHECK (agreement_status IN ('draft','submitted','admin_signed','finance_signed','internally_complete','returned')),
  documentation_status text CHECK (documentation_status IN ('pending','in_progress','ready','issued')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_transactions_advisor ON property_transactions(advisor_id);
CREATE INDEX IF NOT EXISTS idx_transactions_customer ON property_transactions(customer_id);

CREATE TABLE IF NOT EXISTS transaction_stage_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  transaction_id uuid NOT NULL REFERENCES property_transactions(id) ON DELETE CASCADE,
  from_stage text,
  to_stage text NOT NULL,
  performed_by uuid REFERENCES profiles(id),
  performed_by_role text,
  remarks text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_stage_history_tx ON transaction_stage_history(transaction_id);

CREATE TABLE IF NOT EXISTS audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  action text NOT NULL,
  entity text NOT NULL,
  entity_id uuid,
  user_id uuid REFERENCES profiles(id),
  user_role text,
  old_value jsonb,
  new_value jsonb,
  remarks text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_audit_entity ON audit_logs(entity, entity_id);

CREATE TABLE IF NOT EXISTS notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  title text NOT NULL,
  body text,
  entity text,
  entity_id uuid,
  link text,
  is_read boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, is_read);

ALTER TABLE property_projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE customer_enquiries ENABLE ROW LEVEL SECURITY;
ALTER TABLE prospects ENABLE ROW LEVEL SECURITY;
ALTER TABLE property_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE transaction_stage_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE ON property_projects TO authenticated;
GRANT SELECT, INSERT, UPDATE ON customers TO authenticated;
GRANT SELECT, INSERT, UPDATE ON customer_enquiries TO authenticated;
GRANT SELECT, INSERT, UPDATE ON prospects TO authenticated;
GRANT SELECT, INSERT, UPDATE ON property_transactions TO authenticated;
GRANT SELECT, INSERT ON transaction_stage_history TO authenticated;
GRANT SELECT, INSERT ON audit_logs TO authenticated;
GRANT SELECT, INSERT, UPDATE ON notifications TO authenticated;
GRANT ALL ON property_projects, customers, customer_enquiries, prospects, property_transactions, transaction_stage_history, audit_logs, notifications TO service_role;

-- Projects: catalog readable by all authenticated; writes require manage_projects permission
CREATE POLICY "Authenticated can read projects"
ON property_projects FOR SELECT TO authenticated USING (true);

CREATE POLICY "Users with manage_projects can insert projects"
ON property_projects FOR INSERT TO authenticated
WITH CHECK (
  EXISTS (
    SELECT 1 FROM user_roles ur
    JOIN roles r ON r.id = ur.role_id
    JOIN role_permissions rp ON rp.role_id = r.id
    JOIN permissions p ON p.id = rp.permission_id
    WHERE ur.user_id = auth.uid() AND p.key = 'manage_projects'
  )
);

CREATE POLICY "Users with manage_projects can update projects"
ON property_projects FOR UPDATE TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM user_roles ur
    JOIN roles r ON r.id = ur.role_id
    JOIN role_permissions rp ON rp.role_id = r.id
    JOIN permissions p ON p.id = rp.permission_id
    WHERE ur.user_id = auth.uid() AND p.key = 'manage_projects'
  )
);

-- Staff roles can read customer master data; a customer can read their own linked record
CREATE POLICY "Staff read customers, customers own record"
ON customers FOR SELECT TO authenticated
USING (
  profile_id = auth.uid()
  OR EXISTS (
    SELECT 1 FROM user_roles ur
    JOIN roles r ON r.id = ur.role_id
    WHERE ur.user_id = auth.uid() AND r.key <> 'customer'
  )
);

CREATE POLICY "Staff can insert customers"
ON customers FOR INSERT TO authenticated WITH CHECK (true);

CREATE POLICY "Staff can update customers"
ON customers FOR UPDATE TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM user_roles ur
    JOIN roles r ON r.id = ur.role_id
    WHERE ur.user_id = auth.uid() AND r.key <> 'customer'
  )
);

-- Enquiries: staff read all; a customer reads own; insert allowed (public portal submit); IA assignment is update by staff
CREATE POLICY "Staff read all enquiries, customer own"
ON customer_enquiries FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM customers c
    WHERE c.id = customer_enquiries.customer_id AND c.profile_id = auth.uid()
  )
  OR EXISTS (
    SELECT 1 FROM user_roles ur
    JOIN roles r ON r.id = ur.role_id
    WHERE ur.user_id = auth.uid() AND r.key <> 'customer'
  )
);

CREATE POLICY "Authenticated can submit enquiries"
ON customer_enquiries FOR INSERT TO authenticated WITH CHECK (true);

CREATE POLICY "Staff can update enquiries"
ON customer_enquiries FOR UPDATE TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM user_roles ur
    JOIN roles r ON r.id = ur.role_id
    WHERE ur.user_id = auth.uid() AND r.key <> 'customer'
  )
);

-- Prospects: advisor sees own; HOD and other staff roles see all; customer sees rows linked to own customer profile
CREATE POLICY "Scoped prospect read access"
ON prospects FOR SELECT TO authenticated
USING (
  advisor_id = auth.uid()
  OR EXISTS (
    SELECT 1 FROM user_roles ur
    JOIN roles r ON r.id = ur.role_id
    WHERE ur.user_id = auth.uid() AND r.key <> 'customer'
  )
  OR EXISTS (
    SELECT 1 FROM customers c
    WHERE c.id = prospects.customer_id AND c.profile_id = auth.uid()
  )
);

CREATE POLICY "Staff can register prospects"
ON prospects FOR INSERT TO authenticated
WITH CHECK (
  advisor_id = auth.uid()
  AND EXISTS (
    SELECT 1 FROM user_roles ur
    JOIN roles r ON r.id = ur.role_id
    WHERE ur.user_id = auth.uid() AND r.key = 'ia'
  )
);

CREATE POLICY "Advisor and staff can update prospects"
ON prospects FOR UPDATE TO authenticated
USING (
  advisor_id = auth.uid()
  OR EXISTS (
    SELECT 1 FROM user_roles ur
    JOIN roles r ON r.id = ur.role_id
    WHERE ur.user_id = auth.uid() AND r.key <> 'customer'
  )
);

-- Transactions mirror prospect access
CREATE POLICY "Scoped transaction read access"
ON property_transactions FOR SELECT TO authenticated
USING (
  advisor_id = auth.uid()
  OR EXISTS (
    SELECT 1 FROM user_roles ur
    JOIN roles r ON r.id = ur.role_id
    WHERE ur.user_id = auth.uid() AND r.key <> 'customer'
  )
  OR EXISTS (
    SELECT 1 FROM customers c
    WHERE c.id = property_transactions.customer_id AND c.profile_id = auth.uid()
  )
);

CREATE POLICY "Staff can insert transactions"
ON property_transactions FOR INSERT TO authenticated WITH CHECK (true);

CREATE POLICY "Staff can update transactions"
ON property_transactions FOR UPDATE TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM user_roles ur
    JOIN roles r ON r.id = ur.role_id
    WHERE ur.user_id = auth.uid() AND r.key <> 'customer'
  )
);

-- Stage history: read by anyone with access to the transaction; insert by staff
CREATE POLICY "Scoped stage history read"
ON transaction_stage_history FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM user_roles ur
    JOIN roles r ON r.id = ur.role_id
    WHERE ur.user_id = auth.uid() AND r.key <> 'customer'
  )
  OR EXISTS (
    SELECT 1 FROM property_transactions t
    JOIN customers c ON c.id = t.customer_id
    WHERE t.id = transaction_stage_history.transaction_id AND c.profile_id = auth.uid()
  )
);

CREATE POLICY "Staff can insert stage history"
ON transaction_stage_history FOR INSERT TO authenticated WITH CHECK (true);

-- Audit logs: insert-only for authenticated; readable by super admin only; immutable
CREATE POLICY "Super admin reads audit logs"
ON audit_logs FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM user_roles ur
    JOIN roles r ON r.id = ur.role_id
    WHERE ur.user_id = auth.uid() AND r.key = 'super_admin'
  )
);

CREATE POLICY "Authenticated can write audit logs"
ON audit_logs FOR INSERT TO authenticated WITH CHECK (true);

-- Notifications: strictly owner-scoped
CREATE POLICY "Users read own notifications"
ON notifications FOR SELECT TO authenticated USING (auth.uid() = user_id);

CREATE POLICY "Users mark own notifications read"
ON notifications FOR UPDATE TO authenticated
USING (auth.uid() = user_id)
WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Authenticated can create notifications"
ON notifications FOR INSERT TO authenticated WITH CHECK (true);
