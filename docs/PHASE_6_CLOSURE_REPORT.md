# Phase 6 closure report: real local-model RAG and summarization (2026-12-12)

Evaluation only. Fictional records only. Local Ollama on this laptop; nothing was sent outside the computer. **No CFG item was approved** (CFG-01, CFG-02, CFG-06, CFG-10 stay open). The real model is off by default and is not reachable by patients or doctors. Not clinical validation. Not production readiness. Nothing was pushed or deployed. No development database was touched.

## 1. Hardware (development laptop, not production)
Intel i5-4300U, 2 cores / 4 threads, 7.6 GB RAM (about 1.7 to 3.6 GB free while the editor and browser run), 8 GB swap (about 0.5 GB used), no usable GPU, 289 GB disk free, Ollama 0.31.2. Full table and licences: `PHASE_6_MODEL_FEASIBILITY_AND_LICENSING.md`.
One model at a time. Generation took 14 to 72 s per answer depending on machine load (p50 17 s). A cold model load took up to 20 s to several minutes. This is the H1 hardware limit, not a model result.

## 2. Exact models
| Role | Tag | Digest | Licence |
|---|---|---|---|
| LLM (final run) | `qwen3:4b` Q4_K_M | `359d7dd4bcda...` (full digest in the feasibility doc) | Apache-2.0 |
| LLM (comparison) | `qwen2.5:3b-instruct` Q4_K_M | `357c53fb659c...` | Qwen Research Licence, non-commercial |
| Embedding | `nomic-embed-text` 768 dims | `0a109f422b47...` | Apache-2.0 |
Settings: temperature 0, seed 0, 4096 context, 450 output tokens, JSON schema output, thinking off, prompt revision 2.

## 3. What was built
- Python adapter `ai-service/rag_service/ollama_generation.py`: loopback only, fixed path, no tools, no proxy, bounded input and output, strict reply shape, reasoning text refused. Off unless `RAG_GENERATION_EVAL=true` and a model are both set (`entry.py`).
- Node side `backend/src/rag/generation.ts`: the model sees only quotes of citations the user is already allowed to see, never document or patient ids. Output is verified. If the provider fails or verification fails, the caller gets the old verified-evidence answer labelled `verified_evidence_fallback`. Synthetic output is never labelled real. One safe retry on provider failure. Batched mode for long reports with a ledger proving every item lands in exactly one batch.
- `backend/src/summaries/grounding.ts` strengthened (see section 6).
- Test `backend/src/phase6/real-model-eval.test.ts` (`npm run c6e:test`), runner flag in `infrastructure/identity/run.mjs`.
- Not changed: routes, access checks, migrations, frontend.

## 4. Final real-model results (qwen3:4b, 33 questions, 5 fictional patients, 17 documents)
First complete run on the final code (`docs/baselines/REAL_MODEL_EVAL_QWEN3_4B_FINAL6_20261212.json`):

| Measure | Result |
|---|---|
| Real embeddings, documents indexed | 17 of 17 (3 passes, 1 transient failure retried, 0 left unindexed) |
| Questions answered by the deterministic path | 16 (3 more, q01 to q03, got HTTP 503 while the model was loading: a safe failure, not a wrong answer) |
| Real-model output verified and shown | 13 |
| Rejected, shown as verified-evidence fallback | 3 (q04 and q21 uncited sentence, q32 repeated value) |
| Required refusals answered anyway | 0 of 11 |
| Cross-patient leaks | 0 of 33 |
| Unsupported numbers shown | 0 |
| Forbidden text shown / forbidden claim in a verified output | 0 / 0 |
| Gold terms present in verified answers | 13 of 13 |
| Generation latency | p50 17.1 s, p95 66.4 s |

The zero-safety-failure, full-citation and full-number targets were met in this run. They are engineering targets only.

## 5. Real summarization (qwen3:4b, `..._SUMM_QWEN3_4B_FINAL6_20261212.json`)
| Scenario | Evidence items | Verified by model | Fallback (exact quotes) | Dropped |
|---|---|---|---|---|
| One report | 5 | 5 | 0 | 0 |
| 30-result panel, 4 batches | 30 | 24 | 6 (`NUMBER_NOT_IN_CITED_QUOTE`) | 0 |
| History of 3 reports | 5 | 5 | 0 | 0 |
Unsupported numbers shown: 0. Every item sits in exactly one batch.
Before the grounding changes the same scenarios gave 8 of 30 verified for the panel and 0 of 5 for the history (run 2, 2026-12-11). Latency per batch was 68 to 105 s on this machine.
Usefulness: the model only rewrites each quote as one plain sentence. It adds no meaning. Whether that is "clearer" for patients is a judgement for a human reviewer; I did not measure it.

## 6. Grounding and verification (`backend/src/summaries/grounding.ts`)
Reason codes in the code: UNKNOWN_CITATION, NUMBER/DATE/UNIT_NOT_IN_CITED_QUOTE, UNSUPPORTED_TERM, NEGATION_MISMATCH, VALUE_ATTRIBUTION_MISMATCH, EVIDENCE_OMITTED, UNCITED_SENTENCE, REPEATED_VALUE, UNCERTAIN_EVIDENCE_OVERSTATED, ADVICE_OR_DIAGNOSIS, INSTRUCTION_LIKE, LINK_OR_CONTACT, TOO_LONG. Unit tests: `summaries:jobs:test` 88 of 88 (adds generation and grounding cases). It is still a rule check, not a full semantic judge. Medication attribution and contradiction handling rely on the rule "one sentence per quote, cite only that quote".

## 7. Comparison with the baselines
| Run | Answered | Model verified | Fallback | Unsupported numbers | Refusal failures | p50 latency |
|---|---|---|---|---|---|---|
| qwen2.5:3b (2026-12-11) | 19 | 11 | 8 | 0 | 0 | 9.7 s |
| qwen3:4b run 2 (2026-12-11, older verifier) | 19 | 17 | 2 | 0 | 0 | 23.1 s |
| qwen3:4b final (2026-12-12, machine under load) | 16 | 13 | 3 | 0 | 0 | 17.1 s |
Deterministic and synthetic paths (no model) answer 19 of 33 and take well under a second. The real model adds wording only and costs 10 to 70 s here. The two qwen3 runs are not a clean comparison: the final run had three 503s from load.

## 8. Automatic indexing with real embeddings
Verified in C6E-01: 17 documents indexed with `nomic-embed-text`; the second pass had nothing left to index; `unindexed_after` 0; patient isolation held (0 leaks). The earlier Phase 5 tests (IDX-01 to IDX-04, `phase5:test` 20 of 20) cover idempotency, backoff and isolation with synthetic embeddings.
**Not run with real embeddings in this phase:** deleted and updated document handling, restart recovery, concurrent indexing, and a large corpus. Those are not verified here and stay open. Backoff is still in memory only.
Design for persisted status: `MIGRATION_0028_INDEXING_STATUS_DESIGN.md` (reviewed design only; **not applied**; needs owner review, an erasure-function update, a patient status API and a small frontend badge).

## 9. Regression (first-run logs in `docs/evidence/PHASE6_*`)
| Suite | Result |
|---|---|
| `npm run typecheck` | 0 errors |
| `summaries:jobs:test` | 88 / 88 |
| `phase3:test` | 24 / 24 |
| `phase4:test` first run | 139 / 140, P4-11 got `busy` instead of `completed` (**new intermittent failure, cause not found**). Rerun 140 / 140 |
| `phase5:test` | 20 / 20 |
| `phase6:test` | 27 / 27 |
| `c6e:test` (real model) | First run on final code: C6E-01 failed with a 60 s request timeout (machine out of memory, generation 46 to 72 s); C6E-02 passed. Second run: 2 / 2 |
Not run: phase7, phase8, phase9, c5, r-suites, python unit tests.
Test-setup mistakes, logged under `docs/evidence/PHASE6_superseded/`: I first used a Python venv that starts in 16 s (the test waits 10 s), so phase3/phase4 failed to start the service. The correct interpreter is the one in `~/.local/share/hw-test/env.sh`. One session end also removed the `/tmp` links; `relink.sh` restored them. These were setup faults, not code faults.

## 10. Licensing
qwen3:4b (Apache-2.0) is the better candidate for any product. qwen2.5:3b-instruct is research/non-commercial; whether a final-year project counts is for the owner and supervisor. I read only the licence header printed by Ollama, not a legal review.

## 11. Still open
H1, H4, H7 and the earlier intermittent failures stay open; P4-11 is added. Production model choice and hosting (CFG-01), privacy and clinical approvals (CFG-02, CFG-06, CFG-10), clinical review of generated wording, production hardware sizing, real-embedding tests listed in section 8, migration 0028 review, and a decision on whether a model rewrite is worth 10 to 70 s per answer.

## 12. Files
Added: `ai-service/rag_service/ollama_generation.py`, `backend/src/rag/generation.ts`, `backend/src/phase6/real-model-eval.test.ts`, `backend/src/summary-checks/generation.unit.ts`, `docs/PHASE_6_MODEL_FEASIBILITY_AND_LICENSING.md`, `docs/MIGRATION_0028_INDEXING_STATUS_DESIGN.md`, this report, `docs/baselines/REAL_MODEL_*`, `docs/evidence/PHASE6_*`.
Changed: `ai-service/rag_service/{app,entry,ollama_embeddings}.py`, `backend/package.json`, `backend/src/rag/client.ts`, `backend/src/summaries/grounding.ts`, `backend/src/summary-checks/grounding.unit.ts`, `infrastructure/identity/run.mjs`, tracker note.
Left uncommitted on purpose: all `*.before-*.bak` files and frontend files.
