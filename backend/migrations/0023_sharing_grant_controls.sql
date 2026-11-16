ALTER TABLE public.doctor_sharing_grants
  ADD COLUMN label TEXT CHECK (label IS NULL OR char_length(label) <= 120);
