-- Phase 8 (operational observability). Additive. Rollback: backend/rollback/0034_down.sql.
-- One function returns COUNTS AND AGES ONLY for the background queues: no ids, no patient data, no text.
-- SECURITY DEFINER so the worker can count rows that row-level security hides from an unscoped session. Read-only. The worker prints the result as one log line.
CREATE FUNCTION public.ops_queue_metrics() RETURNS JSONB
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
 SELECT jsonb_build_object(
  'documents', (SELECT COALESCE(jsonb_object_agg(processing_status,n),'{}'::jsonb) FROM (SELECT processing_status,count(*)::int n FROM public.medical_documents WHERE access_state='active' GROUP BY 1) s),
  'documents_processing_oldest_seconds', (SELECT COALESCE(floor(extract(epoch FROM clock_timestamp()-min(uploaded_at)))::int,0) FROM public.medical_documents WHERE access_state='active' AND processing_status='processing'),
  'summary_jobs', (SELECT COALESCE(jsonb_object_agg(state,n),'{}'::jsonb) FROM (SELECT state,count(*)::int n FROM public.medical_summary_jobs GROUP BY 1) s),
  'summary_jobs_waiting_oldest_seconds', (SELECT COALESCE(floor(extract(epoch FROM clock_timestamp()-min(created_at)))::int,0) FROM public.medical_summary_jobs WHERE state IN ('pending','retry_wait')),
  'index_status', (SELECT COALESCE(jsonb_object_agg(state,n),'{}'::jsonb) FROM (SELECT state,count(*)::int n FROM public.document_index_status GROUP BY 1) s),
  'index_overdue', (SELECT count(*)::int FROM public.document_index_status WHERE state IN ('retry_scheduled','failed') AND next_attempt_at<=clock_timestamp()),
  'security_email', (SELECT COALESCE(jsonb_object_agg(state,n),'{}'::jsonb) FROM (SELECT state,count(*)::int n FROM public.patient_security_email_deliveries GROUP BY 1) s),
  'digest_deliveries', (SELECT COALESCE(jsonb_object_agg(state,n),'{}'::jsonb) FROM (SELECT state,count(*)::int n FROM public.health_digest_deliveries GROUP BY 1) s),
  'guardian_jobs', (SELECT COALESCE(jsonb_object_agg(state,n),'{}'::jsonb) FROM (SELECT state,count(*)::int n FROM public.guardian_medical_jobs GROUP BY 1) s)
 )
$$;
REVOKE ALL ON FUNCTION public.ops_queue_metrics() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ops_queue_metrics() TO health_wallet_app;
