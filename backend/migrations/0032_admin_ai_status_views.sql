-- Phase 7 (independent engineering work, M13 operations monitoring). Read-only admin visibility of AI indexing and summary-job state.
-- Two views expose METADATA ONLY (ids, state, counters, fixed error codes, times). They are the only way the admin code reaches these tables:
-- the underlying tables hold summary input and document ids, so the admin API role gets SELECT on the views and nothing else.
-- Additive. Rollback: docs/PHASE_7_MIGRATIONS_AND_ROLLBACK.md.
CREATE VIEW public.admin_index_status AS
  SELECT document_id AS id, patient_id, model_key, state, attempts, last_error_code, next_attempt_at, created_at, updated_at, indexed_at
  FROM public.document_index_status;
CREATE VIEW public.admin_summary_job_status AS
  SELECT id, patient_id, state, attempt_count, max_attempts, last_error_code, next_attempt_at, created_at, started_at, finished_at
  FROM public.medical_summary_jobs;
REVOKE ALL ON public.admin_index_status, public.admin_summary_job_status FROM PUBLIC, health_wallet_app;
GRANT SELECT ON public.admin_index_status, public.admin_summary_job_status TO health_wallet_app;
CREATE INDEX medical_summary_jobs_admin_list_idx ON public.medical_summary_jobs(created_at DESC, id DESC);
CREATE INDEX document_index_status_admin_list_idx ON public.document_index_status(created_at DESC, document_id DESC);
INSERT INTO public.admin_role_permissions(role_name,permission)
SELECT r.name,p.permission FROM public.admin_roles r
CROSS JOIN (VALUES('admin.indexing.read'),('admin.summary_jobs.read')) AS p(permission);
