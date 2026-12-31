-- CareDesk EMR: single-administrator access
-- Apply this migration to an existing Stage 6 database.
-- Only active staff profiles with role='admin' can access clinical tables.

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
$$;
