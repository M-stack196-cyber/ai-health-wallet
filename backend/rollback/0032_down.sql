DELETE FROM public.admin_role_permissions WHERE permission IN ('admin.indexing.read','admin.summary_jobs.read');
DROP VIEW IF EXISTS public.admin_index_status, public.admin_summary_job_status;
DROP INDEX IF EXISTS public.medical_summary_jobs_admin_list_idx;
DROP INDEX IF EXISTS public.document_index_status_admin_list_idx;
