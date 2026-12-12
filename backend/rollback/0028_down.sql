-- Rollback of 0028. First restore the 0026 erasure function (body copied from 0026_unified_digest.sql lines 145-197), then drop the tables.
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
DROP TABLE IF EXISTS public.patient_clinical_events;
DROP TABLE IF EXISTS public.patient_allergies;
DROP TABLE IF EXISTS public.patient_family_history;
DROP FUNCTION IF EXISTS public.guard_patient_clinical_row();
DROP FUNCTION IF EXISTS public.guard_patient_clinical_event();
