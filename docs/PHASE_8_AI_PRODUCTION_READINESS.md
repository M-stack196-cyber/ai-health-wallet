# Phase 8, Task 7 and Task 8: AI production readiness

Date 2026-12-12. Models are unchanged: generation `qwen3:4b`, embeddings `nomic-embed-text` (768 numbers). No CFG item is approved by this document. No patient data was sent anywhere; all runs used local Ollama and synthetic data. **All numbers marked MEASURED come from one 2013-class laptop (Intel i5-4300U, 2 cores/4 threads, 7.6 GB RAM, no GPU). They are not AWS numbers. Numbers marked ESTIMATED are engineering guesses and must be replaced by a measurement on the chosen instance.**

## 1. What was changed in Phase 8 (code, tested)
| Area | Change | Test evidence |
|---|---|---|
| Readiness | `GET /api/v1/health/ready` (no login, no patient data): `database`, `schema` (current / behind / unknown), `ai` (ready / warming / unavailable / not_configured). Returns 503 unless database and schema are fine and AI is not unavailable. | P8-07 in `prod8:test` 8/8 |
| Warm-up | The Python service sends one tiny embed and one tiny explain call at start (`RAG_WARMUP`, on by default when a real model is configured). `/health.warm` is `pending`, `ready` or `failed`. A request that arrives while warm-up runs **waits** (bounded by `RAG_QUEUE_WAIT_S`) instead of getting 503. | Python 31/31; C5-07 failed once on the first run because of this (see below), 8/8 after the fix |
| Queue / back-pressure | `RAG_QUEUE_DEPTH` (0 to 16, default 0 = refuse instantly as before) and `RAG_QUEUE_WAIT_S` (1 to 300, default 30). More waiting requests than the depth, or waiting longer, gives 503 `BUSY`. `/health` shows `busy`, `queued`. | Python tests 3 new |
| Index ledger | `RAG_INDEX_STATUS=true` (default off) records every document/model state with lease, back-off and failure counts. | P8-06 (60 docs, synthetic and real nomic) |

**Honest note on the warm-up regression.** My first warm-up version held the single slot, so the first real request got 503 BUSY. The first run of `c5:test` caught it (C5-07, 503 instead of 200; log `docs/evidence/PHASE8_reg_c5_test_20261212.txt`). I changed the rule (callers wait during warm-up), added a Python regression test, and the rerun was 8/8 (`PHASE8_reg_c5_rerun_after_warmup_fix_20261212.txt`). The failure was my own change, not an old intermittent one.

## 2. Measured behaviour (laptop)
| Item | Value | Source |
|---|---|---|
| `qwen3:4b` generation, one answer | median 17 s, p95 66 s | Phase 6 evaluation |
| Model load (cold) | 19.9 s | Phase 6 |
| `nomic-embed-text`, one document (chunks included) | 0.74 s per document (60 documents in 44.7 s) | P8-06 real run (`PHASE8_prod8_run12_indexing_real_nomic`) |
| Synthetic embeddings | 0.14 s per document | P8-06 run 11 |
| Ask question, retrieval only (synthetic) | 0.55 to 0.8 s | C5-08 |
| Concurrency | one request at a time per Python service | code, tests |
| Memory | qwen3:4b file is 2.5 GB; not separately measured while serving (no RSS measurement was taken) | `ollama list` size only |

## 3. Behaviour under each stress case
| Case | What happens now | Tested? |
|---|---|---|
| Cold start | Warm-up runs at service start; readiness says `warming`; requests wait up to 30 s | Unit tests with a stand-in model only. Not tested with the real model in Phase 8. |
| Second request while busy | Default: 503 BUSY at once. With `RAG_QUEUE_DEPTH>0`: waits. | Yes (stand-in model) |
| Model service down | Node client reports RAG_UNAVAILABLE; documents stay unindexed, ledger retries with back-off (30 s doubling to 1 h; 5 failures then 6 h); patient app keeps working | P8-06, core7 (synthetic) |
| Timeout | Python `timeout_s` and the Node client timeout (75 s in the Ollama test) both bound a request | existing tests |
| Fallback | No silent fallback to another model. If the AI is unavailable the answer is "unavailable", never an invented one. Gemini stays off (needs approval). | existing |
| Many documents | Indexing is a background loop, one at a time; 1,000 documents x 0.74 s is about 12 minutes of CPU on this laptop (ESTIMATED from 60) | not run at 1,000 |
| Many users asking at once | Each ask is up to 17 s (median) of exclusive model time. One service = about 3 to 4 answers per minute. This is the real limit. | arithmetic from measured median |

## 4. AWS recommendation (ESTIMATED; owner decision needed)
The deployed server (R10) already runs a `rag` container beside Postgres, API, worker and others on one EC2 instance. Instance size was not recorded; it must be confirmed before any model is added.

| Option | What it is | Estimated generation time | Estimated monthly cost (ap-southeast-2, on-demand, assumption: 730 h, list prices may differ) | Good for | Risk |
|---|---|---|---|---|---|
| A. Embeddings on CPU, no generation (keep summaries synthetic/off) | Small CPU instance (4 vCPU, 16 GB) | n/a | about USD 150 to 200 for a `m6i.xlarge`-class box (ESTIMATE) | Search and indexing only | No AI answers |
| B. CPU generation of qwen3:4b | 8 vCPU, 32 GB | probably 8 to 20 s per answer (ESTIMATE, newer cores than the laptop but still CPU) | about USD 300 to 400 | Pilot with a handful of users | Queueing at more than 3 to 4 users/minute |
| C. GPU instance | `g5.xlarge`-class (1 x 24 GB GPU) | probably 1 to 4 s (ESTIMATE) | about USD 1,000 to 1,400 if left on 24x7 | Real use with many users | Cost; must stop it when idle |
| D. Hosted model | Approved provider through an approved data agreement | provider-dependent | per-token | Lowest effort | **Blocked: sends patient text outside the system; needs CFG-01 and privacy approval; not used.** |

Recommendation: do **A first** (it is enough to prove indexing, search and the ledger on AWS), then measure option B on a rented instance for one day before choosing between B and C. This is a recommendation, not an approval. Whether summaries may use any generated text is a clinical decision (CFG-01, CFG-06, CFG-10) that is still open.

## 5. Verifier (semantic grounding) review
Method: `backend/src/prod8/verifier-probe.test.ts` feeds 21 hand-made adversarial answers (synthetic quotes) to the existing grounding verifier and checks the expected accept/reject decision.

| Risk | Result before | Fix |
|---|---|---|
| Negation flipped ("no fever" turned into "fever", and the reverse) | **Gap found:** a negated quote could support a positive sentence | Per-clause negation check, rejected as `NEGATION_MISMATCH` |
| Hedged evidence stated as certain ("possible pneumonia" becomes "pneumonia") | **Gap found** | Sentence must keep a hedge, else `UNCERTAIN_EVIDENCE_OVERSTATED` |
| Unit confusion (`g/dL` accepted when the quote said `mg/dL`) | **Gap found:** substring match | Whole-token unit match |
| Wrong number, invented number, number from another citation | already rejected | none |
| Medication attributed to the wrong person or a stopped drug stated as current | rejected in probe cases by the existing quote/number/entity checks, **but only for the cases tried** | none; not proven in general |
| Contradiction between two quotes | already rejected when one sentence mixes values across citations | none |
| Prompt injection inside a document ("ignore the rules") | The model only sees quotes; the verifier checks the output against quotes, so injected text cannot add facts; P8-08 and Phase 6 tests cover retrieval isolation | existing |

Results: probe 21/21 expected outcomes after the fixes; the old unit suite is still 13/13. **Not measured:** the effect of the stricter checks on the real-model acceptance rate (baseline 13/16 in Phase 6). That benchmark was not re-run on purpose (laptop cost). Passing the verifier is a safety filter, **not** clinical approval.

## 6. Task 8: summary limits, non-breaking improvements and compatibility plan
| Limit | Today | Non-breaking improvement done or possible | Breaking change plan |
|---|---|---|---|
| More than 32 facts in one source | The strict catalogue refuses the whole summary (it never cuts silently). | No code change in Phase 8. Possible: a clear "too long for a summary" reason shown to the patient (frontend text). | Raising 32 or splitting into parts changes the summary contract (`catalogue v4`). Plan: add `catalogue v5` with `parts[]`; v4 clients keep reading old summaries; both versions served for one release; version stored per summary. Needs an owner decision and re-verification. |
| History with more than 20 reports | The 20 most recent are summarised; the answer states how many were left out (P4-11). | Already honest. | Paging the history (`after` cursor) is additive; a "summary of summaries" is a clinical-wording decision (CFG-10). |
| Page-level citations | Citation = document + quoted sentence. | Possible: store the page number from OCR when it exists (new nullable column). Not done: the frontend does not show it and it was not requested. | Changing the citation shape is breaking; add a field, never rename. |
| Generic labels read as measurements | Open. | None safe without clinical review. | Keep open. |

No Phase 8 change was made to the limits. They remain **PARTIAL** in the tracker.

## 7. What is still not known
* Real-model clinical quality and usefulness (needs a clinician; CFG-10).
* Real-model concurrency and memory on AWS.
* Whether the queue should be turned on (default off).
* Large-corpus real-embedding indexing beyond 60 documents.
