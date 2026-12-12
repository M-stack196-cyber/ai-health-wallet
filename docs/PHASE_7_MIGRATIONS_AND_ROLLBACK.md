# Phase 7 migrations and rollback plan (0028 to 0032)

Status: written 2026-12-12. All five migrations are **additive** and were run only on **disposable local databases**. None was applied to the development database, to staging or to production. Applying them there needs the owner's go-ahead (see "How to apply" below).

Numbering note: the Phase 6 design note `MIGRATION_0028_INDEXING_STATUS_DESIGN.md` planned the indexing table as 0028. That number was taken by the clinical profile. The indexing table is now **0030**. The next free number after Phase 7 is **0033**.

## What each migration does

| No. | File | What it adds | Touches existing data? |
|---|---|---|---|
| 0028 | `0028_patient_clinical_profile.sql` | Tables `patient_allergies`, `patient_family_history`, `patient_clinical_events`; row-level security; limit and immutability trigger; replaces function `erase_patient_rows()` (0026 body plus 3 DELETE lines) | No rows changed |
| 0029 | `0029_sharing_mode_clinical_consent.sql` | 4 columns on `doctor_sharing_grants` (`mode`, `include_allergies`, `include_family_history`, `eligible_count_at_grant`); trigger `doctor_grant_scope_immutable`; adds event name `clinical_context`; function `doctor_clinical_context(text)` | Existing grants become `mode='restricted'` with both flags `false` (the safe default) |
| 0030 | `0030_document_index_status.sql` | Table `document_index_status` (indexing ledger) | No |
| 0031 | `0031_document_category_suggestions.sql` | Table `document_category_suggestions` | No |
| 0032 | `0032_admin_ai_status_views.sql` | Views `admin_index_status`, `admin_summary_job_status`; 2 indexes; 2 admin permissions | Adds permission rows only |

Nothing is backfilled. The indexing ledger starts empty and fills only when the worker runs with `RAG_INDEX_STATUS=true`. Without that flag the production worker behaves exactly as before.

## Rollback (run in reverse order, as the database owner, never as `health_wallet_app`)

Rollback of a migration that already holds patient data **destroys that data**. Take a backup first. Rollback is for a failed rollout, not for routine use.

### Undo 0032
```sql
DELETE FROM public.admin_role_permissions WHERE permission IN ('admin.indexing.read','admin.summary_jobs.read');
DROP VIEW IF EXISTS public.admin_index_status, public.admin_summary_job_status;
DROP INDEX IF EXISTS public.medical_summary_jobs_admin_list_idx;
DROP INDEX IF EXISTS public.document_index_status_admin_list_idx;  -- goes with 0030 if 0030 is dropped first
```

### Undo 0031
```sql
DROP TABLE IF EXISTS public.document_category_suggestions;
```
Confirmed document categories are stored on `medical_documents`, not in this table, so they are not lost.

### Undo 0030
```sql
DROP TABLE IF EXISTS public.document_index_status;
```
Real embeddings are in a different table and are not touched. The indexer works without the ledger (the flag is off by default; `GET /documents/:id/indexing-status` falls back when the table is absent).

### Undo 0029
```sql
DROP FUNCTION IF EXISTS public.doctor_clinical_context(TEXT);
DROP TRIGGER IF EXISTS doctor_grant_scope_immutable ON public.doctor_sharing_grants;
DROP FUNCTION IF EXISTS public.guard_grant_scope_immutable();
DELETE FROM public.doctor_share_events WHERE event = 'clinical_context';
ALTER TABLE public.doctor_share_events DROP CONSTRAINT doctor_share_events_event_check;
ALTER TABLE public.doctor_share_events ADD CONSTRAINT doctor_share_events_event_check
  CHECK (event IN ('created','opened','otp_requested','otp_verified','otp_failed','authorized','denied','download','revoked','expiry_denied'));
ALTER TABLE public.doctor_sharing_grants
  DROP COLUMN mode, DROP COLUMN include_allergies, DROP COLUMN include_family_history, DROP COLUMN eligible_count_at_grant;
```
Warning: dropping `mode` turns every "full" grant into an ordinary grant with its snapshot list of documents. The snapshot list is kept (it is in `sharing_grant_documents`), so a full grant keeps exactly the documents it already covered. The restored event list is the original from `0011_doctor_sharing.sql` (checked: it equals the 0029 list without `clinical_context`).

### Undo 0028
1. Put back the 0026 body of the erasure function first. Re-run the single `CREATE OR REPLACE FUNCTION public.erase_patient_rows(...)` statement found in `backend/migrations/0026_unified_digest.sql` (lines 145 to 197). Do this **before** dropping the tables, otherwise erasure would fail on missing tables.
2. Then:
```sql
DROP TABLE IF EXISTS public.patient_clinical_events;
DROP TABLE IF EXISTS public.patient_allergies;
DROP TABLE IF EXISTS public.patient_family_history;
DROP FUNCTION IF EXISTS public.guard_patient_clinical_row();
DROP FUNCTION IF EXISTS public.guard_patient_clinical_event();
```
(Triggers go away with their tables. Function names checked against the 0028 file.)

## How the rollback was checked

The rollback SQL above was **written, not executed** in Phase 7. What was executed: every migration applies cleanly from an empty disposable database in the order 0001 to 0032 (all suites assert 32 migrations). A rollback rehearsal on a disposable database is listed as a remaining item in `PHASE_7_CLOSURE_REPORT.md`.

## How to apply (owner decision, not done in Phase 7)

1. Back up the target database.
2. `npm run db:migrate` from `backend/` against the target (this applies only the migrations not yet recorded).
3. Leave `RAG_INDEX_STATUS` unset until the ledger table exists; then set it to `true` for the production worker only when the owner decides.
4. No production default (embedding model, flags, sharing mode) changes in these migrations. New grants default to `restricted` with no clinical data.
