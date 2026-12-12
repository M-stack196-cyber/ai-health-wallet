-- Rollback of 0034. Deploy code that does not call the function first (the worker tolerates its absence).
DROP FUNCTION IF EXISTS public.ops_queue_metrics();
