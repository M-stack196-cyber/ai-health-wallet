# Known technical issues and production-hardening backlog

Opened 2026-12-10 at Phase 3 closure. Every item here is **UNRESOLVED** unless it says otherwise. A later passing run does not close an item. An item closes only when its cause is found, a fix or accepted mitigation exists, and a regression test or measurement shows it.
No CFG item is approved by this document. No tracker status was changed because of it.

## H1. Document upload validation timeout under load (PARTLY RESOLVED in Phase 3.1: wrong error fixed; cause is host stalls, not the validator)

**Phase 3.1 update, 2026-12-10.** Fixed: a validation timeout or worker crash is now a retryable **503 DOCUMENT_VALIDATION_UNAVAILABLE** with `Retry-After: 5` (was 422). The background processing path no longer marks a good file permanently invalid on a validation timeout (it is now a retryable `PROCESSOR_TIMEOUT`). Each validation logs duration and outcome only. Tests H1-01..H1-06 (`src/documents/integrity.test.ts`). Measured: 1-page PDF 0.36 s idle (p50), 1.5 to 2.7 s with 8 busy CPU loops on 4 cores, 300 standalone validations max 2.1 s, no failures. A 15 s timeout was seen once more inside the C5 test run (`duration_ms=15005`) while the host showed memory pressure (2.7 GB swap in use; kernel pressure averages over 5 min: memory stalled about 25% of the time, I/O about 57%). So the stall looks like the host swapping, not the validator. **Still open:** a production-sized host and a load test to confirm; steps 4 to 10 of the plan below (concurrency cap beyond the existing upload limit, metrics and alerts, nightly load check).

**What happened.** `npm run c5:test`, first run on 2026-12-10, test C5-07 (real Ollama): the upload helper got HTTP 422 instead of 201 (`embedding-model.test.ts:114`). The log line just before it is `document-validation-failed cause=timeout`. The same line with `cause=aborted` was seen in the demo backend log on 2026-12-09 while the machine was loaded.
**Observed conditions.** Real Ollama embeddings (llama-server using about 65% CPU) ran at the same time as uploads, on a 4-core, 7.8 GB machine with a browser and an editor open. Not reproduced on 3 following runs (7/7 each). So the rate is about 1 in 4 `c5` runs, 1 in 1 demo upload during the heavy phase.
**Why it matters.** `backend/src/documents/integrity.ts` runs validation in a worker thread with a timeout of `max(DOCUMENT_VALIDATION_TIMEOUT_MS, 15000)` ms. If it does not answer in time, the API returns **422 INVALID_DOCUMENT_CONTENT** ("malformed, unsupported or exceeds validation limits"). A slow server therefore tells a patient that a good file is bad. That is both a reliability problem and a wrong error class (a timeout is not a client error).
**Not established.** Where the time goes: worker start (the worker is a `.ts` file under `tsx` in tests, `.js` in a build), the PDF/image parsing itself, or CPU starvation of the worker thread. I did not measure it.
**Evidence.** `docs/evidence/PHASE3_C5_RUN1_FAILED_C5-07_validation_timeout_20261210.txt`.
**Do not** just raise the timeout. First measure (below).

### Follow-up investigation plan (not started)
1. **Controlled reproduction.** A test that uploads N synthetic files while a fixed CPU load (Ollama embedding loop, or `stress-ng` at set percentages) runs. Record validation time per upload (p50/p95/max), failure rate, and cause tag. Run at least 30 uploads per load level so a 1-in-4 rate is visible.
2. **CPU and memory contention.** Record CPU, memory and run-queue length (`vmstat`/`pidstat`) during step 1. Find the load level where validation time crosses 15 s.
3. **Worker isolation.** Check whether a worker thread shares the API event loop's CPU budget. Evaluate a separate process or pool with its own limits, and a compiled `.js` worker versus `tsx` start-up cost.
4. **Worker concurrency limits.** Today each upload starts its own worker. Measure behaviour at 1, 2, 4, 8 concurrent uploads; decide a cap and a queue with a clear "busy" answer.
5. **Timeout configuration.** After steps 1 to 4, set the timeout from the measured p99 plus margin, per file type and size. Keep the 15 s minimum only if the data supports it.
6. **Safe retry.** Define which failures may be retried by the server (validation timeout, not "malformed"). Keep retries idempotent and bounded; never retry on a content verdict.
7. **HTTP error classification.** Timeout or overload should be 503 (or 504) with a retry hint, not 422. Add a distinct error code. Keep 422 for real content rejections. Add tests for both.
8. **Graceful degradation.** Decide what the API does when the validator is saturated (queue, reject early with 503, never accept an unvalidated file). Confirm originals are never stored without validation.
9. **Resource monitoring.** Emit validation duration, queue depth, timeout count and cause as metrics, without file names or content. Define alert thresholds.
10. **Concurrent upload plus AI inference test.** Make step 1 a permanent regression test (or a nightly check) so this cannot return unnoticed.

## H2. Benchmark statement timeout in `unindexedDocumentIds` (RESOLVED in Phase 3.1, with regression test)

**Cause found and reproduced.** With no planner statistics (right after a bulk load, before autovacuum analyses), the old `NOT EXISTS` form made PostgreSQL scan every embedding row of the patient for every document and run the currency checks on each: documents x chunks work. Reproduced deterministically by switching autovacuum off for the test tables: `57014` after 10 s. The `dimensions=$5` parameter was **not** the cause (parameter and literal forms measured the same once statistics existed). **Fix:** `LEFT JOIN LATERAL (... LIMIT 1)` in `UNINDEXED_SQL` (`backend/src/rag/repository.ts`): one indexed lookup per document that stops at the first current embedding, whatever the statistics. With statistics missing: 145 ms. Normal: about 110 to 170 ms for 61 documents. Test: `C5-08` in `embedding-model.test.ts` (fails on the old SQL, passes on the new). Evidence: `docs/evidence/PHASE3_1_H4_c5_retrieve_cte_20261210.txt` (old SQL timing out), `PHASE3_1_H2_c5_lateral_20261210.txt` (fixed). **Remaining:** the per-document cost (about 1.7 ms per document) still grows with corpus size.

### Original record

Synthetic large-corpus benchmark, 2026-12-10 run 1, failed after 1,036 s: `error: canceling statement due to statement timeout`, code `57014`, from `unindexedDocumentIds` (`backend/src/rag/repository.ts`, transaction `statement_timeout` 10 s) called by the post-indexing integrity check (`retrieval-eval.test.ts:203`). Run 2 and the Ollama run passed with the same code.
Not established: whether the query is slow on its own for a patient with 55 to 97 documents and about 1,800 embedding rows, or only slow under load. Possible factor to check: Phase 3 changed `dimensions=32` (literal) to `dimensions=$5` (parameter) in this query, which can change the query plan. Not tested.
Next step: run `EXPLAIN (ANALYZE)` on this query against a loaded disposable database, with literal and parameter forms, and under CPU load.
Evidence: `docs/evidence/PHASE3_SYNTHETIC_RUN1_FAILED_statement_timeout_20261210.txt`.

**Acceptance check, 2026-12-11 (open, scheduled for production-hardening work):** right after a restart the first validation exceeded 15 s (cold disk; `PHASE3_1_ACCEPT_benchmark_synthetic_run3_FAILED_first_validation_cold_start_timeout_20261211.txt`). Candidate: warm the validator at server start. Also open: worker concurrency cap, resource isolation, monitoring and alerting, concurrent upload plus AI workload test.

## H3. Intermittent test failures register (all UNRESOLVED; Phase 3.1 kept full first-run logs)

Phase 3.1 first runs, all logs in `docs/evidence/PHASE3_1_*`: phase4 139/139, phase5 16/16, phase6 27/27, phase7 24/24, c5 8/8, phase2 33/33, documents closure 25/25. No P4-01, P5-01 or C4-05 failure appeared in these first runs. That does **not** close them. One stall (H1) did appear in a C5 run, with a full log.


| Test | What is known | Log available |
|---|---|---|
| P4-01 | Failed on the first `phase4:test` run on 2026-12-10, right after the `/tmp` test links were rebuilt. Test took 49 s. Passed on the next 3 runs (139/139). Cause not found. | **No.** I printed only counts. |
| P5-01 | Failed on the first `phase5:test` run on 2026-12-10 (the later tests in the file then failed too). Passed on the next 4 runs (16/16). Cause not found. P5-01 takes about 33 s even when it passes. | **No.** Counts only. |
| C4-05 | Recorded here on the owner's instruction. I did not see C4-05 fail on 2026-12-10, and I found no earlier failure record for it in the tracker. | **No.** |
| phase5 (earlier) | Tracker, 2026-12-09: 6+ tests failed once, then 12 runs passed. | No. |
| R4-05 (`r4:test`) | Tracker, 2026-12-09: failed twice in 8 runs with `patient_auth_sessions_check`; suspected three separate `clock_timestamp()` calls in the test. Not proven. | Partly (in the tracker text). |
| C5-07 | See H1. | Yes. |

**Rule for future runs.** Run these suites with the full output saved (`npm run X:test > log 2>&1`) so the first failure's text is kept. Copy any failing log to `docs/evidence/` before re-running. Possible common cause for the first-run failures: cold start after the `/tmp` environment was rebuilt (first-test timings are long). That is a guess, not a finding.

## H4. Latency tail in the Phase 3 benchmark (PARTLY EXPLAINED in Phase 3.1; not a code regression, not fully closed)

**Phase 3.1 findings.** (1) In both Phase 3 runs every slow answer belonged to patient p20 (all 10 questions, 7 s synthetic, 3.4 s Ollama). (2) p20 run alone twice on the same code: first run 8 of 10 fast (0.18 to 0.62 s) and the two `similar_docs` questions at 5.7 s; second run all 10 between 0.47 and 0.87 s. So it is not deterministic and not specific to p20's data. (3) Stage timing (probes, since removed) at 61 documents: unindexed check 110 to 220 ms, retrieval 130 to 600 ms, saving the answer about 270 to 340 ms, AI answer step under 100 ms. The database steps dominate because the currency check hashes the full extracted text per row. (4) The host was swapping during these runs (see H1). **Acceptance update, 2026-12-11:** after the H2 fix the full benchmark gave p99 2.5 s (synthetic) and 0.7 s (Ollama) with identical answers, on a freshly restarted machine. That is encouraging but is **not controlled evidence** about cause; H4 stays OPEN. **Earlier working conclusion (not proven):** the tail is mostly host stalls hitting a database-heavy path of about 0.5 to 0.9 s. The H2 fix removes one cause of large spikes. **Still open:** the baseline per-question cost, and a re-run of the full benchmark three times on an idle host with enough memory. Retrieval was rewritten once (per-snapshot CTE) and reverted because it was not shown to help.

### Original record

End-to-end answer p99 rose from 776 ms to 8,448 ms (synthetic) and from 830 ms to 3,407 ms (Ollama) between the post-Phase 2 and post-Phase 3 runs, with unchanged medians. Cause unknown: could be machine load, Phase 3 query changes, or a one-off. Repeat three runs per embedding on an otherwise idle machine before calling it either.

## H5. Environment fragility (UNRESOLVED)

Phase 3.1 note: `npm run documents:test` runs two files that need an isolated database and fails with `permission denied` outside it (`PHASE3_1_final_documents_test_first_run_20261210.txt`). The correct suites are `documents:closure:test` and `phase2:guardian-documents:test`.


The test environment depends on `/tmp/hw-phase5-pg` and `/tmp/hw-phase3-python`, which disappear when `/tmp` is cleared. On 2026-12-10 I restored `/tmp/hw-phase5-pg` as a link to `~/.local/share/hw-test/phase5-pg` and used `~/.local/share/hw-test/python` through `env.sh`. A permanent location for both would remove a cause of confusing first-run failures.

## H6. Other open items carried from Phase 3 (not new)

- Keyword near-miss rule is a generic-word list (`mri`, `ultrasound`, ...). It does not understand body parts it was never given. 2 synthetic questions now get "not enough evidence" instead of a wrong scan; the right scan is still not found.
- Documents processed before the synonym change keep old topic labels until reprocessed (`catalogueVersion` was not changed).
- Refusal wording stays unchanged by owner decision; the clinical decision on it stays open.
- Synthetic hash is not a real semantic model; Ollama here is an owner demo choice (CFG-02), not an approval.

## H7. Local AI-service call failed once in a benchmark run (UNRESOLVED, undiagnosed)

2026-12-10 acceptance run 1: 503 `RAG_UNAVAILABLE` from the direct embedding call to the local Python service after 24.6 min; the client hides the cause. Not repeated in run 4 or the Ollama run. Log: `PHASE3_1_ACCEPT_benchmark_synthetic_run_20261210.txt`. Next step: make the client keep a safe error class (no body or secrets) in logs.

## H8. Legacy test hygiene (RESOLVED in the acceptance check, with one open item)

`documents.test.ts` used the development database when run bare; now guarded. One leftover synthetic patient row remains in the development database pending the owner's approval to delete (see closure report).

## H9. Phase 7 update (2026-12-12): AI hardening backlog, preserved and extended

Nothing here is closed by Phase 7. No row below was upgraded. CFG-01, CFG-02, CFG-06 and CFG-10 are not approved.

### H9.1 New intermittent failures (full first-run logs kept, cause unknown for both)

| Test | What happened | Log |
|---|---|---|
| P4-11 (`phase4:test`) | Phase 6, first regression run: got `busy` instead of `completed` (139/140). Rerun 140/140. | `evidence/PHASE6_regression_phase4_first_run_20261212.txt` |
| C7-10 (`core7:test`) | Phase 7, first run of the final regression chain: the two-worker concurrency check saw 0 documents indexed (it expects 1 or 2). Earlier core7 runs (11/11 twice, and 11/11 with real nomic embeddings) passed. See the Phase 7 closure report for the reruns. | `evidence/PHASE7_reg_core7_20261212.txt` |

The earlier entries (P4-01, P5-01, C4-05, R4-05, C5-07, phase5 2026-12-09) stay open in H3. Both new failures and most old ones look like timing problems when the machine is busy; this is a guess, not a finding.

### H9.2 Open AI items (carried, with the Phase 7 status)

| Item | Status after Phase 7 |
|---|---|
| H1 upload validation timeout under load | Open. Not touched. |
| H4 latency tail | Open. Not touched. |
| H7 local AI-service call failure | Open, undiagnosed. |
| Real-model clinical evaluation | **Open.** No clinician has reviewed any generated text. 13/16 is a verifier acceptance rate only. |
| Real-model usefulness evaluation | **Open.** |
| Model warm-up and readiness | Open. q01 to q03 got HTTP 503 while `qwen3:4b` was loading (19.9 s warm-up). Needs a readiness check before traffic. |
| Inference latency | Open. Median 17 s, 95th percentile 66 s on a CPU laptop. Not acceptable as a product target without hardware or a smaller model decision (CFG-01). |
| Large-corpus real-embedding indexing | Open. Real nomic embeddings were run for 4 synthetic documents (core7) and 17 (Phase 6). The service takes one request at a time. A large corpus was not tried. |
| Resource management | Open. Local Ollama holds one model in memory; no queue, no memory cap, no concurrency limit beyond one request. |
| Reports with more than 32 facts | Open (summary fact cap). |
| Histories with more than 20 reports | Open (history summary cap). |
| Page-level citations | Open. Citations point to a document and a quoted sentence, not a page number. |
| Generic labels read as measurements | Open. |
| 3 questions with no evidence found (q05, q06, q23) | Open (retrieval). |

### H9.3 New Phase 7 items that are not AI but are open
- Full-sharing cap of 100 documents is an engineering safety limit, not an approved policy.
- Category suggestions use simple rules (`rules-v1`); they only understand lab reports and prescriptions with clear words. No real-document accuracy was measured.
- Persisted indexing is behind `RAG_INDEX_STATUS=true`; the default is off. Backfill of old documents is not run.
- Rollback SQL for 0028 to 0032 was written, not rehearsed.

## H10. Phase 8 follow-up (2026-12-12)
| Item | Status |
|---|---|
| H7 | Cause found in code: single-slot Python service with instant 503 BUSY, hidden by the Node client. Optional queue and warm-up added (off by default for the queue). Not proven as the cause of the original 24-minute occurrence. Still open until measured with the real model. |
| H1 | Partly resolved (earlier fix: 503 on timeout). No timeout seen in 7 stressed runs. Production-sized test still needed. |
| H4 | Partly explained: per-record scope checks (fixed by 0033) and history-summary N+1 (open). |
| R5-06, R5-05, C7-07, C7-08, P4-11 | Test-side defects, fixed. See `PHASE_8_INTERMITTENT_FAILURES.md`. Not "resolved" until no recurrence in later runs. |
| C7-10, P2-13 | Not reproduced, cause unknown, diagnostics added. Open. |
| C8-01 | New. ECONNRESET to local mail sandbox under CPU load. Open. |
| P4-01, P5-01 | Probable slow-interpreter start-up. Open (environment). |
| C4-05 | No evidence. Open. |
| History-summary N+1 above ~1,000 shared documents | New, open. |
| Warm-up regression (C5-07) | Found and fixed in Phase 8 (my change). |
| Rollback SQL 0028 to 0034 | Now rehearsed on a disposable database. Not rehearsed on AWS. |
| `cross-spawn` advisory via `cross-env` | Open, low (Windows-only range, installed 7.0.6). |
