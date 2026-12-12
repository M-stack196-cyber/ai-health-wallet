# Phase 8, Task 4: migration and rollback rehearsal (0028 to 0034) and AWS deployment sequence

Date 2026-12-12. Everything was run on **disposable local databases** (PostgreSQL 16 with pgvector, synthetic data). No migration was run against the development database, any staging or the AWS database. Test: `npm run prod8:test`, test P8-05; log `docs/evidence/PHASE8_prod8_run14_20261212.txt` (and earlier runs listed below). This file replaces the "not rehearsed" warning in `PHASE_7_MIGRATIONS_AND_ROLLBACK.md` for 0028 to 0033; migration 0034 is new in Phase 8.

## 1. The migrations
| No. | Purpose | Added in |
|---|---|---|
| 0028 | allergies, family history, content-free audit; erasure function replaced | Phase 7 |
| 0029 | sharing mode and consent flags, scope immutability, doctor clinical-context function | Phase 7 |
| 0030 | indexing ledger `document_index_status` | Phase 7 |
| 0031 | category suggestions | Phase 7 |
| 0032 | admin metadata views for indexing and summary jobs | Phase 7 |
| 0033 | `doctor_current_documents(session)`: one-statement scope (scalability) | Phase 8 |
| 0034 | `ops_queue_metrics()`: counts and ages only, for the worker log | Phase 8 |

Rollback files (executable SQL, one per migration, reviewed and rehearsed): `backend/rollback/0028_down.sql` to `0034_down.sql`. They are **not** in `backend/migrations/` so the migration runner never applies them.

## 2. Which schema is "the existing deployed revision"?
The AWS database could not be inspected (and must not be touched). The only evidence is `docs/R9_HANDOVER_REPORT.md` (23 migrations) and `docs/R10_AWS_LIVE_VERIFICATION_AND_HANDOVER.md` (live on 2026-11-25). So the rehearsal **assumes revision 0023**. Migrations 0024 to 0027 (erasure, support access, unified digest, Ollama embedding model) were added to the repository on 2026-12-10 and were probably **not** deployed. **Owner action:** run `npm run db:status` against production (read-only) and tell me the real last applied number; if it is not 0023 or 0027 the rehearsal below must be repeated from that revision.

## 3. What was rehearsed (P8-05, all passed)
1. **Clean install** of all 34 migrations in order: done by every suite (`core7`, `prod8` and 17 others assert 34 files and apply them).
2. **Upgrade from 0023:** database built with migrations 0001 to 0023; synthetic data loaded (40 patients, 6,000 documents, 40 grants, 600 grant-document rows, 120,000 share events); then 0024 to 0034 applied one by one, each in its own transaction with `lock_timeout 3 s` and `statement_timeout 30 s` (the migration runner's limits).
3. **Data preserved:** a checksum and row count of the four main tables (patients, documents, grants, grant documents) is identical before and after, on the old columns. Old grants become `restricted` with both clinical flags `false` and `eligible_count_at_grant` empty. Nothing is shared more widely than before.
4. **Constraints:** a bogus `mode`, a bogus event name and any change of a grant's scope after creation are all refused by the database. Invalid indexes: none.
5. **Indexes:** the two new list indexes exist and are valid.
6. **Patient isolation in the upgraded database**, as the application role: no rows without a patient setting; a patient can write only her own row; another patient's setting shows 0 rows; writing for someone else is refused by row-level security.
7. **Rollback rehearsal:** 0034 down to 0028 down, each its own transaction. Afterwards the four data tables are unchanged and the **whole schema signature** (every table, column with type and default, constraint definition, function body hash, index, trigger) is **identical** to the schema just before 0028, including the restored 0026 version of `erase_patient_rows`.
8. **Forward again:** 0028 to 0034 apply cleanly after the rollback.

Timings in the upgrade test (milliseconds, slow laptop, 6,000 documents and 120,000 events): 0028 1141, 0029 66, 0030 199, 0031 199, 0032 110, 0033 10, 0034 11. Rollback: 0034 20, 0033 15, 0032 11, 0031 11, 0030 11, 0029 43, 0028 12.

First-run failures kept: `PHASE8_prod8_run4_migration_rehearsal_first_20261212.txt` (test fixture used an invalid document hash), runs 5 to 7 (test queries: aggregate function, expected error text, comparison point), run 8 first all-pass. All four were mistakes in the new test, not in the migrations.

## 4. Locking and operational risk (read from the SQL and measured above)
| Statement | Lock on an existing table | Risk |
|---|---|---|
| 0029 `ALTER TABLE doctor_sharing_grants ADD COLUMN ... DEFAULT <constant>` x4 | brief ACCESS EXCLUSIVE; no table rewrite in PostgreSQL 16 (constant defaults) | Very low. Grants are few. |
| 0029 `CREATE TRIGGER` on doctor_sharing_grants | brief SHARE ROW EXCLUSIVE | Very low |
| 0029 `DROP/ADD CONSTRAINT doctor_share_events_event_check` | ACCESS EXCLUSIVE **while the new CHECK scans the whole table** | **The one real risk.** Measured 66 ms for the whole migration with 120,000 rows. If production has millions of events the scan could pass the 3 s lock limit; the runner would then roll back cleanly and nothing breaks. Mitigation: run in a quiet period; check `SELECT count(*) FROM doctor_share_events` first. |
| 0032 `CREATE INDEX` on `medical_summary_jobs` | blocks writes for the build time (it cannot be CONCURRENTLY inside a transaction) | Low. Table is small. |
| 0028, 0030, 0031, 0033, 0034 | none on existing tables (new tables, new functions; `CREATE OR REPLACE` of `erase_patient_rows`) | None |
Also: every migration is one transaction, so a failure leaves the previous state. The runner takes an advisory lock so two runs cannot overlap.

## 5. Safe deployment sequence for the existing AWS environment (**not executed; needs the owner's go-ahead**)
1. **Freeze** deploys. Tell the owner the plan and wait for "go".
2. **Backup first and prove it:** run `/usr/local/bin/hw-pg-backup.sh` (nightly cron exists per R10), then restore that dump into a **separate scratch database** and compare row counts of patients, documents and grants. Keep the dump for 7 days at least.
3. **Read-only checks on production:** `npm run db:status` (applied versions); count of `doctor_share_events`; free disk.
4. **Deploy the new API and worker images first, with the flags off** (`RAG_INDEX_STATUS` unset). New code tolerates the old schema for the new routes (clinical routes return an error until 0028; `indexing-status` falls back; metrics returns null). Sharing in full mode needs 0029 to exist, so do step 5 before using any new patient screens.
5. **Run `npm run db:migrate`** (applies only what is missing, in order, each in a transaction).
6. **Smoke tests** (section 7 of `PHASE_8_AWS_DEPLOYMENT_PLAN.md`).
7. **Only then** turn on `RAG_INDEX_STATUS=true` for the worker, and watch the `metrics` log line for one hour.

## 6. Rollback plan (if a smoke test fails)
* **Code only problem (most likely):** redeploy the previous images. Migrations are additive, so the old code runs on the new schema (the old code does not use the new columns; `doctor_current_documents` and new tables are simply unused). **No SQL rollback is needed.**
* **A migration failed halfway:** the runner already rolled that migration back. Fix and re-run.
* **A schema rollback is really needed** (rare): first deploy the previous images (they no longer call the new functions), then as the migrator role run `backend/rollback/0034_down.sql` down to the migration you need, in descending order. Rolling back 0028 deletes patient allergy and family-history data entered since the deploy; rolling back 0030/0031 deletes ledger and suggestion rows only. Take a fresh backup first.
* **Data disaster:** restore the verified dump from step 2 into a new database, point the app at it, and investigate.

## 7. Not done
A rehearsal against the **real** production database version and extensions. R10 describes it as a PostgreSQL + pgvector **container** (`hw-prod-postgres`) on the EC2 host, while the staging compose file assumes RDS; the exact PostgreSQL and pgvector versions are not recorded in the repository. Also not done: a test with production-sized `doctor_share_events`. Needs the owner's authorization and a restored copy of a production backup.
