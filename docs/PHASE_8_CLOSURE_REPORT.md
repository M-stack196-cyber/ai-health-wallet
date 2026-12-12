# Phase 8 closure report: backend and AI production readiness

Date 2026-12-12. Branch `patient-web-adapter`. Preserves commit `79a4406`. **Local tests do not prove production readiness.** No push, no deployment, no migration against the development or production database, no CFG approval, no patient data transmitted, no real patient documents indexed.

## 1. Decisions and amendments (deliverable 1)
D1, D2, D7 are recorded as development planning decisions, not formal approval. FR-064 and FR-066 amendment text (original and revised) and the consent wording, still PROPOSED and awaiting privacy review: `PHASE_8_DECISIONS_AMENDMENTS_AND_CONSENT_WORDING.md`.

## 2. Scalability (deliverable 2)
`PHASE_8_FULL_SHARING_SCALABILITY.md`. Grant creation 80 to 190 ms at 100/250/500 documents. The slow part was per-record security checks on the doctor side; migration 0033 made it one query (500 records: 542 ms down to 125 ms; timeline 827 to 171 ms). Safeguard is 500 (ceiling 1000), refused as a whole. Above 1,000 documents the history summary is slow (N+1, 2.4 s at 1,000, 5.6 s at 2,000): open.

## 3. Migration rehearsal (deliverable 3)
`PHASE_8_MIGRATION_REHEARSAL.md`: 0023 to 0034 with 6,000 documents, data preserved, constraints and indexes present, rollback to 0028 restores identical schema signature, forward again works. Only lock risk: 0029 CHECK re-add, protected by lock timeout.

## 4. Persistent indexing (deliverable 4)
P8-06: 60 documents, 3 patients, flag on, idempotent, isolated per patient, backfill, model key. Synthetic 137 ms/doc; real nomic 744 ms/doc (laptop). Flag stays off by default.

## 5. Hardening, failures, AI, guardian, security, operations (deliverables 5 to 10)
`PHASE_8_INTERMITTENT_FAILURES.md` (R5-06, R5-05, C7-07, C7-08, P4-11 explained and fixed on the test side; C7-10, P2-13, C8-01 open; P4-01, P5-01 probable environment; C4-05 unknown). `PHASE_8_AI_PRODUCTION_READINESS.md`. `PHASE_8_REQUIREMENT_INVENTORY_AND_GUARDIAN_STATUS.md`. `PHASE_8_SECURITY_AND_PRIVACY_ASSESSMENT.md`. `PHASE_8_OPERATIONS_AND_MONITORING.md`.

## 6. Remaining clinical and governance blockers (deliverable 13)
CFG-01 (model/provider), CFG-02, CFG-06 and CFG-07 (serious-finding thresholds), CFG-10 (clinical review of generated text), CFG-11 (guardian content), CFG-13, plus privacy approval of consent wording and the FR-064/066 amendments. Admin or developer editing is not approval.

## 7. Regression results (deliverable 12). All from `backend/` unless stated; logs in `docs/evidence/PHASE8_reg_*_20261212.txt`; the first-run logs are kept
| Command | Result |
|---|---|
| `npm run typecheck` | pass |
| `npm run prod8:test` | 8/8 |
| `npm run prod8:verifier:test` | 1/1 (21 cases inside) |
| `npm run core7:test` | 11/11 |
| `npm run phase2:guardian-documents:test` | 33/33 |
| `npm run documents:closure:test` | 25/25 |
| `npm run phase3:test` / `phase4:test` / `phase5:test` / `phase6:test` / `phase7:test` | 24/24, 140/140, 20/20, 27/27, 24/24 |
| `npm run phase9:test` | 52/52 |
| `npm run r2:test` / `r4:test` / `r5:test` / `r7:test` | 29/29, 14/14, 13/13, 12/12 |
| `npm run c5:test` | **first run 7/8 FAILED** (C5-07, 503, caused by my warm-up change); after the fix 8/8 (`PHASE8_reg_c5_rerun_after_warmup_fix_20261212.txt`) |
| `npm run c9:test` | 14/14 |
| `npm run identity:phase1:test` | 39/39 |
| `npm run summaries:jobs:test` | 88/88 |
| frontend contract suite `phase8` (previously unexecuted) | 9/9 after the migration-count assertion was corrected; the first run was 0/9 (stale count 27) and its log is kept |
| Python RAG tests (`ai-service`, `"$PHASE3_PYTHON" -m unittest tests_rag.test_rag tests_rag.test_ollama_embeddings`) | 31/31 after adding the regression test (chain run: 38 tests in a wider set, OK) |

**Not run:** `documents:stage-b:test`, `integration:stage-b` (need the Stage-B isolated environment and offline images; not attempted), phase2, phase3 to 7 identity runners other than listed, anything on AWS, anything with a real email provider, any real device. Because c5 was fixed after the chain, other suites were not re-run after that Python-only change; it touches only `ai-service/rag_service/app.py` (Python tests and c5 re-run pass).

## 8. Files
Added: migrations 0033, 0034; `backend/rollback/0028` to `0034`; `backend/src/ops/{readiness,metrics}.ts`; `backend/src/prod8/{prod8,verifier-probe}.test.ts`; seven `docs/PHASE_8_*.md`; `docs/evidence/PHASE8_*`.
Changed: `sharing/{repository,routes}.ts`, `app.ts`, `production-worker.ts`, `documents/integrity.ts`, `summaries/grounding.ts`, `admin/status-views.ts`, migration 0032 (not yet applied anywhere), `package.json`, `infrastructure/identity/run.mjs`, `ai-service/rag_service/{app,entry}.py`, `ai-service/tests_rag/test_rag.py`, migration-count assertions in about 20 test files, `frontend/tests/backend.contract.ts`, `PRODUCTION_HARDENING_BACKLOG.md`, `PRD_V2_MODULE_DELIVERY_TRACKER.md`.
Not committed: `*.bak` files and other uncommitted frontend work.

## 9. AWS plan (deliverable 14), backlog (15), tracker (16), checkpoint (17)
`PHASE_8_AWS_DEPLOYMENT_PLAN.md`; backlog section H10 in `PRODUCTION_HARDENING_BACKLOG.md`; tracker "Phase 8 evidence" section; local commit only.

## 10. What I need from the owner
Confirm deployed revision (read-only `npm run db:status` on the server), instance size, cap 500, AI option, and approve the proposed text through the proper channel.
