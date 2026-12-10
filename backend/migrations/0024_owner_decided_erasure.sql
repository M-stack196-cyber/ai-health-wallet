-- C6: real erasure under an OWNER-DECIDED DEMO policy. This is NOT legal, privacy or clinical approval.
-- CFG-12 and CFG-18 stay open: deletion_policy.approved is still impossible to set, and the old gate
-- public.assert_physical_deletion_allowed() still raises. Erasure runs only when the owner (database owner role)
-- sets deletion_demo_policy.mode to 'owner_decided_demo'. The default is 'off', so applying this migration erases nothing.
-- Owner-decided demo values (2026-12-04): 30 days wait before erasure, same wait for an account, legal hold blocks erasure,
-- backups are not rewritten (that is covered by the backup phase, CFG-09).

CREATE TABLE public.deletion_demo_policy (
  singleton BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (singleton),
  mode TEXT NOT NULL DEFAULT 'off' CHECK (mode IN ('off', 'owner_decided_demo')),
  grace_days INTEGER NOT NULL DEFAULT 30 CHECK (grace_days BETWEEN 0 AND 3650),
  approved BOOLEAN NOT NULL DEFAULT FALSE CHECK (approved = FALSE),
  label TEXT NOT NULL DEFAULT 'owner_decided_not_approved' CHECK (label = 'owner_decided_not_approved'),
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);
INSERT INTO public.deletion_demo_policy DEFAULT VALUES;

-- Rows hold no personal data: ids, time and row counts only. Not linked by foreign key, so it outlives the data it describes.
CREATE TABLE public.erasure_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kind TEXT NOT NULL CHECK (kind IN ('document', 'account')),
  patient_id UUID NOT NULL,
  document_id UUID,
  original_deleted_at TIMESTAMPTZ,
  erased_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  row_counts JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(row_counts) = 'object'),
  CONSTRAINT erasure_log_document_shape CHECK ((kind = 'document') = (document_id IS NOT NULL))
);
CREATE INDEX erasure_log_patient_idx ON public.erasure_log(patient_id, erased_at);

ALTER TABLE public.patient_deletion_requests
  DROP CONSTRAINT patient_deletion_requests_state_check,
  ADD CONSTRAINT patient_deletion_requests_state_check CHECK (state IN ('policy_pending', 'blocked_legal_hold', 'erased')),
  ADD COLUMN erased_at TIMESTAMPTZ,
  ADD CONSTRAINT patient_deletion_erased_shape CHECK ((state = 'erased') = (erased_at IS NOT NULL));
ALTER TABLE public.patient_deletion_audit
  DROP CONSTRAINT patient_deletion_audit_event_check,
  ADD CONSTRAINT patient_deletion_audit_event_check CHECK (event IN ('requested', 'access_revoked', 'legal_hold_blocked', 'content_erased'));
ALTER TABLE public.patient_legal_holds
  ADD COLUMN reference TEXT CHECK (reference IS NULL OR char_length(reference) BETWEEN 3 AND 200),
  ADD COLUMN placed_by_admin_id UUID REFERENCES public.admin_accounts(id),
  ADD COLUMN released_by_admin_id UUID REFERENCES public.admin_accounts(id);

-- True only inside the erase functions below: they run as the database owner and switch the setting on for their own transaction.
-- The application role can set the same setting itself, but current_user is then health_wallet_app, so nothing is bypassed.
CREATE FUNCTION public.erasure_bypass() RETURNS BOOLEAN
LANGUAGE sql STABLE SET search_path = pg_catalog, public AS $$
  SELECT current_setting('hw.erasure_in_progress', true) = 'on' AND current_user <> 'health_wallet_app'
$$;

-- Summaries, summary jobs and snapshots refuse every delete. They now skip that guard only for the owner-run erase functions.
DROP TRIGGER summary_snapshot_guard ON public.summary_source_snapshots;
CREATE TRIGGER summary_snapshot_guard BEFORE INSERT OR UPDATE OR DELETE ON public.summary_source_snapshots
  FOR EACH ROW WHEN (NOT public.erasure_bypass()) EXECUTE FUNCTION public.guard_summary_snapshot();
DROP TRIGGER summary_job_guard ON public.medical_summary_jobs;
CREATE TRIGGER summary_job_guard BEFORE INSERT OR UPDATE OR DELETE ON public.medical_summary_jobs
  FOR EACH ROW WHEN (NOT public.erasure_bypass()) EXECUTE FUNCTION public.guard_summary_job();
DROP TRIGGER summary_publication_guard ON public.ai_report_summaries;
CREATE TRIGGER summary_publication_guard BEFORE INSERT OR UPDATE OR DELETE ON public.ai_report_summaries
  FOR EACH ROW WHEN (NOT public.erasure_bypass()) EXECUTE FUNCTION public.guard_summary_publication();

-- An erased account keeps status 'deleted'; changing its email must not turn it back into 'unverified'.
CREATE OR REPLACE FUNCTION public.invalidate_patient_security_state() RETURNS TRIGGER
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF NEW.account_status IS DISTINCT FROM OLD.account_status
    OR NEW.password_hash IS DISTINCT FROM OLD.password_hash
    OR NEW.email IS DISTINCT FROM OLD.email THEN
    NEW.security_version := OLD.security_version + 1;
  END IF;
  IF NEW.email IS DISTINCT FROM OLD.email AND NEW.account_status IS DISTINCT FROM 'deleted' THEN
    NEW.email_verified_at := NULL;
    NEW.account_status := 'unverified';
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION public.erasure_enabled() RETURNS BOOLEAN
LANGUAGE sql STABLE SET search_path = pg_catalog, public AS $$
  SELECT EXISTS (SELECT 1 FROM public.deletion_demo_policy WHERE mode = 'owner_decided_demo' AND approved = FALSE)
$$;
CREATE FUNCTION public.erasure_grace() RETURNS INTERVAL
LANGUAGE sql STABLE SET search_path = pg_catalog, public AS $$
  SELECT make_interval(days => grace_days) FROM public.deletion_demo_policy
$$;
CREATE FUNCTION public.patient_has_legal_hold(p_patient UUID) RETURNS BOOLEAN
LANGUAGE sql STABLE SET search_path = pg_catalog, public AS $$
  SELECT EXISTS (SELECT 1 FROM public.patient_legal_holds WHERE patient_id = p_patient AND released_at IS NULL)
$$;

-- Erases one document's derived and original-linked rows, then the document row. File removal is done by the caller first.
CREATE FUNCTION public.erase_document_rows(p_doc UUID, p_patient UUID) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE n INTEGER; counts JSONB := '{}'::jsonb; ids UUID[]; deleted TIMESTAMPTZ;
BEGIN
  PERFORM set_config('hw.erasure_in_progress', 'on', true);
  SELECT deleted_at INTO deleted FROM public.medical_documents WHERE id = p_doc AND patient_id = p_patient;
  SELECT coalesce(array_agg(DISTINCT i), '{}') INTO ids FROM (
    SELECT interaction_id AS i FROM public.rag_interaction_sources WHERE document_id = p_doc AND patient_id = p_patient
    UNION SELECT interaction_id FROM public.rag_answer_evidence WHERE document_id = p_doc AND patient_id = p_patient) s;
  DELETE FROM public.rag_answer_evidence WHERE patient_id = p_patient AND (interaction_id = ANY(ids) OR document_id = p_doc);
  GET DIAGNOSTICS n = ROW_COUNT; counts := counts || jsonb_build_object('rag_answer_evidence', n);
  DELETE FROM public.rag_interaction_sources WHERE patient_id = p_patient AND (interaction_id = ANY(ids) OR document_id = p_doc);
  GET DIAGNOSTICS n = ROW_COUNT; counts := counts || jsonb_build_object('rag_interaction_sources', n);
  DELETE FROM public.rag_interactions WHERE patient_id = p_patient AND id = ANY(ids);
  GET DIAGNOSTICS n = ROW_COUNT; counts := counts || jsonb_build_object('rag_interactions', n);
  DELETE FROM public.rag_chunk_embeddings WHERE document_id = p_doc AND patient_id = p_patient;
  GET DIAGNOSTICS n = ROW_COUNT; counts := counts || jsonb_build_object('rag_chunk_embeddings', n);
  DELETE FROM public.medical_document_chunks WHERE document_id = p_doc AND patient_id = p_patient;
  GET DIAGNOSTICS n = ROW_COUNT; counts := counts || jsonb_build_object('medical_document_chunks', n);
  DELETE FROM public.guardian_rule_results WHERE document_id = p_doc AND patient_id = p_patient;
  DELETE FROM public.guardian_medical_items WHERE document_id = p_doc AND patient_id = p_patient;
  DELETE FROM public.guardian_routine_sources WHERE document_id = p_doc AND patient_id = p_patient;
  DELETE FROM public.guardian_notification_events WHERE document_id = p_doc AND patient_id = p_patient;
  DELETE FROM public.serious_finding_evaluations WHERE document_id = p_doc AND patient_id = p_patient;
  GET DIAGNOSTICS n = ROW_COUNT; counts := counts || jsonb_build_object('serious_finding_evaluations', n);
  DELETE FROM public.ai_report_summaries WHERE document_id = p_doc AND patient_id = p_patient;
  GET DIAGNOSTICS n = ROW_COUNT; counts := counts || jsonb_build_object('ai_report_summaries', n);
  DELETE FROM public.medical_summary_jobs WHERE document_id = p_doc AND patient_id = p_patient;
  GET DIAGNOSTICS n = ROW_COUNT; counts := counts || jsonb_build_object('medical_summary_jobs', n);
  DELETE FROM public.summary_source_snapshots WHERE document_id = p_doc AND patient_id = p_patient;
  GET DIAGNOSTICS n = ROW_COUNT; counts := counts || jsonb_build_object('summary_source_snapshots', n);
  DELETE FROM public.extracted_medical_text WHERE document_id = p_doc AND patient_id = p_patient;
  GET DIAGNOSTICS n = ROW_COUNT; counts := counts || jsonb_build_object('extracted_medical_text', n);
  DELETE FROM public.document_processing_results WHERE document_id = p_doc AND patient_id = p_patient;
  DELETE FROM public.document_processing_jobs WHERE document_id = p_doc AND patient_id = p_patient;
  DELETE FROM public.sharing_grant_documents WHERE document_id = p_doc AND patient_id = p_patient;
  DELETE FROM public.document_access_events WHERE document_id = p_doc AND patient_id = p_patient;
  DELETE FROM public.summary_history_requests WHERE patient_id = p_patient AND manifest::text LIKE '%' || p_doc::text || '%';
  GET DIAGNOSTICS n = ROW_COUNT; counts := counts || jsonb_build_object('summary_history_requests', n);
  DELETE FROM public.medical_documents WHERE id = p_doc AND patient_id = p_patient;
  GET DIAGNOSTICS n = ROW_COUNT; counts := counts || jsonb_build_object('medical_documents', n);
  INSERT INTO public.erasure_log(kind, patient_id, document_id, original_deleted_at, row_counts) VALUES ('document', p_patient, p_doc, deleted, counts);
  PERFORM set_config('hw.erasure_in_progress', 'off', true);
  RETURN counts;
END;
$$;

-- Erases everything personal about an account except audit-style rows that hold no personal data, then tombstones the profile.
CREATE FUNCTION public.erase_patient_rows(p_patient UUID) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE d UUID; n INTEGER; counts JSONB := '{}'::jsonb; docs INTEGER := 0; requested TIMESTAMPTZ;
BEGIN
  PERFORM set_config('hw.erasure_in_progress', 'on', true);
  FOR d IN SELECT id FROM public.medical_documents WHERE patient_id = p_patient LOOP
    PERFORM public.erase_document_rows(d, p_patient); docs := docs + 1;
    PERFORM set_config('hw.erasure_in_progress', 'on', true);
  END LOOP;
  counts := counts || jsonb_build_object('documents', docs);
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

-- Step 1 for a document. Returns the file location only when erasure is allowed now; otherwise no row.
-- The patient row is locked so a legal hold cannot be placed between this check and the erase.
CREATE FUNCTION public.claim_document_erasure(p_doc UUID, p_patient UUID) RETURNS TABLE (s3_bucket TEXT, s3_object_key TEXT)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  IF NOT public.erasure_enabled() THEN
    RAISE EXCEPTION 'erasure is off: the owner-decided demo policy is not switched on' USING ERRCODE = '55000';
  END IF;
  PERFORM 1 FROM public.patients WHERE id = p_patient FOR SHARE;
  IF public.patient_has_legal_hold(p_patient) THEN RETURN; END IF;
  RETURN QUERY SELECT d.s3_bucket, d.s3_object_key FROM public.medical_documents d
    WHERE d.id = p_doc AND d.patient_id = p_patient AND d.access_state = 'deleted'
      AND d.deleted_at + public.erasure_grace() <= clock_timestamp() FOR UPDATE;
END;
$$;
-- Step 3 for a document: repeats the checks, then erases. Returns false when something changed since the claim.
CREATE FUNCTION public.erase_claimed_document(p_doc UUID, p_patient UUID) RETURNS BOOLEAN
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.claim_document_erasure(p_doc, p_patient)) THEN RETURN FALSE; END IF;
  PERFORM public.erase_document_rows(p_doc, p_patient);
  RETURN TRUE;
END;
$$;

-- Step 1 for an account: all of its file locations, only when the account may be erased now.
CREATE FUNCTION public.claim_account_erasure(p_patient UUID) RETURNS TABLE (document_id UUID, s3_bucket TEXT, s3_object_key TEXT)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  IF NOT public.erasure_enabled() THEN
    RAISE EXCEPTION 'erasure is off: the owner-decided demo policy is not switched on' USING ERRCODE = '55000';
  END IF;
  PERFORM 1 FROM public.patients WHERE id = p_patient FOR SHARE;
  IF public.patient_has_legal_hold(p_patient) THEN RETURN; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.patients p JOIN public.patient_deletion_requests r ON r.patient_id = p.id
    WHERE p.id = p_patient AND p.account_status IN ('deletion_pending', 'deletion_restricted') AND r.state <> 'erased'
      AND r.requested_at + public.erasure_grace() <= clock_timestamp()) THEN RETURN; END IF;
  RETURN QUERY SELECT d.id, d.s3_bucket, d.s3_object_key FROM public.medical_documents d WHERE d.patient_id = p_patient ORDER BY d.id FOR UPDATE;
END;
$$;
CREATE FUNCTION public.erase_claimed_account(p_patient UUID) RETURNS BOOLEAN
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  IF NOT public.erasure_enabled() THEN
    RAISE EXCEPTION 'erasure is off: the owner-decided demo policy is not switched on' USING ERRCODE = '55000';
  END IF;
  PERFORM 1 FROM public.patients WHERE id = p_patient FOR UPDATE;
  IF public.patient_has_legal_hold(p_patient) THEN RETURN FALSE; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.patients p JOIN public.patient_deletion_requests r ON r.patient_id = p.id
    WHERE p.id = p_patient AND p.account_status IN ('deletion_pending', 'deletion_restricted') AND r.state <> 'erased'
      AND r.requested_at + public.erasure_grace() <= clock_timestamp()) THEN RETURN FALSE; END IF;
  PERFORM public.erase_patient_rows(p_patient);
  RETURN TRUE;
END;
$$;

-- Work list for the erasure worker: accounts first, then single deleted documents of accounts that are not themselves being erased.
CREATE FUNCTION public.list_erasure_candidates(p_limit INTEGER) RETURNS TABLE (kind TEXT, patient_id UUID, document_id UUID)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  IF NOT public.erasure_enabled() THEN
    RAISE EXCEPTION 'erasure is off: the owner-decided demo policy is not switched on' USING ERRCODE = '55000';
  END IF;
  RETURN QUERY
  (SELECT 'account'::TEXT, p.id, NULL::UUID FROM public.patients p JOIN public.patient_deletion_requests r ON r.patient_id = p.id
    WHERE p.account_status IN ('deletion_pending', 'deletion_restricted') AND r.state <> 'erased'
      AND r.requested_at + public.erasure_grace() <= clock_timestamp() AND NOT public.patient_has_legal_hold(p.id)
    ORDER BY r.requested_at LIMIT p_limit)
  UNION ALL
  (SELECT 'document'::TEXT, d.patient_id, d.id FROM public.medical_documents d
    WHERE d.access_state = 'deleted' AND d.deleted_at + public.erasure_grace() <= clock_timestamp()
      AND NOT public.patient_has_legal_hold(d.patient_id)
      AND NOT EXISTS (SELECT 1 FROM public.patient_deletion_requests r WHERE r.patient_id = d.patient_id AND r.state <> 'erased')
    ORDER BY d.deleted_at LIMIT p_limit);
END;
$$;

-- Legal hold: the patient row is locked so placement and erasure cannot interleave.
CREATE FUNCTION public.place_legal_hold(p_patient UUID, p_reason TEXT, p_reference TEXT, p_admin UUID) RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE hold UUID;
BEGIN
  PERFORM 1 FROM public.patients WHERE id = p_patient AND account_status <> 'deleted' FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  INSERT INTO public.patient_legal_holds(patient_id, reason_code, reference, placed_by_admin_id)
    VALUES (p_patient, p_reason, p_reference, p_admin) RETURNING id INTO hold;
  RETURN hold;
END;
$$;
CREATE FUNCTION public.release_legal_hold(p_hold UUID, p_admin UUID) RETURNS BOOLEAN
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE who UUID;
BEGIN
  SELECT patient_id INTO who FROM public.patient_legal_holds WHERE id = p_hold AND released_at IS NULL;
  IF who IS NULL THEN RETURN FALSE; END IF;
  PERFORM 1 FROM public.patients WHERE id = who FOR UPDATE;
  UPDATE public.patient_legal_holds SET released_at = clock_timestamp(), released_by_admin_id = p_admin WHERE id = p_hold AND released_at IS NULL;
  RETURN FOUND;
END;
$$;

INSERT INTO public.admin_role_permissions(role_name, permission)
SELECT r.name, p.permission FROM public.admin_roles r
CROSS JOIN (VALUES ('admin.legal_holds.read'), ('admin.legal_holds.manage')) AS p(permission);

REVOKE ALL ON TABLE public.deletion_demo_policy, public.erasure_log FROM PUBLIC, health_wallet_app;
GRANT SELECT ON TABLE public.deletion_demo_policy, public.erasure_log TO health_wallet_app;
REVOKE ALL ON FUNCTION public.erasure_bypass(), public.erasure_enabled(), public.erasure_grace(), public.patient_has_legal_hold(UUID),
  public.erase_document_rows(UUID, UUID), public.erase_patient_rows(UUID), public.claim_document_erasure(UUID, UUID),
  public.erase_claimed_document(UUID, UUID), public.claim_account_erasure(UUID), public.erase_claimed_account(UUID),
  public.list_erasure_candidates(INTEGER), public.place_legal_hold(UUID, TEXT, TEXT, UUID), public.release_legal_hold(UUID, UUID) FROM PUBLIC;
-- erase_document_rows and erase_patient_rows are internal: only the owner-run wrappers below may call them.
GRANT EXECUTE ON FUNCTION public.erasure_bypass(), public.erasure_enabled(), public.erasure_grace(), public.patient_has_legal_hold(UUID),
  public.claim_document_erasure(UUID, UUID), public.erase_claimed_document(UUID, UUID), public.claim_account_erasure(UUID),
  public.erase_claimed_account(UUID), public.list_erasure_candidates(INTEGER), public.place_legal_hold(UUID, TEXT, TEXT, UUID),
  public.release_legal_hold(UUID, UUID) TO health_wallet_app;
