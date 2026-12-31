-- CareDesk EMR Stage 6: allow authenticated staff to read and create endoscopy records.
-- Row Level Security remains enforced by the endoscopy_staff_access policy.
GRANT SELECT, INSERT ON TABLE public.endoscopy_records TO authenticated;
