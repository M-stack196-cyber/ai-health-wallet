# Phase 8, Task 13: AWS preparation plan (plan only, nothing deployed or provisioned)

Date 2026-12-12. Source facts: `docs/R10_*` deployment record (2026-11-25), `infrastructure/staging/docker-compose.staging.yml`, Phase 8 migration rehearsal. Instance size, exact running revision and AWS account details were **not recorded** and are listed as owner questions in section 10. No AWS command was run.

## 1. Existing service inventory (as recorded for the live system)
EC2 in ap-southeast-2 (address recorded in R10), 8 containers: `hw-prod-postgres` (PostgreSQL + pgvector in a **container**, not RDS), API, web (nginx with TLS), production worker, OCR, summary service, RAG service, Gmail relay. Private S3 bucket for documents. Nightly Postgres dump by `/usr/local/bin/hw-pg-backup.sh`, 7-day retention. The staging compose file assumes RDS and per-service memory/CPU limits; the live system does not match it, so staging is not a rehearsal of live.

## 2. Target architecture for this release (no new chargeable service)
Same EC2, same containers. New code ships in the API, worker and RAG images; migrations 0024 to 0034 run once before the new API starts. No new AWS resource is required. Optional later: dedicated AI instance (section 8), RDS (not needed now).

## 3. Configuration changes (names only; values are the owner's)
| Variable | Default | Proposal for first deploy |
|---|---|---|
| `RAG_INDEX_STATUS` | off | **off** at first; turn on after smoke test, watch metrics for a day |
| `FULL_SHARE_MAX_DOCUMENTS` | 500 (ceiling 1000) | leave default |
| `RAG_QUEUE_DEPTH`, `RAG_QUEUE_WAIT_S` | 0, 30 | leave default until the real model is measured |
| `RAG_WARMUP` | on when a real model is configured | leave default |
| Guardian-notification module | not scheduled, config throws unless synthetic | leave off (CFG-11/06/07) |
Do not change embedding defaults or backfill real patient documents without owner approval.

## 4. Migrations
Files 0024 to 0034, additive. **Confirm the running revision first** with the read-only `npm run db:status` on the server (rehearsal assumed 0023 from R9). Results of the rehearsal and the one lock risk (0029 CHECK, protected by lock timeout) are in `PHASE_8_MIGRATION_REHEARSAL.md`. Rollback scripts are in `backend/rollback/` (0028 to 0034 down); they were rehearsed on a disposable database only.

## 5. Sequence
1. Owner confirms revision and instance size (section 10).
2. Take an extra manual dump with the backup script; copy it off the instance; verify it restores into a scratch container (do not skip).
3. Announce a short maintenance window; stop worker and API (keep Postgres).
4. Run migrations (one transaction per file as the runner does). Check `/health/ready` reports `schema: current` after API start.
5. Start new API, worker, RAG images; web unchanged.
6. Smoke tests (section 7). Keep `RAG_INDEX_STATUS` off.
7. After a clean day, optionally turn the ledger on.

## 6. Rollback
* Before step 5 finishes: stop, run rollback SQL in reverse order (0034 down to 0028; 0029 to 0027 shape verified by schema-signature equality in rehearsal), start the previous images.
* After patients created data using new tables (clinical profile, consent snapshots): rollback loses that data. The safe path is **restore the pre-migration dump only if no real patient has used the new features**; otherwise fix forward. Decide this before the window.
* Image rollback alone is safe: the old code ignores the new tables, except that 0029 widened an event CHECK list, and old code never writes the new events.

## 7. Smoke tests (after deploy; use a synthetic account only)
1. `GET /api/v1/health/ready` returns 200 with `schema: current`.
2. Register/login a synthetic patient with OTP mail delivery (real email provider).
3. Upload a synthetic PDF, wait for processing, see it listed.
4. Create a restricted share and a full share; doctor OTP path; doctor reads records; patient revokes; doctor gets 403/401 at once.
5. `GET /sharing/grants/:id/documents` pages correctly.
6. Admin status views load and show no document ids.
7. Worker log shows a `metrics` line every minute with no alerts.
8. Backup script runs and produces a restorable file.

## 8. Model resource requirements
See `PHASE_8_AI_PRODUCTION_READINESS.md` section 4. Minimum for the embedding model alone: 2 GB free RAM; for `qwen3:4b`: about 4 GB more plus CPU time (ESTIMATE). Do not install models on the live instance without checking free memory; the 8 containers already share it.

## 9. Cost estimates (ESTIMATES, assumptions stated)
Assumptions: on-demand Linux prices in ap-southeast-2, 730 h per month, no reserved discount, no data transfer, prices not checked online today.
| Item | Estimate per month |
|---|---|
| Current stack (instance size unknown) | owner to read from the AWS bill |
| Add a 4 vCPU / 16 GB CPU instance for embeddings | USD 150 to 200 |
| 8 vCPU / 32 GB for CPU generation | USD 300 to 400 |
| One 24 GB-GPU instance 24x7 | USD 1,000 to 1,400 |
| S3, backups, CloudWatch logs and 3 alarms | a few USD for synthetic pilot volumes |

## 10. Owner decisions and questions
1. Instance type and free memory now? Running migration revision (`npm run db:status`)?
2. Accept 500 as the first full-sharing safeguard, or choose another (policy decision, proposed text in the decisions document)?
3. Maintenance window and who watches the smoke tests?
4. Alarm destination (email/SNS).
5. AI option A, B, C or none for now (D is blocked).
6. Whether real patient data may be indexed on AWS at all before CFG items close.

## 11. Security verification before go-live (infrastructure; not done)
Security group review, TLS settings, S3 block-public-access and encryption, IAM least privilege, secret storage, backup encryption, log retention. All of these are **infrastructure-verification** items that local tests cannot prove.
