DROP FUNCTION IF EXISTS public.doctor_clinical_context(TEXT);
DROP TRIGGER IF EXISTS doctor_grant_scope_immutable ON public.doctor_sharing_grants;
DROP FUNCTION IF EXISTS public.guard_grant_scope_immutable();
DELETE FROM public.doctor_share_events WHERE event = 'clinical_context';
ALTER TABLE public.doctor_share_events DROP CONSTRAINT doctor_share_events_event_check;
ALTER TABLE public.doctor_share_events ADD CONSTRAINT doctor_share_events_event_check
  CHECK (event IN ('created','opened','otp_requested','otp_verified','otp_failed','authorized','denied','download','revoked','expiry_denied'));
ALTER TABLE public.doctor_sharing_grants
  DROP COLUMN mode, DROP COLUMN include_allergies, DROP COLUMN include_family_history, DROP COLUMN eligible_count_at_grant;
