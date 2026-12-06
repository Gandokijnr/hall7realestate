/*
# Reference number generator function

1. Purpose
Adds a Postgres function `next_reference_number(prefix_arg text)` that returns
sequential reference numbers like `PRS-2026-0001` for prospects,
transactions, offers and receipts. Uses a counter table so numbering is
concurrency-safe.

2. New Tables
- `reference_counters`: one row per prefix with a monotonically increasing number.

3. Security
- Function is SECURITY DEFINER, locked to a safe search_path.
- EXECUTE revoked from public/anon, granted to authenticated and service_role.
- RLS enabled on the counter table; no client policies (accessed only via the security-definer function and service role).
*/

CREATE TABLE IF NOT EXISTS reference_counters (
  prefix text PRIMARY KEY,
  last_number integer NOT NULL DEFAULT 0
);

ALTER TABLE reference_counters ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION next_reference_number(prefix_arg text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  new_number integer;
  year text := to_char(now(), 'YYYY');
  full_prefix text := prefix_arg || '-' || year;
BEGIN
  INSERT INTO reference_counters(prefix, last_number)
  VALUES (full_prefix, 1)
  ON CONFLICT (prefix) DO UPDATE
  SET last_number = reference_counters.last_number + 1
  RETURNING last_number INTO new_number;

  RETURN full_prefix || '-' || lpad(new_number::text, 4, '0');
END;
$$;

REVOKE EXECUTE ON FUNCTION next_reference_number(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION next_reference_number(text) TO authenticated, service_role;
