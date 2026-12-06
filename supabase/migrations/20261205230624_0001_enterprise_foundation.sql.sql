/*
# Enterprise foundation: departments, roles, permissions, profiles

1. Purpose
This migration creates the enterprise foundation for the Real Estate ERP:
departments, the role/permission model, user profiles linked to Supabase
Auth users, and role assignment tables.

2. New Tables
- `departments`: company departments (Marketing & Sales, Finance, etc.)
- `roles`: system roles (super_admin, ia, hod, coo, director, admin_officer, finance_officer, legal_officer, customer)
- `permissions`: granular permission keys (view, create, update, review, forward, approve, reject, sign, verify_payment, manage_users, view_reports)
- `role_permissions`: which role holds which permission
- `profiles`: one row per authenticated user; holds names, phone, status and is the app-level user record. `id` matches `auth.users.id`. `system_role` is the authoritative role for the user, set only by Super Admin (server-side); users cannot change it.
- `user_roles`: many-to-many between profiles and roles (a user may hold extra roles, e.g. admin_officer + director)

3. Security
- RLS enabled on every table.
- `profiles`: a user can read/update only their own row; Super Admin can read all and update `system_role`/`status` for user management.
- `roles`, `permissions`, `role_permissions`: readable by any authenticated user (needed for navigation), writable by nobody through the API (only seeded data / service role).
- `user_roles`: Super Admin can manage; the owning user and users with view access can read.
- `departments`: readable by authenticated users.
- Grants: SELECT/INSERT/UPDATE limited to `authenticated` as appropriate; `service_role` has full access for server operations.

4. Notes
- Roles/permissions are seeded here with stable UUIDs derived from fixed constants so re-runs stay idempotent.
- Privileged role changes happen only via Super Admin dashboard through server endpoints that use the service role and verify the caller is Super Admin.
*/

CREATE TABLE IF NOT EXISTS departments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  code text NOT NULL UNIQUE,
  description text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS roles (
  id uuid PRIMARY KEY,
  key text NOT NULL UNIQUE,
  name text NOT NULL,
  department_id uuid REFERENCES departments(id),
  rank integer NOT NULL DEFAULT 0,
  is_default boolean NOT NULL DEFAULT false
);

CREATE TABLE IF NOT EXISTS permissions (
  id uuid PRIMARY KEY,
  key text NOT NULL UNIQUE,
  description text NOT NULL
);

CREATE TABLE IF NOT EXISTS role_permissions (
  role_id uuid NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  permission_id uuid NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
  PRIMARY KEY (role_id, permission_id)
);

CREATE TABLE IF NOT EXISTS profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL UNIQUE,
  first_name text NOT NULL,
  last_name text NOT NULL,
  phone text,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended')),
  system_role text NOT NULL DEFAULT 'customer',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS user_roles (
  user_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  role_id uuid NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  assigned_by uuid REFERENCES profiles(id),
  assigned_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, role_id)
);

CREATE INDEX IF NOT EXISTS idx_profiles_system_role ON profiles(system_role);
CREATE INDEX IF NOT EXISTS idx_user_roles_role ON user_roles(role_id);

ALTER TABLE departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE role_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_roles ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON departments, roles, permissions, role_permissions TO authenticated;
GRANT SELECT, UPDATE (first_name, last_name, phone) ON profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON user_roles TO authenticated;
GRANT ALL ON departments, roles, permissions, role_permissions, profiles, user_roles TO service_role;

-- Reference data readable by any authenticated user
CREATE POLICY "Authenticated can read departments"
ON departments FOR SELECT TO authenticated USING (true);

CREATE POLICY "Authenticated can read roles"
ON roles FOR SELECT TO authenticated USING (true);

CREATE POLICY "Authenticated can read permissions"
ON permissions FOR SELECT TO authenticated USING (true);

CREATE POLICY "Authenticated can read role_permissions"
ON role_permissions FOR SELECT TO authenticated USING (true);

-- Profiles: own row read/update
CREATE POLICY "Users can read own profile"
ON profiles FOR SELECT TO authenticated
USING (
  auth.uid() = id
  OR EXISTS (
    SELECT 1 FROM user_roles ur
    JOIN roles r ON r.id = ur.role_id
    WHERE ur.user_id = auth.uid() AND r.key = 'super_admin'
  )
);

CREATE POLICY "Users can update own basic profile"
ON profiles FOR UPDATE TO authenticated
USING (auth.uid() = id)
WITH CHECK (auth.uid() = id);

-- user_roles: Super Admin manages, everyone authenticated can read for supervision lookups
CREATE POLICY "Authenticated can read user_roles"
ON user_roles FOR SELECT TO authenticated USING (true);

CREATE POLICY "Super admin manages user_roles"
ON user_roles FOR INSERT TO authenticated
WITH CHECK (
  EXISTS (
    SELECT 1 FROM user_roles ur
    JOIN roles r ON r.id = ur.role_id
    WHERE ur.user_id = auth.uid() AND r.key = 'super_admin'
  )
);

CREATE POLICY "Super admin removes user_roles"
ON user_roles FOR DELETE TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM user_roles ur
    JOIN roles r ON r.id = ur.role_id
    WHERE ur.user_id = auth.uid() AND r.key = 'super_admin'
  )
);

-- Seed departments
INSERT INTO departments (name, code) VALUES
  ('Marketing and Sales', 'MS'),
  ('Administration', 'ADMIN'),
  ('Finance and Accounts', 'FIN'),
  ('Legal', 'LEGAL'),
  ('Human Resources', 'HR'),
  ('Management', 'MGMT')
ON CONFLICT (code) DO NOTHING;

-- Seed roles with deterministic UUIDs
INSERT INTO roles (id, key, name, department_id, rank, is_default) VALUES
  ('00000000-0000-0000-0000-000000000001', 'super_admin', 'Super Admin', (SELECT id FROM departments WHERE code='MGMT'), 100, false),
  ('00000000-0000-0000-0000-000000000002', 'director', 'Director', (SELECT id FROM departments WHERE code='MGMT'), 90, false),
  ('00000000-0000-0000-0000-000000000003', 'coo', 'Chief Operating Officer', (SELECT id FROM departments WHERE code='MGMT'), 80, false),
  ('00000000-0000-0000-0000-000000000004', 'hod', 'Head of Marketing and Sales', (SELECT id FROM departments WHERE code='MS'), 70, false),
  ('00000000-0000-0000-0000-000000000005', 'ia', 'Investment Advisor', (SELECT id FROM departments WHERE code='MS'), 50, false),
  ('00000000-0000-0000-0000-000000000006', 'admin_officer', 'Administrative Officer', (SELECT id FROM departments WHERE code='ADMIN'), 40, false),
  ('00000000-0000-0000-0000-000000000007', 'finance_officer', 'Finance Officer', (SELECT id FROM departments WHERE code='FIN'), 40, false),
  ('00000000-0000-0000-0000-000000000008', 'legal_officer', 'Legal Officer', (SELECT id FROM departments WHERE code='LEGAL'), 40, false),
  ('00000000-0000-0000-0000-000000000009', 'customer', 'Customer', NULL, 10, true)
ON CONFLICT (key) DO NOTHING;

-- Seed permissions with deterministic UUIDs
INSERT INTO permissions (id, key, description) VALUES
  ('10000000-0000-0000-0000-000000000001', 'view_records', 'View records in own scope'),
  ('10000000-0000-0000-0000-000000000002', 'create_records', 'Create records'),
  ('10000000-0000-0000-0000-000000000003', 'update_records', 'Update records'),
  ('10000000-0000-0000-0000-000000000004', 'review_requests', 'Review requests'),
  ('10000000-0000-0000-0000-000000000005', 'forward_requests', 'Forward requests'),
  ('10000000-0000-0000-0000-000000000006', 'approve_concessions', 'Approve negotiated property prices (Director only)'),
  ('10000000-0000-0000-0000-000000000007', 'reject_requests', 'Reject requests'),
  ('10000000-0000-0000-0000-000000000008', 'sign_documents', 'Sign documents'),
  ('10000000-0000-0000-0000-000000000009', 'verify_payments', 'Verify payments'),
  ('10000000-0000-0000-0000-000000000010', 'manage_users', 'Manage users and roles'),
  ('10000000-0000-0000-0000-000000000011', 'view_reports', 'Access departmental reports'),
  ('10000000-0000-0000-0000-000000000012', 'issue_documents', 'Prepare and issue official documents'),
  ('10000000-0000-0000-0000-000000000013', 'manage_projects', 'Manage property projects')
ON CONFLICT (key) DO NOTHING;

-- Role → permission mapping
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r, permissions p
WHERE r.key = 'super_admin'
ON CONFLICT DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p ON p.key IN ('view_records','create_records','update_records','review_requests','forward_requests','view_reports')
WHERE r.key = 'hod'
ON CONFLICT DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p ON p.key IN ('view_records','create_records','update_records')
WHERE r.key = 'ia'
ON CONFLICT DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p ON p.key IN ('view_records','approve_concessions','reject_requests','view_reports')
WHERE r.key = 'director'
ON CONFLICT DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p ON p.key IN ('view_records','view_reports')
WHERE r.key IN ('coo','admin_officer')
ON CONFLICT DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p ON p.key IN ('view_records','verify_payments','sign_documents','view_reports')
WHERE r.key = 'finance_officer'
ON CONFLICT DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p ON p.key IN ('view_records','issue_documents','view_reports')
WHERE r.key = 'legal_officer'
ON CONFLICT DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p ON p.key IN ('view_records')
WHERE r.key = 'customer'
ON CONFLICT DO NOTHING;
