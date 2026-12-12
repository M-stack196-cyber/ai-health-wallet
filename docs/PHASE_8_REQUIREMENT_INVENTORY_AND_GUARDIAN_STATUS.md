# Phase 8: backend requirement inventory and guardian integration status

Date 2026-12-12. **No tracker row changed status in Phase 8.** Phase 8 added evidence and hardening, not new approvals. Totals come from `PRD_V2_MODULE_DELIVERY_TRACKER.md`: 232 rows = 119 IMPLEMENTED, 88 PARTIAL, 1 MISSING, 18 BLOCKED, 6 NEEDS_REVERIFICATION.

## 1. Inventory by module (from the tracker)
| Module | Rows | IMPL | PART | MISS | BLOCK | REVER |
|---|---|---|---|---|---|---|
| M01 Identity | 14 | 14 | 0 | 0 | 0 | 0 |
| M02 Profile and guardian lifecycle | 10 | 10 | 0 | 0 | 0 | 0 |
| M03 Upload and processing | 12 | 8 | 2 | 0 | 0 | 2 |
| M04 Library and categories | 14 | 12 | 2 | 0 | 0 | 0 |
| M05 OCR and orchestration | 10 | 9 | 1 | 0 | 0 | 0 |
| M06 Timeline | 8 | 8 | 0 | 0 | 0 | 0 |
| M07 Summaries | 11 | 3 | 7 | 0 | 1 | 0 |
| M08 RAG and safety | 22 | 13 | 7 | 0 | 2 | 0 |
| M09 Doctor sharing | 19 | 14 | 4 | 0 | 1 | 0 |
| M10 Guardian digest and alerts | 14 | 10 | 3 | 0 | 1 | 0 |
| M11 Patient mobile app | 11 | 6 | 4 | 0 | 1 | 0 |
| M12 Doctor web app | 10 | 9 | 1 | 0 | 0 | 0 |
| M13 Admin | 22 | 0 | 22 | 0 | 0 | 0 |
| M14 Backend and data model | 11 | 0 | 9 | 0 | 1 | 1 |
| M15 Security and privacy | 12 | 1 | 9 | 1 | 1 | 0 |
| M16 AWS deployment | 10 | 0 | 6 | 0 | 3 | 1 |
| M17 Quality and evaluation | 11 | 0 | 8 | 0 | 1 | 2 |
| M18 Governance | 11 | 2 | 3 | 0 | 6 | 0 |

## 2. Classification of what Phase 8 touched
| Class | Items |
|---|---|
| **Implemented and verified locally (synthetic, disposable DB)** | Full-sharing at 100/250/500 documents with snapshot, paging route, refusal above cap (P8-01/02/03); set-based doctor scope (0033, P8-04); migration upgrade 0023 to 0034, rollback to 0028, forward again (P8-05); persistent ledger with 60 documents, synthetic and real nomic embeddings (P8-06); readiness, queue metrics, alerts (P8-07); object-level checks on new routes, guardian module not scheduled (P8-08); verifier fixes (P8-09); Python queue and warm-up |
| **Partial** | History summary speed above ~1,000 shared documents (N+1 remains); AI queue (off by default, not tested with real model); metrics (logged, no dashboard) |
| **Proposed (not approved)** | FR-064 and FR-066 amendment text, NFR-09, consent wording (`PHASE_8_DECISIONS_AMENDMENTS_AND_CONSENT_WORDING.md`); cap value 500; alert thresholds |
| **Blocked** | CFG-01/02/06/07/10/11/13 and anything needing them (see closure report section 6) |
| **Infrastructure verification (needs AWS or real services)** | Live migration, backups restore, TLS/IAM/S3 review, CloudWatch alarms, real model sizing, real email provider |
| **Frontend dependent** | Consent screens and wording, paging UI for grant documents, readiness-aware loading states; contracts are in the decisions document |

## 3. Guardian integration status (Task 9)
**Why the guardian-notification module is not scheduled.** The Phase 7 module `backend/src/guardian-notifications/` is deliberately a synthetic-only demonstration. Its configuration throws for any mode other than `synthetic-offline`, uses a `.invalid` origin and a loopback sandbox provider, and prefixes every subject and text with "SYNTHETIC ONLY" and "NON-CLINICAL DEMONSTRATION". Report copies and summaries to guardians need CFG-11 approval, and serious-finding alerts need CFG-06/07 thresholds. Scheduling it in the production worker would send unapproved content, so **I did not schedule it**. P8-08 asserts that `production-worker.ts` does not import it, so nobody can add it by accident without a test change.

**What is scheduled and works.** The C9 digest (notice-only, no medical content) is already run by the production worker (`digests.runDue` and `drain`).

| Required verification | Existing evidence (all passing in this phase's regression) |
|---|---|
| Consent required | C9-09, P7 notification tests, core7 |
| Idempotency | C9-10, P7 idempotency tests |
| Retry and delivery state | C9-06, C9-08, P7 retry tests; ops metric `digest_deliveries.permanent_failed` and alert `guardian_delivery_failed` (new) |
| Revocation and expiry | C9-13, C9-14 |
| Audit in the same transaction | C9 and phase2 suites |
| Unapproved features disabled | P8-08, config throws |

To unblock scheduling: written CFG-11 decision (what a guardian may receive), CFG-06/07 thresholds, a real email provider test, then a separate change that adds the module to the worker behind an explicit flag.
