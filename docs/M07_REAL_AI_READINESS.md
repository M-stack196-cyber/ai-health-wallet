# M07 Real-AI Readiness (Phase 4)

Date: 2026-12-11. Status: **no real generative model is active. Nothing here approves one.**

## 1. Five different things (do not mix them up)

| Level | What it is | State today | Evidence |
|---|---|---|---|
| 1. Deterministic extraction | The backend reads the report text and copies exact lines, numbers and units with their byte positions (`backend/src/summaries/catalogue.ts`, `catalogueVersion english-report-catalogue-v4`). | Working. Tested locally. | `m07.unit.ts` (19 tests), `phase4:test` |
| 2. Synthetic generation | A fake provider (`synthetic-fake` / `extractive-fixture`, model_revision `3`) that only repeats the extracted facts. The Python service renders fixed wording. | Working. It is a stand-in, not a model. | `ai-service/summary_service/` |
| 3. Real generative model run | A real LLM writes text from the report. | **Not done.** No provider is connected. | none |
| 4. Local model evaluation | `ai-service/summary_benchmark/ollama_local.py` can run a small local Ollama model on synthetic records, offline, against pinned scenarios. | Tooling exists. A tiny local model (deepseek-r1:1.5b) was seen installed. **No claim is made about its quality in this phase.** | `ai-service/tests/test_ollama_local.py` |
| 5. Production activation | A real model serving real patient records. | **Blocked.** | see section 3 |

Nothing in levels 1 and 2 may be quoted as the performance of a real model. All Phase 4 numbers are for the deterministic path only.

## 2. How a real model would plug in (the path already exists)

1. Implement a provider that takes the same `SummaryInputV1` (source text and the catalogue facts) and returns a `SummaryOutputV1`.
2. The output is still checked by the same validators (TypeScript `summaries/validation.ts` and Python `summary_contracts/validation.py`). Any quote that is not an exact byte range of the source, any invented number, any free text outside the contract is refused.
3. The recipe (prompt hash, provider, model id, revision) goes into the pipeline fingerprint. A new recipe creates an independent job. An old job with a different catalogue is refused with `CONFIG_CONFLICT`. That is why the revision was bumped from `2` to `3` when the catalogue changed in this phase.
4. Rendering stays deterministic. A model cannot add wording that reaches the patient.

So a real model could only choose from, and order, facts that were already proven to exist in the source. This is a strong safety design, but it also limits what a model can add. Whether that is enough for the product is an owner decision.

## 3. Exact blockers for levels 3 to 5

| Blocker | Needed to unblock |
|---|---|
| CFG-01 (AI provider choice) | Owner and supervisor decision on the provider. Not self-approved. |
| CFG-10 (quality thresholds) | Approved numeric thresholds for factual consistency, omissions and so on. None were invented in this phase. |
| Privacy and security review | Written approval before any medical text leaves the local machine. No hosted provider was enabled. No medical data was sent outside. |
| API key and budget | A real key kept in the secrets store, never in the repo. |
| Contract v2 (optional) | Page numbers, a "truncated" code and a higher fact cap need a new pinned schema, re-pinned evaluation and requalification. Not started. |
| Clinical review of the evaluation set | A clinician-reviewed set of fictional records. Our set is developer-written. |
| Machine capacity (H1) | Resource isolation and concurrency limits, still open in the hardening backlog. |

## 4. What was done independently of those blockers

- Strict extraction with no silent omissions (long lines, noisy OCR, conflicts, flags and ranges).
- Longitudinal timeline assembly (`summaries/timeline.ts`) with no trends.
- Tests for all of it, on fictional text only.

## 5. What was not done

- No hosted model call, no real key, no real patient data.
- No local model quality claim.
- No approval of any CFG item.
