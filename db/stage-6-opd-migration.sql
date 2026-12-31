-- Keep the OPD payment choices supported by the existing registration form.
ALTER TABLE public.opd_visits
  DROP CONSTRAINT IF EXISTS opd_visits_payment_status_check;

ALTER TABLE public.opd_visits
  ADD CONSTRAINT opd_visits_payment_status_check
  CHECK (payment_status IN ('Paid', 'Unpaid', 'Partial'));

-- Authenticated staff need the minimum table privileges used by the client.
GRANT SELECT, INSERT, UPDATE ON TABLE public.patients TO authenticated;
GRANT SELECT, INSERT ON TABLE public.opd_visits TO authenticated;
