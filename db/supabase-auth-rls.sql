-- CareDesk EMR: Supabase Auth and Row Level Security
-- Apply AFTER db/schema.sql in the Supabase SQL Editor.
-- This migration does not create any staff accounts. Create the first admin
-- through Supabase Auth, then link that Auth user to staff_users as described
-- in db/SUPABASE_SETUP.md. Never place a service-role/secret key in the browser.

ALTER TABLE public.staff_users
  ALTER COLUMN password_hash DROP NOT NULL;

ALTER TABLE public.staff_users
  ADD COLUMN IF NOT EXISTS auth_user_id UUID UNIQUE
  REFERENCES auth.users(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS staff_users_auth_user_idx
  ON public.staff_users(auth_user_id);

-- SECURITY DEFINER avoids recursive RLS evaluation when policies need to
-- inspect the signed-in user's staff row. The fixed search_path is deliberate.
CREATE OR REPLACE FUNCTION public.caredesk_current_staff_role()
RETURNS TEXT
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT su.role
  FROM public.staff_users AS su
  WHERE su.auth_user_id = (SELECT auth.uid())
    AND su.is_active = TRUE
  LIMIT 1
$$;

CREATE OR REPLACE FUNCTION public.caredesk_is_active_staff()
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.staff_users AS su
    WHERE su.auth_user_id = (SELECT auth.uid())
      AND su.is_active = TRUE
      AND su.role = 'admin'
  )
$;

CREATE OR REPLACE FUNCTION public.caredesk_is_admin()
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT COALESCE(public.caredesk_current_staff_role() = 'admin', FALSE)
$$;

REVOKE ALL ON FUNCTION public.caredesk_current_staff_role() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.caredesk_is_active_staff() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.caredesk_is_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.caredesk_current_staff_role() TO authenticated;
GRANT EXECUTE ON FUNCTION public.caredesk_is_active_staff() TO authenticated;
GRANT EXECUTE ON FUNCTION public.caredesk_is_admin() TO authenticated;

-- Ensure RLS is active even if project defaults change.
ALTER TABLE public.staff_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.patients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.opd_visits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.endoscopy_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.medicines ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.prescriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.prescription_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- Remove policies with these names so this file can safely be re-run.
DROP POLICY IF EXISTS staff_select_self_or_admin ON public.staff_users;
DROP POLICY IF EXISTS staff_admin_insert ON public.staff_users;
DROP POLICY IF EXISTS staff_admin_update ON public.staff_users;
DROP POLICY IF EXISTS staff_admin_delete ON public.staff_users;

CREATE POLICY staff_select_self_or_admin ON public.staff_users
  FOR SELECT TO authenticated
  USING (auth_user_id = (SELECT auth.uid()) OR (SELECT public.caredesk_is_admin()));

CREATE POLICY staff_admin_insert ON public.staff_users
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.caredesk_is_admin()));

CREATE POLICY staff_admin_update ON public.staff_users
  FOR UPDATE TO authenticated
  USING ((SELECT public.caredesk_is_admin()))
  WITH CHECK ((SELECT public.caredesk_is_admin()));

CREATE POLICY staff_admin_delete ON public.staff_users
  FOR DELETE TO authenticated
  USING ((SELECT public.caredesk_is_admin()));

-- Clinic staff with an active staff profile can work with clinical records.
-- Admin-only staff administration is enforced separately above.
DROP POLICY IF EXISTS patients_staff_access ON public.patients;
CREATE POLICY patients_staff_access ON public.patients
  FOR ALL TO authenticated
  USING ((SELECT public.caredesk_is_active_staff()))
  WITH CHECK ((SELECT public.caredesk_is_active_staff()));

DROP POLICY IF EXISTS opd_visits_staff_access ON public.opd_visits;
CREATE POLICY opd_visits_staff_access ON public.opd_visits
  FOR ALL TO authenticated
  USING ((SELECT public.caredesk_is_active_staff()))
  WITH CHECK ((SELECT public.caredesk_is_active_staff()));

DROP POLICY IF EXISTS endoscopy_staff_access ON public.endoscopy_records;
CREATE POLICY endoscopy_staff_access ON public.endoscopy_records
  FOR ALL TO authenticated
  USING ((SELECT public.caredesk_is_active_staff()))
  WITH CHECK ((SELECT public.caredesk_is_active_staff()));

DROP POLICY IF EXISTS medicines_staff_access ON public.medicines;
CREATE POLICY medicines_staff_access ON public.medicines
  FOR ALL TO authenticated
  USING ((SELECT public.caredesk_is_active_staff()))
  WITH CHECK ((SELECT public.caredesk_is_active_staff()));

DROP POLICY IF EXISTS prescriptions_staff_access ON public.prescriptions;
CREATE POLICY prescriptions_staff_access ON public.prescriptions
  FOR ALL TO authenticated
  USING ((SELECT public.caredesk_is_active_staff()))
  WITH CHECK ((SELECT public.caredesk_is_active_staff()));

DROP POLICY IF EXISTS prescription_items_staff_access ON public.prescription_items;
CREATE POLICY prescription_items_staff_access ON public.prescription_items
  FOR ALL TO authenticated
  USING ((SELECT public.caredesk_is_active_staff()))
  WITH CHECK ((SELECT public.caredesk_is_active_staff()));

-- Audit logs: active staff may append audit entries; only admins may read them.
DROP POLICY IF EXISTS audit_logs_staff_insert ON public.audit_logs;
DROP POLICY IF EXISTS audit_logs_admin_select ON public.audit_logs;
CREATE POLICY audit_logs_staff_insert ON public.audit_logs
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.caredesk_is_active_staff()));
CREATE POLICY audit_logs_admin_select ON public.audit_logs
  FOR SELECT TO authenticated
  USING ((SELECT public.caredesk_is_admin()));

-- No anonymous policies are created. Anonymous users cannot read or modify
-- clinic data. The first administrator must be provisioned out-of-band.
