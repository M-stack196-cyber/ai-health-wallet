-- Phase 8 (full-sharing scalability). Additive. Rollback: docs/PHASE_8_MIGRATION_REHEARSAL.md.
-- public.doctor_document_current(session, doc) re-checks the whole session once PER record, so one doctor request cost about 1.7 ms per record in the grant
-- (measured: 500 records = 0.9 s just to resolve the scope). This function returns the same permitted set in ONE statement with exactly the same conditions
-- (session live, grant live and not revoked, versions equal, patient active and verified, record active and owned by the patient).
-- doctor_document_current stays in place and is still used for the per-record re-check on single-record routes.
CREATE FUNCTION public.doctor_current_documents(session_hash TEXT) RETURNS TABLE(grant_id UUID, patient_id UUID, document_id UUID)
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
 SELECT g.id, g.patient_id, m.document_id
 FROM public.doctor_share_sessions s
 JOIN public.doctor_sharing_grants g ON (g.id,g.patient_id,g.doctor_email)=(s.grant_id,s.patient_id,s.doctor_email)
 JOIN public.patients p ON p.id=g.patient_id
 JOIN public.sharing_grant_documents m ON (m.grant_id,m.patient_id)=(g.id,g.patient_id)
 JOIN public.medical_documents d ON d.id=m.document_id AND d.patient_id=p.id
 WHERE s.token_hash=session_hash AND s.revoked_at IS NULL AND s.expires_at>clock_timestamp()
 AND g.revoked_at IS NULL AND g.expires_at>clock_timestamp() AND s.grant_version=g.authorization_version
 AND s.patient_security_version=p.security_version AND g.patient_security_version=p.security_version
 AND p.account_status='active' AND p.email_verified_at IS NOT NULL AND d.access_state='active'
 ORDER BY m.document_id
$$;
REVOKE ALL ON FUNCTION public.doctor_current_documents(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.doctor_current_documents(TEXT) TO health_wallet_app;
