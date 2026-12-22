-- V15: admin module, ADMIN customer search (documentations/06 MVP-ADR-29; doc 08 §4L, F9, B-Q5,
-- B-Q8). V1–V14 are unchanged.
--
-- The search limit (10 per minute per ADMIN, from configuration) is a sliding window stored in
-- PostgreSQL, built exactly like the wallet lookup's (V3, V10; MVP-ADR-20 Y1): one row per counted
-- search, keyed by the authenticated admin's user id, read under a per-admin advisory lock, and
-- purged once older than the window. The search terms (email, wallet number) are never stored.

-- Schema: owned by the migration owner (wallet_owner), as every module schema (V1) ---------------
CREATE SCHEMA admin;

-- The runtime role gets USAGE and DML only, as in V1: it owns nothing, so it cannot ALTER a table
-- or DISABLE TRIGGER (MVP-ADR-02 amendment, doc 07 D19). The default privileges are V1's, so a
-- later table in this schema is granted like a table in any other module schema, and a later
-- append-only table revokes again in the migration that creates it.
GRANT USAGE ON SCHEMA admin TO ${app_role};

ALTER DEFAULT PRIVILEGES IN SCHEMA admin
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO ${app_role};

ALTER DEFAULT PRIVILEGES IN SCHEMA admin
  GRANT USAGE, SELECT ON SEQUENCES TO ${app_role};

-- Customer search attempts: the sliding-window rate limit (MVP-ADR-29 F9) -------------------------
CREATE TABLE admin.customer_search_attempts (
  id           bigint      GENERATED ALWAYS AS IDENTITY,
  admin_id     uuid        NOT NULL,
  attempted_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  CONSTRAINT pk_customer_search_attempts PRIMARY KEY (id)
);

-- The window count per admin, and its Retry-After (min(attempted_at) of that admin).
CREATE INDEX ix_customer_search_attempts_admin_attempted
  ON admin.customer_search_attempts (admin_id, attempted_at);
-- Purge job: deletes old attempts by time, whoever made them (as V3 for the lookup).
CREATE INDEX ix_customer_search_attempts_attempted
  ON admin.customer_search_attempts (attempted_at);

-- Attempts are recorded and purged, never changed: DELETE stays for the purge job (as V3).
REVOKE UPDATE, TRUNCATE ON admin.customer_search_attempts FROM ${app_role};

-- The database sets the time, so a caller cannot backdate an attempt out of the window. The clock
-- is statement_timestamp(), as the lookup's since V10 (Y1): the advisory lock is taken by a
-- statement of its own and may wait, and the INSERT, a later statement, records the time after the
-- wait. Not executable by PUBLIC (V1's global default); triggers still fire for the runtime role.
CREATE FUNCTION admin.set_attempted_at() RETURNS trigger
  LANGUAGE plpgsql
  SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  NEW.attempted_at := statement_timestamp();
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_customer_search_attempts_attempted_at
  BEFORE INSERT ON admin.customer_search_attempts
  FOR EACH ROW EXECUTE FUNCTION admin.set_attempted_at();
