-- CareDesk EMR Stage 6: authenticated staff access for prescriptions and medicine catalogue.
-- Existing RLS policies remain active and continue to restrict access to active staff.
GRANT SELECT, INSERT, DELETE ON TABLE public.prescriptions TO authenticated;
GRANT SELECT, INSERT ON TABLE public.prescription_items TO authenticated;
GRANT SELECT, INSERT, DELETE ON TABLE public.medicines TO authenticated;
