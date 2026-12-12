# Phase 7 closure report: core backend completion and original proposal alignment

Date: 2026-12-12. Branch `patient-web-adapter`. Phase 6 commit `a9a331a` is preserved. Nothing was pushed or deployed. No CFG item was approved. The development database and `backend/.env` were not touched. All tests ran on disposable local databases with synthetic data. Existing frontend changes and the `*.bak` files were left alone and are not in the commit.

## Plain summary
Phase 7 added the missing backend pieces from the original proposal: patient allergies and family history, full and restricted doctor sharing with consent flags, a doctor "clinical context" API, a saved indexing status with retry, simple document category suggestions, and two read-only admin status views. All of it is **backend only**. All of it is marked **PROPOSED**, not approved: the supervisor and the privacy reviewer have not yet accepted the amendments (D1, D2, D7, FR-056 to FR-066). I did not edit the SRS or the PRD.

## Deliverable 1. Proposal alignment assessment
Source: `PROPOSAL_TRACEABILITY_AND_RECONCILIATION.md` (v2), the final FYP proposal, SRS v4.0, PRD v2.0.

| Proposal item | Approved in SRS/PRD? | Backend state after Phase 7 |
|---|---|---|
| Allergies and family history in the profile, shown to doctors (D1) | No (absent from both) | Implemented as PROPOSED (FR-056 to FR-060): patient CRUD, consent flags, doctor read |
| Full or restricted doctor access, visible consent scope (D2) | Restricted/selected sharing yes; "full" mode no | Both modes implemented as PROPOSED (FR-061 to FR-063) |
| Guardian gets copy and summary of report (D3) | No: SRS sends a notice only | Not built. Needs privacy decision (CFG-11) |
| Serious report email to guardian "by the system's rules" (D4) | Only with clinical approval | Not built beyond existing gated rules. No thresholds invented. Needs CFG-06/07 |
| Patient website (D5) | PRD non-goal | Out of Phase 7 (frontend). Needs supervisor (CFG-13) |
| Symptom guidance (D6) | No | Not built. Needs clinical review |
| AI categorization (D7) | No | Suggestion backend implemented as PROPOSED (FR-064), simple rules |
| Automatic indexing with visible state (FR-066) | Partly (Phase 5 indexer) | Persisted ledger and retry implemented as PROPOSED |
| Real embeddings and real LLM (D8 to D10) | Provider not approved | Local Ollama evaluation only (Phase 6); no approval |
| PostgreSQL + pgvector (D11), admin panel (D12), test data rules (D13) | Yes / resolved | No change |

## Deliverable 2. Remaining backend requirement inventory
- **Approval-blocked (not buildable until a decision):** guardian report copy/summary delivery (D3, FR-069, CFG-11); serious-finding rules and thresholds (D4, FR-067, CFG-06, CFG-07); symptom guidance (D6, FR-068); production AI provider (CFG-01, CFG-02, CFG-10); patient web scope (D5, CFG-13).
- **Needs an owner or supervisor decision on what I built:** the 100-document cap for full sharing; consent wording; whether D1, D2, D7, FR-066 amendments are accepted; the category list (kept at the three existing categories).
- **Backend work still open (not blocked):** scheduling of the P7 guardian-notification module (see Deliverable 9); rollback rehearsal; backfill of indexing for old documents; real-document accuracy of category rules; AI hardening items (see backlog H9).
- **Not backend:** all frontend pages for these APIs; web patient app.

## Deliverable 3. Functionality implemented
Migrations 0028 to 0032; `backend/src/clinical/`, `backend/src/categorization/`, `backend/src/rag/index-status.ts`; changes in `sharing`, `rag`, `admin`, `app.ts`, `production-worker.ts`; test suite `core7:test`. Contracts: `PHASE_7_API_CONTRACTS.md`.

## Deliverable 4. Patient clinical profile status
Done (proposed). Patient-only CRUD for allergies and family history. Allowlists, size limits, 100-entry cap, duplicate check, source fixed to `patient_reported`, no names of relatives, no diagnosis fields. Row-level security, content-free audit table written in the same transaction, erasure covered. Tests C7-01 to C7-04.

## Deliverable 5. Doctor consent and sharing status
Done (proposed). `mode` restricted (default) or full. Full snapshots the eligible documents at creation; later uploads stay private on records, view, download, timeline, summary, history summary, RAG and citations (test C7-07). Allergy and family-history flags default to off. Scope cannot be changed after creation (database trigger). Time limit, revoke, OTP unchanged (C7-09). RAG for a doctor is limited to the same list.

## Deliverable 6. Doctor clinical-context API status
Done (proposed). `GET /doctor/clinical-context`. Returns nothing for revoked, expired, suspended or unconsented data; entries only when the flag is on; labelled patient-reported; audited. The database function re-checks the session. Tests C7-05, C7-06, C7-09.

## Deliverable 7. Persistent indexing status
Done behind a flag. Table `document_index_status` (migration 0030, not 0028 as the Phase 6 draft said). States pending, processing, indexed, retry_scheduled, failed, stale. Backoff 30 s doubling to 1 h; fifth failure becomes `failed` with a retry every 6 h; lease for crashed workers; restart keeps the schedule; no double indexing; deleted and updated documents handled; `indexed` is shown only when real embeddings exist. Works with the synthetic embedder and with real local `nomic-embed-text` (C7-10, run4 11/11). Flag `RAG_INDEX_STATUS=true` is **off by default**, so production behaviour did not change. No backfill was run. Large-corpus real-embedding indexing was not tested.

## Deliverable 8. Intelligent categorization status
Done (proposed), deliberately simple: fixed rules `rules-v1` for lab report and prescription, exact evidence quote, `strong` or `moderate` uncertainty, "not enough evidence" and "conflicting evidence" answers, patient accept, reject or correct, manual choice always possible, stale-suggestion protection, never overwrites a confirmed category. No AI model is used. Accuracy on real documents is **not measured**. Test C7-11.

## Deliverable 9. Guardian integration status
Assessment only; no new disclosure. Existing facts: the C9 unified digest sends a **notice only** (no medical content). The P7 `guardian-notifications` module has routes (`GET /patients/me/guardian-notifications`, `POST /guardian-notifications/reports`) but **neither worker schedules it**, and there is no frontend page for its reference links. Serious-finding rules stay gated: thresholds need clinical approval (CFG-06, CFG-07) and I invented none. Sending report copies or summaries by email is unapproved (CFG-11) and is not built. Regression: phase7 24/24, c9 14/14, r5 13/13 (after one first-run failure, below).

## Deliverable 10. Admin backend status
Existing (re-tested, phase9): admin accounts and roles, patient account status, processing jobs, shares, deliveries, guardians, health, audit log, rules, settings, legal holds, support access. New: read-only indexing and summary-job status views with their own permissions. Admin still cannot reach medical documents, text, summaries or inputs (P9-46 to P9-50, P9-52). Phase 9 suite 52/52. Gap list: no admin screen exists (frontend); email-provider and AWS health are not testable locally.

## Deliverable 11. Migrations and rollback plans
See `PHASE_7_MIGRATIONS_AND_ROLLBACK.md`. Rollback SQL is written, **not rehearsed**. 32 migrations apply from empty.

## Deliverable 12. API contracts
See `PHASE_7_API_CONTRACTS.md`.

## Deliverable 13. Test results and exact commands
Run from `backend/` after `source ~/.local/share/hw-test/env.sh`. Every log is in `docs/evidence/`. `npm run typecheck` passes.

| Command | First run | Later runs |
|---|---|---|
| `npm run core7:test` | **10/11 (C7-10 failed once)**, `PHASE7_reg_core7_20261212.txt` | rerun1, rerun2, rerun3: 11/11 each. Earlier: 11/11, and 11/11 with `C7_EMBEDDING=ollama-nomic-embed-text-768-v1` (real embeddings) |
| `npm run phase9:test` | 4 failed (expected: new routes and permission needed review), then 50/52, | final 52/52 (`PHASE7_phase9_run3_20261212.txt`) |
| `npm run phase2:guardian-documents:test` | **32/33 (P2-13 failed once: upload got 400)** | rerun 33/33 |
| `npm run r5:test` | **12/13 (R5-06 failed once)** | rerun 13/13 |
| `npm run documents:closure:test` | 25/25 | |
| `npm run phase3:test` | 24/24 | |
| `npm run phase4:test` | 140/140 | |
| `npm run phase5:test` | 20/20 | |
| `npm run phase6:test` | 27/27 | |
| `npm run phase7:test` (guardian notifications; not run before in Phase 6) | 24/24 | |
| `npm run r2:test` / `r4:test` / `r7:test` | 29/29 / 14/14 / 12/12 | |
| `npm run c5:test` / `c9:test` | 8/8 / 14/14 | |
| `npm run identity:phase1:test` | 39/39 | |
| `npm run summaries:jobs:test` | 88/88 | |

Three first-run failures (C7-10, P2-13, R5-06) passed on rerun. Causes are **not found**. They happened early in a long chain that ran about 25 suites back to back, so machine load is a guess, not a finding. The failing logs are kept. They are added to the backlog (H9.1) as open intermittent items. Not run: `phase8` (frontend contract suite), `c5r/c5e/c5g`, the real-model benchmarks (not repeated by design), any native device, browser, AWS, real email or real clinical review.

## Deliverable 14. Tracker evidence
Appended to `PRD_V2_MODULE_DELIVERY_TRACKER.md` ("Phase 7 evidence"). No row status was changed.

## Deliverable 15. Remaining approval decisions
1. Supervisor: accept or reject amendments D1, D2, D7, FR-064, FR-066 (and the baseline D0).
2. Privacy reviewer: allergies and family history as a new sensitive data class (retention, deletion, consent text); the full-sharing cap of 100; what "full" shows.
3. Privacy reviewer: CFG-11 guardian delivery of report content.
4. Clinical reviewer: CFG-06 and CFG-07 serious-finding thresholds, units, wording.
5. Owner: CFG-01, CFG-02, CFG-10 (AI provider, model, data handling); turning on `RAG_INDEX_STATUS`; running migrations 0028 to 0032 on a real database.
6. Supervisor: CFG-13 patient web scope.

## Deliverable 16. Remaining backend and AI blockers
See `PRODUCTION_HARDENING_BACKLOG.md`, section H9. Main points: no clinical or usefulness evaluation; model warm-up 503s; 17 s median and 66 s p95 latency; large-corpus indexing untested; summary caps (32 facts, 20 reports); no page-level citations; H1, H4, H7 and the intermittent failures P4-01, P5-01, C4-05, P4-11, C7-10, P2-13, R5-06 open.

## Deliverable 17. Git checkpoint
Local commit only, no push. See the final message for the hash.

## Deliverable 18. This report. Also see
`PHASE_7_PHASE6_EVIDENCE_ACCOUNTING.md` (Task 1, 33-question accounting; 13/16 is a verifier rate, not medical accuracy).

## Honest limits
Rules for categories are keyword rules and were tested only on synthetic text. The sharing and clinical APIs were tested through HTTP against a disposable database, not through any frontend. Rollback was not rehearsed. "Done" here means built and tested, not approved.
