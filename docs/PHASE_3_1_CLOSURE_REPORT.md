# Phase 3.1 closure report: production reliability hardening

2026-12-10. For owner review. Phase 4 has not been started. Nothing was deployed or pushed. No CFG item was approved. No tracker status was changed.

## What was done
| Item | Result |
|---|---|
| Checkpoint | Phase 3 work and the reconciliation documents committed locally as `7920e46` (not pushed; `*.bak` files left out). |
| H1 validation timeout | **Fixed (wrong error).** Timeout or worker crash is now 503 `DOCUMENT_VALIDATION_UNAVAILABLE` with `Retry-After`, not 422. Malformed files still 422. Client abort is 400. Background processing no longer marks a good file permanently invalid on a validation timeout. Logs carry duration and outcome only. |
| H1 cause | **Partly explained, not fully closed.** Validator is fast (0.36 s idle; 300 runs max 2.1 s). A 15 s stall was seen once inside a C5 run while the host was swapping (2.7 GB swap; kernel pressure: memory about 25%, I/O about 57% over 5 min). Needs a production-sized host to confirm. |
| H2 statement timeout | **Resolved.** Cause reproduced: with no planner statistics the old query did documents x chunks work and hit 57014. Rewritten with `LEFT JOIN LATERAL ... LIMIT 1`; 145 ms with statistics missing. The `dimensions=$5` guess was wrong. |
| H4 p99 latency | **Partly explained.** Not a deterministic code regression: p20 alone gave 0.47 to 0.87 s on one run and two 5.7 s outliers on another. Database steps dominate (about 0.5 to 0.9 s per question at 60 to 100 documents); host stalls inflate the tail. Not closed: needs three idle-host benchmark reruns. |
| Regression tests | `src/documents/integrity.test.ts` H1-01..06 (new), `C5-08` in `embedding-model.test.ts` (new, includes the stale-statistics case). |
| Backlog | `PRODUCTION_HARDENING_BACKLOG.md` updated (H1, H2, H3, H4, H5). |

## Test results (first run of each, full logs in `docs/evidence/PHASE3_1_*`)
| Suite | Pass / total |
|---|---|
| `src/documents/integrity.test.ts` | 6 / 6 |
| c5:test (incl. new C5-08; C5-07 real Ollama is skipped when Ollama is off) | 8 / 8 |
| phase2:guardian-documents:test | 33 / 33 |
| documents:closure:test | 25 / 25 |
| phase4:test | 139 / 139 |
| phase5:test | 16 / 16 |
| phase6:test | 27 / 27 |
| phase7:test | 24 / 24 |
| typecheck | clean |

Failed first runs, kept as evidence: `npm run documents:test` 16 / 18. The two failures are `closure.test.ts` and `documents.test.ts` and both are "permission denied" because that script runs them without an isolated database. They pass in their proper isolated suites above. One C5 run failed with a 503 from the new H1 code during a real 15 s validation stall (`PHASE3_1_H2_c5_stale_stats_20261210.txt`). Two C5 runs failed with the real H2 timeout before the fix (`PHASE3_1_H4_c5_retrieve_cte_20261210.txt`, `PHASE3_1_H2_c5_stale_plan_20261210.txt`).

## Not done or not proven
- Full 20-patient benchmark was **not** re-run after the H2 fix. p20 alone was run twice, before the fix.
- phase8, phase9, r-suites, c9 and the frontend tests were not run.
- H1 steps 4 to 10 (concurrency cap, metrics and alerts, nightly load check) are not done.
- No real device, AWS or real provider was used.

## Files changed
`backend/src/documents/integrity.ts`, `documents/routes.ts`, `processing/retrieval.ts`, `rag/repository.ts` (exported `UNINDEXED_SQL`, new query), `rag/embedding-model.test.ts`; new `documents/integrity.test.ts`; docs: `PRODUCTION_HARDENING_BACKLOG.md`, this report, `docs/evidence/PHASE3_1_*`, `docs/baselines/RAG_LARGE_CORPUS_H4_P20_*`.
