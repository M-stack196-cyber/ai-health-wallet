-- Rollback of 0033. Deploy the previous application code FIRST (it no longer calls this function), then run this.
DROP FUNCTION IF EXISTS public.doctor_current_documents(TEXT);
