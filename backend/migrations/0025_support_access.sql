-- C7: patient-approved, time-limited, status-only support access (CFG-17). OWNER-DECIDED DEMO values, not approval:
-- the patient must allow it each time, it lasts at most 1 hour, it shows account and processing STATUS only (counts, never
-- medical content), and only the support_admin role gets the permission. No audit deletion job exists: audit rows are kept
-- (retention number stays open for legal approval). Additive: nothing existing is changed.
CREATE TABLE public.support_access_grants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID NOT NULL REFERENCES public.patients(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  CONSTRAINT support_access_window CHECK (expires_at > created_at AND expires_at <= created_at + INTERVAL '1 hour'),
  CONSTRAINT support_access_revoke_order CHECK (revoked_at IS NULL OR revoked_at >= created_at)
);
CREATE INDEX support_access_grants_patient_idx ON public.support_access_grants(patient_id, created_at DESC);

-- Append-only. Shown to the patient. Holds no admin identity and no record content: only what kind of look happened and why.
CREATE TABLE public.support_access_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  grant_id UUID NOT NULL REFERENCES public.support_access_grants(id),
  patient_id UUID NOT NULL REFERENCES public.patients(id),
  event TEXT NOT NULL CHECK (event IN ('granted', 'viewed', 'revoked')),
  reason_code TEXT CHECK (reason_code IS NULL OR reason_code ~ '^[a-z_]{3,40}$'),
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT support_access_event_reason CHECK ((event = 'viewed') = (reason_code IS NOT NULL))
);
CREATE INDEX support_access_events_patient_idx ON public.support_access_events(patient_id, occurred_at DESC);

CREATE FUNCTION public.guard_support_access_event() RETURNS TRIGGER
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  RAISE EXCEPTION 'Support access events are append-only' USING ERRCODE = '55000';
END;
$$;
CREATE TRIGGER support_access_events_append_only BEFORE UPDATE OR DELETE ON public.support_access_events
  FOR EACH ROW EXECUTE FUNCTION public.guard_support_access_event();

CREATE FUNCTION public.guard_support_access_grant() RETURNS TRIGGER
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF TG_OP = 'DELETE' OR NEW.id IS DISTINCT FROM OLD.id OR NEW.patient_id IS DISTINCT FROM OLD.patient_id
    OR NEW.created_at IS DISTINCT FROM OLD.created_at OR NEW.expires_at IS DISTINCT FROM OLD.expires_at OR OLD.revoked_at IS NOT NULL THEN
    RAISE EXCEPTION 'A support access grant can only be revoked once' USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER support_access_grants_guard BEFORE UPDATE OR DELETE ON public.support_access_grants
  FOR EACH ROW EXECUTE FUNCTION public.guard_support_access_grant();

-- Only the support role. Operations and configuration admins do not get it.
INSERT INTO public.admin_role_permissions(role_name, permission) VALUES ('support_admin', 'admin.support_access.use');

REVOKE ALL ON TABLE public.support_access_grants, public.support_access_events FROM PUBLIC, health_wallet_app;
GRANT SELECT, INSERT ON TABLE public.support_access_grants, public.support_access_events TO health_wallet_app;
GRANT UPDATE (revoked_at) ON TABLE public.support_access_grants TO health_wallet_app;
