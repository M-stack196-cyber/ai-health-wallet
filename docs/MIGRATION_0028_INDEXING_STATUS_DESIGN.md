# Migration 0028 design: persisted indexing status and backoff (DESIGN ONLY, NOT APPLIED)

> **Update (Phase 7, 2026-12-12):** this draft planned the indexing table as migration 0028. Number 0028 went to the clinical profile, so the table was built as **0030** (`document_index_status`). Where this draft differs from `0030_document_index_status.sql`, the migration file is correct.

Date: 2026-12-11. Next free number is 0028 (migrations 0001 to 0027 exist). Nothing here was run on any database. It needs the owner's review before a migration file is written.

## Why
Today (`backend/src/rag/indexer.ts`) backoff lives in memory: a worker restart forgets it and patients cannot see whether a document is "ready for questions". "Indexed" is derived by the query in `UNINDEXED_SQL`.

## Proposed table (additive)
```
public.document_index_status (
  document_id UUID NOT NULL, patient_id UUID NOT NULL, model_key TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('pending','indexing','indexed','failed','stale')),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 100),
  last_error_code TEXT CHECK (last_error_code IN ('PROVIDER_UNAVAILABLE','SOURCE_INVALID','TIMEOUT','OTHER')),  -- fixed list, never raw error text
  next_attempt_at TIMESTAMPTZ, lease_expires_at TIMESTAMPTZ,
  snapshot_id UUID, source_fingerprint TEXT, chunker_version TEXT,
  indexed_at TIMESTAMPTZ, updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (document_id, model_key),
  FOREIGN KEY (document_id, patient_id) REFERENCES public.medical_documents(id, patient_id)
)
```
- Row level security like `rag_chunk_embeddings` (patient scope setting `app.rag_patient_id`).
- `REVOKE ALL ... FROM PUBLIC`; `GRANT SELECT, INSERT, UPDATE` to `health_wallet_app`; no DELETE for the app role.
- Deletion and erasure: the erasure functions (`erase_document_rows`, `erase_patient_rows`, migration 0024 and later copies) must also delete these rows. That needs a replacement of those functions in the same migration, so it is the riskiest part and needs its own test.

## Worker behaviour
- Claim with `SELECT ... FOR UPDATE SKIP LOCKED` and a lease, so two workers never index the same document.
- Success: status row and vectors are written in the same transaction as now.
- Failure: a second small transaction records `attempts`, a fixed error code and `next_attempt_at = now + min(30s * 2^attempts, 1h)`. After 5 attempts the state stays `failed` until the document changes or an operator retries.
- Restart recovery: expired leases return to `pending`.
- Re-extraction: `summary_source_current` already makes old vectors stale; the worker sets `stale` then `pending`.

## API requirement (patient only)
`GET /api/v1/documents/:id/indexing-status` returns `{state, indexed_at}` only (no error codes shown to the patient beyond a friendly label). Patient token only, owner check, `Cache-Control: no-store`. Doctor and admin tokens do not work here.

## Frontend dependency (patient web and mobile)
A small badge on each document: "Ready for questions", "Preparing", "Needs retry". Polling every few seconds only while "Preparing". Needs design approval; not started (no frontend work in this phase).

## Rollback
The migration only adds a table. Rollback is `DROP TABLE public.document_index_status` plus restoring the previous erasure functions from migration 0026/0024. Run the existing erasure tests before and after. The indexer keeps working without the table (in-memory backoff) when the feature flag `RAG_INDEX_STATUS` is off.

## Tests to add before approval
Restart keeps backoff; two workers never double-index; deletion removes status; patient A cannot read patient B status; doctor and admin tokens are refused; status never shows raw errors.
