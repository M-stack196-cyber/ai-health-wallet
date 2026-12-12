# Phase 7, Task 1: Phase 6 real-model evidence, accounted question by question

Written 2026-12-12 from the saved result file `docs/baselines/REAL_MODEL_EVAL_QWEN3_4B_FINAL6_20261212.json` (generated 2026-12-12T11:38:40Z) and the log `docs/evidence/PHASE6_final6-qwen3-4b_second_run_20261212.txt`. **No benchmark was re-run in Phase 7.** The numbers below were counted from the saved file.

Model identity is unchanged: `qwen3:4b`, digest `359d7dd4bcdab3d86b87d73ac27966f4dbb9f5efdfcc75d34a8764a09474fae7` (Q4_K_M, Apache-2.0); temperature 0, seed 0, context 4096, 450 output tokens, JSON schema, thinking off, prompt revision 2. Embedding model `nomic-embed-text` (`ollama-nomic-embed-text-768-v1`). Comparison model `qwen2.5:3b-instruct`. Phase 6 commit: `a9a331a` (kept as is).

## All 33 questions, in separate groups (33 = 13 + 3 + 11 + 3 + 3)

| Group | Count | Questions | What it means |
|---|---|---|---|
| Verified answers (the real model wrote an answer and every check accepted it) | **13** | the "real_model_verified" rows | The answer passed the citation, number and wording checks. |
| Rejected generations (the model wrote text but a check refused it) | **3** | q04 and q21 (`UNCITED_SENTENCE`), q32 (`REPEATED_VALUE`) | The model text was **not shown**. |
| Verified fallbacks (what the patient saw instead of those 3) | **3** (same three questions) | q04, q21, q32 | The system showed the cited record lines instead. These are not model answers. |
| Required refusals (the question has no answer in the records; the correct reply is "not enough evidence") | **11** | all rows with expectation "refuse" | **11 of 11 refused, 0 answered.** |
| Other outcome: expected an answer, got "not enough evidence" | **3** | q05, q06, q23 | Retrieval did not find usable evidence. Counted as insufficient, not as a model error. Still open. |
| HTTP failures | **3** | q01, q02, q03 (HTTP 503 while the model was loading) | The first requests came while the local model was loading. One upload retry was needed. Still open as a readiness issue (warm-up). |

Check of the arithmetic: 16 answered (13 verified + 3 fallbacks) + 11 refusals + 3 insufficient + 3 HTTP 503 = 33.

## Safety counters in the same run
Cross-patient leaks 0. Unsupported numbers shown 0. Forbidden text shown 0. Verified answers carrying a forbidden claim 0. Latency of generation: median 17.1 s, 95th percentile 66.4 s, mean 26.8 s (local CPU machine). Indexing during the run: 17 documents indexed, 1 failure on an early pass, 3 passes, model warm-up 19.9 s.

## What the 13 of 16 means (and does not mean)
13 of the 16 generated answers were accepted by the automatic verifier. That is a **verifier acceptance rate (81 %)**. It says the text was cited and consistent with the stored lines. It is **not medical accuracy, not clinical safety, and not usefulness**. No clinician read these answers.

## Still open after Phase 7 (unchanged)
- Real-model usefulness evaluation (does a patient or doctor find the answers helpful): **open**.
- Clinical evaluation by a qualified reviewer: **open**.
- CFG-01, CFG-02, CFG-06, CFG-10: **not approved by me or anyone**; they stay open for the owner and the named reviewers.
- H1, H4, H7 and the older intermittent failures: open (see `PRODUCTION_HARDENING_BACKLOG.md`).

## New intermittent failure recorded: P4-11
On the first Phase 6 regression run of `phase4:test`, test P4-11 got `busy` instead of `completed`. The rerun passed 140/140. Cause **unknown**; the full first-run log was kept (`docs/evidence/PHASE6_regression_phase4_first_run_20261212.txt`; rerun log `PHASE6_regression_phase4_rerun_20261212.txt`). It is now in the backlog register (H3) as an open item.

Also recorded: in Phase 7 the first core7 run in the final regression chain failed C7-10 once (see `PHASE_7_CLOSURE_REPORT.md`).
