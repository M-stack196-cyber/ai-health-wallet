# Phase 8, Task 11: operations and monitoring

Date 2026-12-12. Implemented and tested locally (P8-07 in `prod8:test`). Thresholds are **engineering defaults chosen by me, not approved values**. Nothing was deployed.

## What exists now
| Item | Where | What it gives |
|---|---|---|
| Liveness | `GET /api/v1/health` (existing) | process is up |
| Readiness | `GET /api/v1/health/ready` (new, no login, `Cache-Control: no-store`) | `{success, database, schema, ai}`; 200 only if the database answers, migrations are current and AI is not `unavailable`. `ai` is `ready`, `warming`, `unavailable` or `not_configured`. Uses `public.admin_migration_history()` because the app role cannot read `schema_migrations`. |
| AI service health | Python `/health` (token protected, internal) | `ready`, `warm`, `busy`, `queued`, `queue_depth`, model names |
| Queue metrics | SQL function `public.ops_queue_metrics()` (migration 0034) | counts and ages only for documents, summary jobs, index ledger, security emails, digest deliveries, guardian jobs |
| Metrics log line | Production worker writes one JSON `metrics` event every 60 s with the counts and the alert names that currently fire | no document text, no patient id, no addresses |

## Alert rules (names come from `backend/src/ops/metrics.ts`)
| Alert | Meaning | Default threshold (engineering default) | Suggested action |
|---|---|---|---|
| `documents_stuck_processing` | a document has been processing too long | oldest > 900 s | check OCR/validator worker |
| `summary_jobs_waiting_too_long` | summary queue not moving | oldest waiting > 1800 s | check summary worker and AI service |
| `indexing_overdue` | ledger rows past their retry time | more than 10 overdue | check AI service, `/health.warm` |
| `indexing_failed_documents` | documents at state `failed` | any | read failure counts in the admin status view |
| `summary_jobs_failed` | summary jobs failed | any | admin status view |
| `guardian_delivery_failed` | digest/notice delivery permanently failed | any permanent failure | check email provider |
| `security_email_failed` | OTP/security mail permanently failed | any permanent failure | check email provider; patients cannot log in without OTP |
| `metrics_unavailable` | the metric query itself failed | any | database problem |

## Suggested CloudWatch set-up (not created; needs owner)
1. Container log group for `hw-prod-worker` and `hw-prod-api`.
2. Metric filter on `"event":"metrics"` with the alert array not empty -> alarm.
3. Alarm on the readiness URL (Route 53 health check or a 1-minute synthetic) returning 503 for 3 minutes.
4. EC2 disk, memory and CPU alarms; Postgres container health; backup script exit code (nightly `/usr/local/bin/hw-pg-backup.sh`).
5. Notification target: owner's email/SNS topic (owner decision).

## Privacy rules for logs
No raw medical text, OTP, token, email address or full error message from parsers. Error objects are logged as code or class only. The scan in P8-08 checks the files changed in Phase 8; the same check should run against real container logs after any deployment.

## Not done
No dashboards, no real alarms, no log shipping (needs AWS). Alert thresholds were not tuned on real traffic.
