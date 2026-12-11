# Phase 5 Closure Report: Real AI readiness and automatic indexing

Date: 2026-12-11. Written for the owner (a student), in simple English.
**No real generative model was enabled or run. No CFG item was approved. Nothing was pushed or deployed. No patient data left this computer. Neither dev-database cleanup was run.**
Commit 0fc08a7 and all Phase 3, 3.1 and 4 work are preserved.

## 1. Targeted Phase 4 outstanding verification
| Item | Result |
|---|---|
| 3 blocked Python tests | Cause: `jsonschema` was declared in `ai-service/requirements-test.txt` (4.10.3) but not installed in the test Python. I installed exactly that pinned version into the test venv only. The 3 tests now **pass (3/3)**. Log: `PHASE5_blocked3_python_tests_first_run_20261211.txt`. No repo file needed changing. |
| `summaries:evaluate` | The `--receipt` argument is by design (it writes a receipt into a private 0700 folder, exclusive create). The npm script cannot run bare. I ran the authorized runner with a receipt: **42/42 scenarios met, passed**. The receipt itself says `synthetic_only: true`, `clinical_validation: false`. File: `PHASE5_summary_offline_evaluation_receipt_20261211.json`. Not a real-model result. |
| RAG benchmark after the Phase 4 row-matching change | 20 patients, 1,551 documents, 207 questions. Synthetic and Ollama runs both **passed** and both match the Phase 3.1 baselines on all 207 rows (**0 content differences** after ignoring random ids and timings). Logs: `PHASE5_benchmark_{synthetic,ollama}_first_run_20261211.txt`; results: `docs/baselines/RAG_LARGE_CORPUS_POST_PHASE4_{SYNTHETIC,OLLAMA}_20261211.json`. Latency was not compared (H4 stays open). |

## 2. Current real AI implementation assessment
See `PHASE_5_REAL_AI_AND_INDEXING_ASSESSMENT.md` section 1. Short version: real local embeddings (Ollama nomic-embed-text, owner-decided) exist; a Gemini adapter exists but only picks citation ids and is off; LangChain/LangGraph is used without any LLM; **no model writes patient-facing text anywhere**.

## 3. Provider comparison and candidates
`AI_PROVIDER_DECISION_PREPARATION.md`. Candidates for evaluation only: keep nomic-embed-text (768); a 3-4 billion parameter instruction-tuned local model for fictional-data tests; a model host inside the same cloud account as the product assessed on paper. Outside-product statements were not web-checked and are marked as needing verification. I quoted no prices.

## 4. Decisions only the owner can make
CFG-01 (provider, model, data handling, region), CFG-02 (approve nomic-embed-text 768 and re-index plan for real data), CFG-10 (targets for a real model and who reviews gold answers), CFG-06 (clinical wording), and a written privacy decision on whether record text may leave the server. Table in the provider document, section 4. I approved none.

## 5. Automatic indexing execution path
Upload, validation, storage, OCR, extraction were already automatic. **Chunking, embedding and vector storage were not**: they ran only on a manual call or on the patient's first question, inside the request, with errors swallowed and no status. Details in the assessment, section 2.

## 6. Independently completed improvements
- `backend/src/rag/indexer.ts` (new): bounded automatic indexer reusing the existing, tested index path. Idempotent (replace in place, no duplicates), patient-scoped, active accounts only, round-robin, 3 documents per pass, in-memory exponential backoff (30 s to 1 h), counts-only reports.
- `backend/src/production-worker.ts`: runs it every 10 s **only if `RAG_AUTO_INDEX=true` and `RAG_SERVICE_URL` is set**. Off by default. It calls only the local chunk/embedding operation.
- `backend/src/summaries/grounding.ts` (new): provider-independent checker for model-written text: every sentence needs a known citation; numbers, units and dates must be in the cited quote; no advice, diagnosis, severity labels, links or instruction-like text unless the record says it. Not connected to any user path yet.
- No migration. No change to dimensions or model defaults.

## 7. Remaining real AI generation gaps
A free-text provider adapter (must wait for CFG-01), wiring the verifier between model and user, fixed fallback on any rejection, real-model fictional evaluation, doctor-scope tests for that path.

## 8. Remaining medical summarization gaps
Designs, dependencies and approvals for >32 facts, >20 reports, page citations (breaking contract v2) and generic-label measurements are in the assessment, section 4. None was started. The "Report 0" line still becomes a unit-less measurement (pre-existing).

## 9. Evaluation evidence
Benchmarks and receipt above; indexer and verifier tests below. A real-model evaluation plan is in `REAL_AI_EVALUATION_PLAN.md` and **has not been run**.

## 10. Tests executed (first-run logs kept in `docs/evidence/PHASE5_*`)
| Suite | Result |
|---|---|
| typecheck | clean |
| `phase5:test` (16 existing + IDX-01..04) | 20/20 |
| `summaries:jobs:test` (adds grounding G-01..G-08) | 75/75 |
| 3 previously blocked Python tests | 3/3 |
| Offline summary evaluation | 42/42 (synthetic) |
| Benchmarks synthetic and Ollama | pass; 0 content differences vs baseline |
Not repeated (unrelated to these changes): phase4, phase6, phase7, c9, c5.
One problem along the way: an earlier tool call returned a harmless exit code from a missing-file check; no test failed on a first run in this phase.

## 11. Files modified or added
Code: `backend/src/rag/indexer.ts`, `backend/src/production-worker.ts`, `backend/src/summaries/grounding.ts`, `backend/src/phase5/phase5.test.ts`, `backend/src/summary-checks/grounding.unit.ts`.
Docs: `PHASE_5_CLOSURE_REPORT.md`, `PHASE_5_REAL_AI_AND_INDEXING_ASSESSMENT.md`, `AI_PROVIDER_DECISION_PREPARATION.md`, `REAL_AI_EVALUATION_PLAN.md`, tracker note, baselines and evidence files.
Environment (not in git): installed `jsonschema==4.10.3` in `~/.local/share/hw-test/python`.

## 12. Outstanding risks and blockers
CFG-01/02/10/06 and the privacy decision; indexer backoff is lost on restart and there is no patient-visible indexing status (needs a migration, number 0028); the indexer was tested with synthetic embeddings only (not with Ollama or at scale); H1, H4, H7 and the intermittent P4-01, P5-01, C4-05 failures stay open; the two dev-database patients are untouched and the cleanup script is unchanged and unexecuted.

## 13. Recommended next steps
1. Owner decides CFG-01/02/10 and the privacy question.
2. Then: free-text adapter behind the verifier, a fictional real-model evaluation, a status migration for indexing, and the >32 facts / >20 reports designs.
