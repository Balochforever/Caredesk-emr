-- CareDesk EMR: database-level audit logging
-- Apply after db/supabase-auth-rls.sql and the Stage 6 table migrations.
-- Logs record metadata only: no patient names, phone numbers, diagnoses,
-- findings, prescription text, or other clinical field values are copied.

CREATE OR REPLACE FUNCTION public.caredesk_write_audit_log()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor UUID;
  v_entity_id TEXT;
  v_action TEXT;
  v_details JSONB := '{}'::jsonb;
  v_old JSONB;
  v_new JSONB;
  v_changed_fields TEXT[];
BEGIN
  SELECT su.id
    INTO v_actor
    FROM public.staff_users AS su
   WHERE su.auth_user_id = (SELECT auth.uid())
     AND su.is_active = TRUE
   LIMIT 1;

  IF TG_OP = 'DELETE' THEN
    v_action := 'DELETE';
    v_old := to_jsonb(OLD);
    v_entity_id := v_old ->> 'id';
  ELSIF TG_OP = 'UPDATE' THEN
    v_action := 'UPDATE';
    v_old := to_jsonb(OLD);
    v_new := to_jsonb(NEW);
    v_entity_id := v_new ->> 'id';

    SELECT COALESCE(array_agg(key ORDER BY key), ARRAY[]::TEXT[])
      INTO v_changed_fields
      FROM jsonb_each(v_new) AS n(key, value)
     WHERE (v_old -> key) IS DISTINCT FROM value
       AND key NOT IN ('updated_at');

    v_details := jsonb_build_object('changed_fields', to_jsonb(v_changed_fields));
  ELSE
    v_action := 'INSERT';
    v_new := to_jsonb(NEW);
    v_entity_id := v_new ->> 'id';
  END IF;

  INSERT INTO public.audit_logs
    (actor_user_id, action, entity_type, entity_id, details)
  VALUES
    (v_actor, v_action, TG_TABLE_NAME, v_entity_id, v_details);

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.caredesk_write_audit_log() FROM PUBLIC;

DROP TRIGGER IF EXISTS audit_patients_changes ON public.patients;
CREATE TRIGGER audit_patients_changes
AFTER INSERT OR UPDATE OR DELETE ON public.patients
FOR EACH ROW EXECUTE FUNCTION public.caredesk_write_audit_log();

DROP TRIGGER IF EXISTS audit_opd_visits_changes ON public.opd_visits;
CREATE TRIGGER audit_opd_visits_changes
AFTER INSERT OR UPDATE OR DELETE ON public.opd_visits
FOR EACH ROW EXECUTE FUNCTION public.caredesk_write_audit_log();

DROP TRIGGER IF EXISTS audit_endoscopy_records_changes ON public.endoscopy_records;
CREATE TRIGGER audit_endoscopy_records_changes
AFTER INSERT OR UPDATE OR DELETE ON public.endoscopy_records
FOR EACH ROW EXECUTE FUNCTION public.caredesk_write_audit_log();

DROP TRIGGER IF EXISTS audit_medicines_changes ON public.medicines;
CREATE TRIGGER audit_medicines_changes
AFTER INSERT OR UPDATE OR DELETE ON public.medicines
FOR EACH ROW EXECUTE FUNCTION public.caredesk_write_audit_log();

DROP TRIGGER IF EXISTS audit_prescriptions_changes ON public.prescriptions;
CREATE TRIGGER audit_prescriptions_changes
AFTER INSERT OR UPDATE OR DELETE ON public.prescriptions
FOR EACH ROW EXECUTE FUNCTION public.caredesk_write_audit_log();

DROP TRIGGER IF EXISTS audit_prescription_items_changes ON public.prescription_items;
CREATE TRIGGER audit_prescription_items_changes
AFTER INSERT OR UPDATE OR DELETE ON public.prescription_items
FOR EACH ROW EXECUTE FUNCTION public.caredesk_write_audit_log();

DROP TRIGGER IF EXISTS audit_staff_users_changes ON public.staff_users;
CREATE TRIGGER audit_staff_users_changes
AFTER INSERT OR UPDATE OR DELETE ON public.staff_users
FOR EACH ROW EXECUTE FUNCTION public.caredesk_write_audit_log();

-- Only administrators can read audit entries. Active staff can append through
-- the trigger; direct client inserts are not needed.
