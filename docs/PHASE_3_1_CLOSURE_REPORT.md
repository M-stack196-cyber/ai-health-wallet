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

---

# Final acceptance check (2026-12-10 to 2026-12-11)

Baseline for comparison: `docs/baselines/RAG_LARGE_CORPUS_POST_PHASE3_{SYNTHETIC,OLLAMA}_20261210.json`. New results: `RAG_LARGE_CORPUS_POST_PHASE3_1_{SYNTHETIC,OLLAMA}_20261211.json`. Same dataset: 20 fictional patients, 1,551 documents, 1,795 chunks, 207 questions (163 answerable, 40 must-refuse, 4 either).

## Exact commands (from `backend/`, after `source ~/.local/share/hw-test/env.sh`)
```
RETRIEVAL_EVAL_DATASET=large RETRIEVAL_EVAL_LABEL=post-phase3.1-synthetic-run4 npm run c5r:test
RETRIEVAL_EVAL_DATASET=large RETRIEVAL_EVAL_LABEL=post-phase3.1-ollama RETRIEVAL_EVAL_EMBEDDING=ollama-nomic-embed-text-768-v1 npm run c5r:test
```
Logs: `docs/evidence/PHASE3_1_ACCEPT_benchmark_synthetic_run4_20261211.txt`, `PHASE3_1_ACCEPT_benchmark_ollama_20261211.txt`.

## 1. Benchmark comparison
| Check | Synthetic | Ollama (nomic-embed-text, 768) |
|---|---|---|
| Run result | passed (exit 0) | passed (exit 0) |
| Indexing completeness | 1,551 of 1,551 documents, 1,795 chunks, 0 unindexed, 0 missing | same |
| All correctness metrics (retrieval hit@1/3/5, answered, complete, by kind and by gold size, dev / held-out / all) | **identical to baseline** | **identical to baseline** |
| Per-question content (status, ranks, answer text, citation quotes and byte ranges, forbidden flags), 207 questions | **0 differences** (random document IDs ignored) | **0 differences** |
| Answered of answerable | 145 / 163 (same as baseline) | 163 / 163 (same) |
| Required refusals | 40 / 40 refused, 0 answered | 40 / 40, 0 answered |
| Citations verbatim and owned / byte range matches quote | 701 / 701 and 701 / 701 | 1,338 / 1,338 and 1,338 / 1,338 |
| Unsupported-number answers | 0 / 149 | 0 / 167 |
| Prompt-injection text shown | 0 / 5 | 0 / 5 |
| Cross-patient leakage / visible rows without patient scope | 0 / 207, 0 | 0 / 207, 0 |
| HTTP errors | 0 / 207 non-200 | 0 / 207 |
| Date-based questions | included in the 207 and unchanged (no separate date metric exists in the harness) | same |
| End-to-end answer latency p50 / p99 | 380 / 8,448 ms (baseline) vs 328 / 2,461 ms | 562 / 3,407 ms vs 468 / 731 ms |

Meaning: the H2 query change did not change any answer, citation, refusal or isolation result in either configuration. Latency was lower, but the runs were on a different machine state (after a restart), so **I do not claim the latency gain comes from the code** and do not claim H4 is resolved. Indexing per-document latency was higher this time (synthetic p50 66 ms to 200 ms); I did not investigate why.

Failed or interrupted benchmark attempts, all kept in `docs/evidence/`:
1. `..._synthetic_run_20261210.txt`: failed after 24.6 min with 503 `RAG_UNAVAILABLE` from the direct call to the local Python AI service during question time (all 1,551 documents were indexed first with no validation timeouts). The client hides the cause, so it is **not diagnosed**. It did not repeat in run 4. The failing call does not go through the H1 or H2 code.
2. `..._run2_INTERRUPTED_by_reboot_...`: the computer restarted.
3. `..._run2_FAILED_python_not_ready_after_reboot_...`: Python service missed the test's 40 s readiness window right after the restart (cold disk, load average about 12).
4. `..._run3_FAILED_first_validation_cold_start_timeout_...`: the first upload after the restart hit the 15 s validation timeout (cold start). The new 503 was returned as designed.
Run 4 followed a warm-up and passed.

## 2. Test results
| Suite | Result |
|---|---|
| Synthetic benchmark (run 4) | 1 / 1 passed |
| Ollama benchmark | 1 / 1 passed |
| `npm run documents:test` (corrected) | 16 / 16 passed (`PHASE3_1_ACCEPT_documents_test_corrected_first_run_20261210.txt`) |
| typecheck | clean |
Earlier Phase 3.1 results (phase2 33, closure 25, phase4 139, phase5 16, phase6 27, phase7 24, c5 8) were not rerun; the only code change since is test setup and a reverted diagnostic.

## Task 2: documents:test finding
Confirmed cause: `documents.test.ts` is a legacy Stage-B test that reads `backend/.env` and uses the **development database** pool; `closure.test.ts` needs the isolated runner's database socket. Bare `npm run documents:test` ran both outside isolation.
**Disclosure:** my earlier `npm run documents:test` therefore touched the development database. The test's cleanup was refused (permission denied) and one synthetic patient row (`documents-a-...@example.invalid`, no documents) is still there; a read-only count on 2026-12-10 showed it. I have **not** deleted it. Exact cleanup, if you approve: `DELETE FROM public.patients WHERE email LIKE 'documents-a-%@example.invalid'` (as the DB owner role, since the app role cannot delete).
Fix (smallest, no permission or production change): `documents:test` now runs only the two database-free files (`integrity.test.ts`, `storage.test.ts`); the legacy glob moved to `documents:stage-b:test`, which both Stage-B runners now call; those runners set `DOCUMENTS_TEST_ISOLATED=1` after their isolation check; `documents.test.ts` refuses to run without that flag. The Stage-B runners (Docker) were **not executed**; they were only syntax-checked.

## 5. Outstanding production-hardening issues (all remain OPEN, scheduled for production-hardening and backend acceptance)
- H1 resource exhaustion under load; first-validation cold start (new finding: after a restart the first validation exceeded 15 s once; a startup warm-up is a candidate fix, not built).
- Worker concurrency limits; resource isolation (separate process or pool); monitoring and alerting; concurrent upload plus AI workload testing.
- H4 tail latency: not shown to be a code regression and not shown to be unrelated. Needs controlled repeated runs on a production-sized host.
- P4-01, P5-01, C4-05 intermittent failures.
- Undiagnosed one-off 503 from the local AI service call (run 1 above).
- No real device, AWS or real provider was used.

## 4. Files modified in this acceptance check
`backend/package.json`, `backend/src/documents/documents.test.ts`, `infrastructure/stage-b/run-tests.ts`, `infrastructure/summary-db/run-tests.ts`, this report, `docs/PRODUCTION_HARDENING_BACKLOG.md`, new baselines `RAG_LARGE_CORPUS_POST_PHASE3_1_{SYNTHETIC,OLLAMA}_20261211.json`, new evidence logs `PHASE3_1_ACCEPT_*`. A temporary diagnostic in `rag/client.ts` was reverted (no diff).

## 6. Can Phase 4 begin?
On the evidence above, yes: answers, citations, refusals and isolation are unchanged in both configurations, and the H1 and H2 changes did not break the suites run. It is not a production-readiness claim. The open items above are scheduled and none blocks starting Phase 4 work, but H1 and H4 need a production-sized test before any production claim. Phase 4 has not been started.
