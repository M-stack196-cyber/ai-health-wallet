ALTER TABLE public.patient_auth_challenges
  ADD COLUMN failed_attempts INTEGER NOT NULL DEFAULT 0
    CHECK (failed_attempts BETWEEN 0 AND 5);

CREATE TABLE public.patient_password_reset_sessions (
  id UUID PRIMARY KEY,
  patient_id UUID NOT NULL REFERENCES public.patients(id),
  token_hash TEXT NOT NULL UNIQUE CHECK (token_hash ~ '^[a-f0-9]{64}$'),
  security_version BIGINT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  CHECK (expires_at > created_at)
);
CREATE UNIQUE INDEX patient_password_reset_sessions_live_idx
  ON public.patient_password_reset_sessions(patient_id)
  WHERE consumed_at IS NULL;
CREATE INDEX patient_password_reset_sessions_owner_idx
  ON public.patient_password_reset_sessions(patient_id, created_at DESC);

ALTER TABLE public.patient_security_events
  DROP CONSTRAINT patient_security_events_event_check;
ALTER TABLE public.patient_security_events
  ADD CONSTRAINT patient_security_events_event_check CHECK (event IN (
    'challenge_issued','challenge_failed','challenge_exhausted','email_verified',
    'login_succeeded','login_failed','session_revoked','refresh_rotated',
    'refresh_replay','password_reset_authorized','password_reset','password_changed',
    'delivery_failed'
  ));

REVOKE ALL ON public.patient_password_reset_sessions FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON public.patient_password_reset_sessions TO health_wallet_app;
