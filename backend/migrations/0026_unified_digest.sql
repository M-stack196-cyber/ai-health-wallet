-- C9: unified health digest (patient and guardian). DEVELOPER DEFAULTS, NOT APPROVED: no clinician, privacy or legal review has happened.
-- CFG-06, CFG-07 and CFG-11 stay open. This migration adds a schedule, a source-grounded digest, and one delivery record per recipient.
-- It never creates a serious-finding alert: out-of-range lab values are factual comparisons against the range printed on the same report.
-- Guardian delivery is a NOTICE ONLY ("a new update is available"). A detailed guardian message cannot be switched on here: the policy flag
-- is forced to FALSE by a CHECK, in the same way the deletion policy cannot be marked approved.

CREATE TABLE public.digest_policy (
  singleton BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (singleton),
  min_interval_seconds INTEGER NOT NULL DEFAULT 3600 CHECK (min_interval_seconds BETWEEN 1 AND 86400),
  max_interval_seconds INTEGER NOT NULL DEFAULT 2592000 CHECK (max_interval_seconds BETWEEN 3600 AND 31536000),
  testing_min_interval_seconds INTEGER NOT NULL DEFAULT 10 CHECK (testing_min_interval_seconds BETWEEN 1 AND 3600),
  short_intervals_for_testing BOOLEAN NOT NULL DEFAULT FALSE,
  guardian_detail_approved BOOLEAN NOT NULL DEFAULT FALSE CHECK (guardian_detail_approved = FALSE),
  approved BOOLEAN NOT NULL DEFAULT FALSE CHECK (approved = FALSE),
  label TEXT NOT NULL DEFAULT 'developer_default_not_approved' CHECK (label = 'developer_default_not_approved'),
  CONSTRAINT digest_policy_order CHECK (min_interval_seconds <= max_interval_seconds)
);
INSERT INTO public.digest_policy DEFAULT VALUES;

CREATE TABLE public.digest_settings (
  patient_id UUID PRIMARY KEY REFERENCES public.patients(id),
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  interval_value INTEGER NOT NULL DEFAULT 24 CHECK (interval_value BETWEEN 1 AND 31536000),
  interval_unit TEXT NOT NULL DEFAULT 'hours' CHECK (interval_unit IN ('seconds', 'minutes', 'hours', 'days')),
  interval_seconds BIGINT NOT NULL DEFAULT 86400 CHECK (interval_seconds BETWEEN 1 AND 31536000),
  CONSTRAINT digest_interval_consistent CHECK (interval_seconds = interval_value::BIGINT *
    CASE interval_unit WHEN 'seconds' THEN 1 WHEN 'minutes' THEN 60 WHEN 'hours' THEN 3600 ELSE 86400 END),
  timezone TEXT NOT NULL DEFAULT 'UTC' CHECK (char_length(timezone) BETWEEN 1 AND 64 AND timezone ~ '^[A-Za-z0-9_+/-]+$'),
  email_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  -- The patient's consent is tied to one named guardian relationship. A later guardian does not inherit it.
  share_with_guardian BOOLEAN NOT NULL DEFAULT FALSE,
  guardian_consent_relationship_id UUID,
  enrolled_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  window_start TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  next_run_at TIMESTAMPTZ NOT NULL,
  last_digest_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY (guardian_consent_relationship_id, patient_id) REFERENCES public.guardian_relationships(id, patient_id),
  CONSTRAINT digest_guardian_consent_shape CHECK (share_with_guardian = (guardian_consent_relationship_id IS NOT NULL))
);
CREATE INDEX digest_settings_due_idx ON public.digest_settings(next_run_at) WHERE enabled;

CREATE TABLE public.health_digests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID NOT NULL REFERENCES public.patients(id),
  window_start TIMESTAMPTZ NOT NULL,
  window_end TIMESTAMPTZ NOT NULL,
  documents_included INTEGER NOT NULL CHECK (documents_included >= 0),
  documents_unavailable INTEGER NOT NULL CHECK (documents_unavailable >= 0),
  catalogue_version TEXT NOT NULL CHECK (char_length(catalogue_version) BETWEEN 1 AND 80),
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT health_digest_window CHECK (window_end > window_start),
  UNIQUE (id, patient_id),
  UNIQUE (patient_id, window_start)
);
CREATE INDEX health_digests_patient_idx ON public.health_digests(patient_id, created_at DESC, id);

-- One row per document, ever: a document is reported once. Removing the document (C6 erasure) removes these rows and their items.
CREATE TABLE public.health_digest_documents (
  digest_id UUID NOT NULL,
  patient_id UUID NOT NULL,
  document_id UUID NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('lab_report', 'prescription', 'other_medical_document')),
  outcome TEXT NOT NULL CHECK (outcome IN ('included', 'unsupported', 'processing_failed', 'duplicate')),
  source_sha256 TEXT CHECK (source_sha256 ~ '^[a-f0-9]{64}$'),
  processed_at TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (digest_id, document_id),
  UNIQUE (document_id),
  FOREIGN KEY (digest_id, patient_id) REFERENCES public.health_digests(id, patient_id),
  FOREIGN KEY (document_id, patient_id) REFERENCES public.medical_documents(id, patient_id) ON DELETE CASCADE
);

CREATE TABLE public.health_digest_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  digest_id UUID NOT NULL,
  patient_id UUID NOT NULL,
  document_id UUID NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('report_text', 'lab_value')),
  position INTEGER NOT NULL CHECK (position BETWEEN 0 AND 63),
  data JSONB NOT NULL CHECK (jsonb_typeof(data) = 'object' AND octet_length(data::text) <= 2048),
  UNIQUE (digest_id, document_id, position),
  FOREIGN KEY (digest_id, document_id) REFERENCES public.health_digest_documents(digest_id, document_id) ON DELETE CASCADE
);
CREATE INDEX health_digest_items_patient_idx ON public.health_digest_items(patient_id, digest_id);

-- One logical digest, separate delivery records. A guardian record can only be a notice by e-mail.
CREATE TABLE public.health_digest_deliveries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  digest_id UUID NOT NULL,
  patient_id UUID NOT NULL,
  recipient TEXT NOT NULL CHECK (recipient IN ('patient', 'guardian')),
  channel TEXT NOT NULL CHECK (channel IN ('in_app', 'email')),
  relationship_id UUID,
  recipient_hash TEXT CHECK (recipient_hash ~ '^[a-f0-9]{64}$'),
  detail_level TEXT NOT NULL CHECK (detail_level IN ('full', 'notice')),
  state TEXT NOT NULL DEFAULT 'pending' CHECK (state IN ('pending', 'running', 'retry_wait', 'delivered', 'permanent_failed', 'cancelled')),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
  max_attempts INTEGER NOT NULL DEFAULT 3 CHECK (max_attempts BETWEEN 1 AND 5),
  next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  claim_token UUID,
  lease_expires_at TIMESTAMPTZ,
  failure_code TEXT CHECK (failure_code IN ('recipient_denied', 'consent_withdrawn', 'source_denied', 'transport', 'timeout', 'rejected', 'invalid_receipt', 'lease_expired', 'provider_unavailable')),
  delivered_at TIMESTAMPTZ,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY (digest_id, patient_id) REFERENCES public.health_digests(id, patient_id),
  FOREIGN KEY (relationship_id, patient_id) REFERENCES public.guardian_relationships(id, patient_id),
  UNIQUE (digest_id, recipient, channel),
  CONSTRAINT digest_delivery_guardian_shape CHECK ((recipient = 'guardian') = (relationship_id IS NOT NULL)),
  CONSTRAINT digest_delivery_guardian_notice CHECK (recipient <> 'guardian' OR (channel = 'email' AND detail_level = 'notice')),
  CONSTRAINT digest_delivery_in_app_patient CHECK (channel <> 'in_app' OR (recipient = 'patient' AND detail_level = 'full')),
  CONSTRAINT digest_delivery_email_notice CHECK (channel <> 'email' OR detail_level = 'notice'),
  CONSTRAINT digest_delivery_lease CHECK ((state = 'running' AND claim_token IS NOT NULL AND lease_expires_at IS NOT NULL) OR (state <> 'running' AND claim_token IS NULL AND lease_expires_at IS NULL)),
  CONSTRAINT digest_delivery_delivered CHECK ((state = 'delivered') = (delivered_at IS NOT NULL)),
  CONSTRAINT digest_delivery_read CHECK (read_at IS NULL OR (channel = 'in_app' AND state = 'delivered')),
  CONSTRAINT digest_delivery_attempts CHECK (attempts <= max_attempts)
);
CREATE INDEX health_digest_deliveries_due_idx ON public.health_digest_deliveries(next_attempt_at, id) WHERE state IN ('pending', 'retry_wait', 'running');
CREATE INDEX health_digest_deliveries_patient_idx ON public.health_digest_deliveries(patient_id, digest_id);

CREATE TABLE public.health_digest_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID NOT NULL REFERENCES public.patients(id),
  digest_id UUID,
  delivery_id UUID,
  event TEXT NOT NULL CHECK (event IN ('settings_changed', 'digest_created', 'no_new_reports', 'delivered', 'failed', 'blocked', 'guardian_not_authorized', 'read', 'lease_recovered')),
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX health_digest_events_patient_idx ON public.health_digest_events(patient_id, occurred_at DESC, id);

-- A digest, its documents and its items are written once. Delivery state and the schedule are the only rows that change.
CREATE FUNCTION public.guard_health_digest_write() RETURNS TRIGGER
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF public.erasure_bypass() THEN RETURN COALESCE(NEW, OLD); END IF;
  RAISE EXCEPTION 'Health digests are written once' USING ERRCODE = '55000';
END;
$$;
CREATE TRIGGER health_digests_write_once BEFORE UPDATE OR DELETE ON public.health_digests FOR EACH ROW EXECUTE FUNCTION public.guard_health_digest_write();
CREATE TRIGGER health_digest_documents_write_once BEFORE UPDATE ON public.health_digest_documents FOR EACH ROW EXECUTE FUNCTION public.guard_health_digest_write();
CREATE TRIGGER health_digest_items_write_once BEFORE UPDATE ON public.health_digest_items FOR EACH ROW EXECUTE FUNCTION public.guard_health_digest_write();
CREATE TRIGGER health_digest_events_append_only BEFORE UPDATE OR DELETE ON public.health_digest_events FOR EACH ROW EXECUTE FUNCTION public.guard_health_digest_write();

-- Account erasure (C6) also removes the digest rows of that patient. Everything else in the function is unchanged from migration 0024.
CREATE OR REPLACE FUNCTION public.erase_patient_rows(p_patient UUID) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE d UUID; n INTEGER; counts JSONB := '{}'::jsonb; docs INTEGER := 0; requested TIMESTAMPTZ;
BEGIN
  PERFORM set_config('hw.erasure_in_progress', 'on', true);
  FOR d IN SELECT id FROM public.medical_documents WHERE patient_id = p_patient LOOP
    PERFORM public.erase_document_rows(d, p_patient); docs := docs + 1;
    PERFORM set_config('hw.erasure_in_progress', 'on', true);
  END LOOP;
  counts := counts || jsonb_build_object('documents', docs);
  -- C9: digest notifications of this patient (ids, counts and delivery states; item content already left with each document).
  DELETE FROM public.health_digest_events WHERE patient_id = p_patient;
  DELETE FROM public.health_digest_deliveries WHERE patient_id = p_patient;
  DELETE FROM public.health_digest_items WHERE patient_id = p_patient;
  DELETE FROM public.health_digest_documents WHERE patient_id = p_patient;
  DELETE FROM public.health_digests WHERE patient_id = p_patient;
  DELETE FROM public.digest_settings WHERE patient_id = p_patient;
  DELETE FROM public.rag_answer_evidence WHERE patient_id = p_patient;
  DELETE FROM public.rag_interaction_sources WHERE patient_id = p_patient;
  DELETE FROM public.rag_interactions WHERE patient_id = p_patient;
  GET DIAGNOSTICS n = ROW_COUNT; counts := counts || jsonb_build_object('rag_interactions', n);
  DELETE FROM public.summary_history_requests WHERE patient_id = p_patient;
  DELETE FROM public.guardian_rule_results WHERE patient_id = p_patient;
  DELETE FROM public.guardian_medical_items WHERE patient_id = p_patient;
  DELETE FROM public.guardian_routine_sources WHERE patient_id = p_patient;
  DELETE FROM public.guardian_medical_events WHERE patient_id = p_patient;
  DELETE FROM public.guardian_medical_jobs WHERE patient_id = p_patient;
  DELETE FROM public.guardian_lifecycle_events WHERE patient_id = p_patient;
  DELETE FROM public.guardian_notification_events WHERE patient_id = p_patient;
  DELETE FROM public.guardian_notification_enrollments WHERE patient_id = p_patient;
  DELETE FROM public.guardian_contacts WHERE patient_id = p_patient;
  GET DIAGNOSTICS n = ROW_COUNT; counts := counts || jsonb_build_object('guardian_contacts', n);
  DELETE FROM public.guardian_relationships WHERE patient_id = p_patient;
  GET DIAGNOSTICS n = ROW_COUNT; counts := counts || jsonb_build_object('guardian_relationships', n);
  DELETE FROM public.doctor_share_events WHERE grant_id IN (SELECT id FROM public.doctor_sharing_grants WHERE patient_id = p_patient);
  DELETE FROM public.doctor_share_sessions WHERE patient_id = p_patient;
  DELETE FROM public.doctor_otp_challenges WHERE patient_id = p_patient;
  DELETE FROM public.sharing_grant_documents WHERE patient_id = p_patient;
  DELETE FROM public.doctor_sharing_grants WHERE patient_id = p_patient;
  GET DIAGNOSTICS n = ROW_COUNT; counts := counts || jsonb_build_object('doctor_sharing_grants', n);
  DELETE FROM public.patient_security_email_payloads WHERE delivery_id IN (SELECT id FROM public.patient_security_email_deliveries WHERE patient_id = p_patient);
  UPDATE public.patients SET email = 'erased-' || p_patient::text || '@erased.invalid', full_name = '[erased]',
    password_hash = '$argon2id$erased$' || repeat('x', 40), date_of_birth = NULL, phone_number = NULL, sex_gender = NULL,
    pending_guardian_email = NULL, account_status = 'deleted' WHERE id = p_patient;
  UPDATE public.patients SET email_verified_at = NULL WHERE id = p_patient;
  UPDATE public.patient_deletion_requests SET state = 'erased', erased_at = clock_timestamp() WHERE patient_id = p_patient RETURNING requested_at INTO requested;
  INSERT INTO public.patient_deletion_audit(request_id, patient_id, event)
    SELECT id, p_patient, 'content_erased' FROM public.patient_deletion_requests WHERE patient_id = p_patient;
  INSERT INTO public.erasure_log(kind, patient_id, original_deleted_at, row_counts) VALUES ('account', p_patient, requested, counts);
  PERFORM set_config('hw.erasure_in_progress', 'off', true);
  RETURN counts;
END;
$$;

REVOKE ALL ON TABLE public.digest_policy, public.digest_settings, public.health_digests, public.health_digest_documents, public.health_digest_items,
  public.health_digest_deliveries, public.health_digest_events FROM PUBLIC, health_wallet_app;
GRANT SELECT ON TABLE public.digest_policy TO health_wallet_app;
GRANT SELECT, INSERT, UPDATE ON TABLE public.digest_settings, public.health_digest_deliveries TO health_wallet_app;
GRANT SELECT, INSERT ON TABLE public.health_digests, public.health_digest_documents, public.health_digest_items, public.health_digest_events TO health_wallet_app;
