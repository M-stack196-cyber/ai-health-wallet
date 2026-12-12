-- Phase 7 (PROPOSED, not formally approved: D1 / FR-056 to FR-058 in docs/PROPOSAL_TRACEABILITY_AND_RECONCILIATION.md).
-- Patient-reported allergies and family medical history. Additive only; nothing existing is changed except erase_patient_rows()
-- (replaced below with the migration 0026 body plus three DELETE lines). Rollback: see docs/PHASE_7_MIGRATIONS_AND_ROLLBACK.md.
-- Every row is patient-reported and never verified. No clinical conclusion is stored. Family members are never named: the relative is a closed list.
CREATE TABLE public.patient_allergies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID NOT NULL REFERENCES public.patients(id),
  allergen TEXT NOT NULL CHECK (char_length(allergen) BETWEEN 1 AND 120 AND allergen !~ '[\x00-\x1f\x7f]' AND allergen = btrim(allergen)),
  category TEXT NOT NULL CHECK (category IN ('medication','food','environmental','other')),
  reaction TEXT CHECK (reaction IS NULL OR (char_length(reaction) BETWEEN 1 AND 200 AND reaction !~ '[\x00-\x1f\x7f]')),
  severity TEXT NOT NULL DEFAULT 'unknown' CHECK (severity IN ('mild','moderate','severe','unknown')),
  status TEXT NOT NULL DEFAULT 'unknown' CHECK (status IN ('active','inactive','unknown')),
  onset_date DATE CHECK (onset_date IS NULL OR onset_date >= DATE '1900-01-01'),
  notes TEXT CHECK (notes IS NULL OR (char_length(notes) BETWEEN 1 AND 500 AND notes !~ '[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]')),
  source TEXT NOT NULL DEFAULT 'patient_reported' CHECK (source = 'patient_reported'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  CHECK (updated_at >= created_at)
);
CREATE UNIQUE INDEX patient_allergies_unique_idx ON public.patient_allergies (patient_id, lower(allergen), category);
CREATE INDEX patient_allergies_owner_idx ON public.patient_allergies (patient_id, created_at, id);
CREATE TABLE public.patient_family_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID NOT NULL REFERENCES public.patients(id),
  relative TEXT NOT NULL CHECK (relative IN ('mother','father','sister','brother','maternal_grandmother','maternal_grandfather','paternal_grandmother','paternal_grandfather','aunt','uncle','child','other')),
  condition TEXT NOT NULL CHECK (char_length(condition) BETWEEN 1 AND 120 AND condition !~ '[\x00-\x1f\x7f]' AND condition = btrim(condition)),
  age_at_onset SMALLINT CHECK (age_at_onset IS NULL OR age_at_onset BETWEEN 0 AND 120),
  notes TEXT CHECK (notes IS NULL OR (char_length(notes) BETWEEN 1 AND 500 AND notes !~ '[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]')),
  source TEXT NOT NULL DEFAULT 'patient_reported' CHECK (source = 'patient_reported'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  CHECK (updated_at >= created_at)
);
CREATE UNIQUE INDEX patient_family_history_unique_idx ON public.patient_family_history (patient_id, relative, lower(condition));
CREATE INDEX patient_family_history_owner_idx ON public.patient_family_history (patient_id, created_at, id);
-- Content-free audit: which record, which action, when. The record id has no foreign key so the trail survives a delete. Append-only.
CREATE TABLE public.patient_clinical_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID NOT NULL REFERENCES public.patients(id),
  kind TEXT NOT NULL CHECK (kind IN ('allergy','family_history')),
  record_id UUID NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('created','updated','deleted')),
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX patient_clinical_events_owner_idx ON public.patient_clinical_events (patient_id, occurred_at DESC);
CREATE FUNCTION public.guard_patient_clinical_row() RETURNS TRIGGER LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE cap CONSTANT INTEGER := 100; n INTEGER;
BEGIN
  IF TG_OP = 'INSERT' THEN
    -- Per-patient cap, counted under the patient's own rows only. The route also locks the patient row, so two requests cannot both pass.
    EXECUTE format('SELECT count(*) FROM public.%I WHERE patient_id = $1', TG_TABLE_NAME) INTO n USING NEW.patient_id;
    IF n >= cap THEN RAISE EXCEPTION 'CLINICAL_PROFILE_LIMIT' USING ERRCODE = '23514'; END IF;
    RETURN NEW;
  END IF;
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.patient_id IS DISTINCT FROM OLD.patient_id OR NEW.created_at IS DISTINCT FROM OLD.created_at OR NEW.source IS DISTINCT FROM OLD.source THEN
    RAISE EXCEPTION 'CLINICAL_ROW_IMMUTABLE_FIELD' USING ERRCODE = '23514';
  END IF;
  NEW.updated_at := clock_timestamp();
  RETURN NEW;
END $$;
CREATE TRIGGER patient_allergies_guard BEFORE INSERT OR UPDATE ON public.patient_allergies FOR EACH ROW EXECUTE FUNCTION public.guard_patient_clinical_row();
CREATE TRIGGER patient_family_history_guard BEFORE INSERT OR UPDATE ON public.patient_family_history FOR EACH ROW EXECUTE FUNCTION public.guard_patient_clinical_row();
CREATE FUNCTION public.guard_patient_clinical_event() RETURNS TRIGGER LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  RAISE EXCEPTION 'PATIENT_CLINICAL_EVENTS_APPEND_ONLY' USING ERRCODE = '23514';
END $$;
-- Only the owner-run erase functions may delete these rows (public.erasure_bypass(), migration 0024; the app role cannot fake it).
CREATE TRIGGER patient_clinical_events_append_only BEFORE UPDATE OR DELETE ON public.patient_clinical_events
  FOR EACH ROW WHEN (NOT public.erasure_bypass()) EXECUTE FUNCTION public.guard_patient_clinical_event();
-- Row-level isolation: the API sets app.clinical_patient_id from the authenticated token inside each transaction.
ALTER TABLE public.patient_allergies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.patient_family_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.patient_clinical_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY clinical_allergy_scope ON public.patient_allergies TO health_wallet_app
  USING (patient_id = NULLIF(current_setting('app.clinical_patient_id', true), '')::uuid)
  WITH CHECK (patient_id = NULLIF(current_setting('app.clinical_patient_id', true), '')::uuid);
CREATE POLICY clinical_family_scope ON public.patient_family_history TO health_wallet_app
  USING (patient_id = NULLIF(current_setting('app.clinical_patient_id', true), '')::uuid)
  WITH CHECK (patient_id = NULLIF(current_setting('app.clinical_patient_id', true), '')::uuid);
CREATE POLICY clinical_event_insert ON public.patient_clinical_events FOR INSERT TO health_wallet_app
  WITH CHECK (patient_id = NULLIF(current_setting('app.clinical_patient_id', true), '')::uuid);
CREATE POLICY clinical_event_read ON public.patient_clinical_events FOR SELECT TO health_wallet_app
  USING (patient_id = NULLIF(current_setting('app.clinical_patient_id', true), '')::uuid);
REVOKE ALL ON TABLE public.patient_allergies, public.patient_family_history, public.patient_clinical_events FROM PUBLIC, health_wallet_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.patient_allergies, public.patient_family_history TO health_wallet_app;
GRANT SELECT, INSERT ON public.patient_clinical_events TO health_wallet_app;
-- Erasure: same body as migration 0026 plus the three Phase 7 DELETE lines.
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
  -- Phase 7: patient-reported clinical profile (allergies, family history) and its content-free audit rows.
  DELETE FROM public.patient_clinical_events WHERE patient_id = p_patient;
  DELETE FROM public.patient_allergies WHERE patient_id = p_patient;
  DELETE FROM public.patient_family_history WHERE patient_id = p_patient;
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
