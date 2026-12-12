-- Phase 7 (PROPOSED, not formally approved: D2 / FR-059 to FR-063 in docs/PROPOSAL_TRACEABILITY_AND_RECONCILIATION.md).
-- Full or restricted sharing, plus separate consent for allergies and family history. Additive. Rollback: docs/PHASE_7_MIGRATIONS_AND_ROLLBACK.md.
-- Existing grants become mode 'restricted' with both flags off, which is exactly what they were.
-- 'full' does not store a standing rule. The route copies the records that are eligible at that moment into sharing_grant_documents
-- (the same table restricted grants use), so documents uploaded later are not shared, on any path, by construction.
ALTER TABLE public.doctor_sharing_grants
  ADD COLUMN mode TEXT NOT NULL DEFAULT 'restricted' CHECK (mode IN ('restricted','full')),
  ADD COLUMN include_allergies BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN include_family_history BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN eligible_count_at_grant INTEGER CHECK (eligible_count_at_grant IS NULL OR eligible_count_at_grant >= 0);
CREATE FUNCTION public.guard_grant_scope_immutable() RETURNS TRIGGER LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  IF NEW.mode IS DISTINCT FROM OLD.mode OR NEW.include_allergies IS DISTINCT FROM OLD.include_allergies
     OR NEW.include_family_history IS DISTINCT FROM OLD.include_family_history OR NEW.eligible_count_at_grant IS DISTINCT FROM OLD.eligible_count_at_grant THEN
    RAISE EXCEPTION 'GRANT_SCOPE_IMMUTABLE' USING ERRCODE = '23514';   -- widening needs a new grant (FR-059)
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER doctor_grant_scope_immutable BEFORE UPDATE ON public.doctor_sharing_grants FOR EACH ROW EXECUTE FUNCTION public.guard_grant_scope_immutable();
ALTER TABLE public.doctor_share_events DROP CONSTRAINT doctor_share_events_event_check;
ALTER TABLE public.doctor_share_events ADD CONSTRAINT doctor_share_events_event_check
  CHECK (event IN ('created','opened','otp_requested','otp_verified','otp_failed','authorized','denied','download','revoked','expiry_denied','clinical_context'));
-- One call returns the consent scope and, only where the grant allows it, the patient-reported entries. The session is re-checked here
-- with the same conditions as public.doctor_document_current. NULL means "not allowed". Entries are never passed to summaries or RAG.
CREATE FUNCTION public.doctor_clinical_context(session_hash TEXT) RETURNS JSONB
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE g public.doctor_sharing_grants%ROWTYPE; docs INTEGER; allergies JSONB := NULL; family JSONB := NULL;
BEGIN
  SELECT gr.* INTO g FROM public.doctor_share_sessions s
    JOIN public.doctor_sharing_grants gr ON (gr.id, gr.patient_id, gr.doctor_email) = (s.grant_id, s.patient_id, s.doctor_email)
    JOIN public.patients p ON p.id = gr.patient_id
   WHERE s.token_hash = session_hash AND s.revoked_at IS NULL AND s.expires_at > clock_timestamp()
     AND gr.revoked_at IS NULL AND gr.expires_at > clock_timestamp() AND s.grant_version = gr.authorization_version
     AND s.patient_security_version = p.security_version AND gr.patient_security_version = p.security_version
     AND p.account_status = 'active' AND p.email_verified_at IS NOT NULL;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT count(*) INTO docs FROM public.sharing_grant_documents m WHERE m.grant_id = g.id AND m.patient_id = g.patient_id AND public.document_accessible(m.document_id, g.patient_id);
  IF docs = 0 THEN RETURN NULL; END IF;
  IF g.include_allergies THEN
    SELECT COALESCE(jsonb_agg(jsonb_build_object('id', a.id, 'allergen', a.allergen, 'category', a.category, 'reaction', a.reaction, 'severity', a.severity,
      'status', a.status, 'onset_date', a.onset_date, 'notes', a.notes, 'recorded_at', a.created_at, 'updated_at', a.updated_at) ORDER BY a.created_at, a.id), '[]'::jsonb)
      INTO allergies FROM public.patient_allergies a WHERE a.patient_id = g.patient_id;
  END IF;
  IF g.include_family_history THEN
    SELECT COALESCE(jsonb_agg(jsonb_build_object('id', f.id, 'relative', f.relative, 'condition', f.condition, 'age_at_onset', f.age_at_onset, 'notes', f.notes,
      'recorded_at', f.created_at, 'updated_at', f.updated_at) ORDER BY f.created_at, f.id), '[]'::jsonb)
      INTO family FROM public.patient_family_history f WHERE f.patient_id = g.patient_id;
  END IF;
  INSERT INTO public.doctor_share_events(grant_id, event) VALUES (g.id, 'clinical_context');
  RETURN jsonb_build_object('mode', g.mode, 'record_count', docs, 'expires_at', g.expires_at, 'seconds_remaining', GREATEST(0, floor(extract(epoch FROM g.expires_at - clock_timestamp()))::int),
    'include_allergies', g.include_allergies, 'include_family_history', g.include_family_history, 'allergies', allergies, 'family_history', family);
END $$;
REVOKE ALL ON FUNCTION public.doctor_clinical_context(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.doctor_clinical_context(TEXT) TO health_wallet_app;
