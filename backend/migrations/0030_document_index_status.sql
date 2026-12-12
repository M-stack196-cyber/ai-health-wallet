-- Phase 7 (independent engineering work, FR-066 / M08-023; replaces the "migration 0028" draft in docs/MIGRATION_0028_INDEXING_STATUS_DESIGN.md,
-- because 0028 and 0029 are now taken). Persisted indexing state, retry schedule and worker lease. Additive. Rollback: docs/PHASE_7_MIGRATIONS_AND_ROLLBACK.md.
-- The ledger never replaces the truth: "indexed" for a patient is still decided by the current embedding rows (rag_chunk_embeddings, UNINDEXED_SQL).
-- This table only records what the worker is doing and when it may try again. It holds no document content, only ids, a state and a fixed error code.
CREATE TABLE public.document_index_status (
  document_id UUID NOT NULL,
  patient_id UUID NOT NULL,
  model_key TEXT NOT NULL REFERENCES public.rag_embedding_models(model_key),
  dimensions INTEGER NOT NULL CHECK (dimensions BETWEEN 1 AND 4096),
  state TEXT NOT NULL CHECK (state IN ('pending','processing','indexed','retry_scheduled','failed','stale')),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 1000),
  last_error_code TEXT CHECK (last_error_code IS NULL OR last_error_code IN ('PROVIDER_UNAVAILABLE','SOURCE_INVALID','TIMEOUT','OTHER')),
  next_attempt_at TIMESTAMPTZ,
  lease_expires_at TIMESTAMPTZ,
  indexed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (document_id, model_key),
  -- Document erasure deletes the document row, which removes its ledger rows with it (no change to the erase functions is needed).
  FOREIGN KEY (document_id, patient_id) REFERENCES public.medical_documents(id, patient_id) ON DELETE CASCADE,
  CHECK ((state = 'processing') = (lease_expires_at IS NOT NULL))
);
CREATE INDEX document_index_status_due_idx ON public.document_index_status (state, next_attempt_at);
CREATE INDEX document_index_status_patient_idx ON public.document_index_status (patient_id, document_id);
REVOKE ALL ON TABLE public.document_index_status FROM PUBLIC, health_wallet_app;
GRANT SELECT, INSERT, UPDATE ON public.document_index_status TO health_wallet_app;
