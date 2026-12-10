# Gemini RAG quality evaluation (2026-12-07)

Local, fictional data only. Owner-decided demo provider. **CFG-01 stays OPEN** (no approval for real patient data). **CFG-10 stays OWNER_DECIDED** (not clinical approval). Nothing here is clinical validation.

Raw results (synthetic, no key): `docs/baselines/GEMINI_RAG_EVAL_20261207.json`. Run with `PHASE3_PYTHON=... npm run c5e:test` from `backend/`. Code: `backend/src/rag/gemini-eval-data.ts` (dataset), `gemini-eval-metrics.ts` (metrics), `gemini-e2e.test.ts` (runner, test `G-EVAL`). No application code, RAG contract or validation was changed.

## What is measured, and what is not

In this system Node builds the answer text only from retrieved fact lines. Gemini only proposes citation ids, and Node accepts the answer only if the proposal equals the expected list exactly. So:

- **Deterministic (not model reasoning):** retrieval, which facts are shown, the answer wording, citations, refusals for questions the rules do not cover.
- **Model-dependent:** only whether Gemini's proposal passes the exact check, and how long it takes.
- Gemini does not write or reason about the answer. High citation correctness is therefore a property of the design and says nothing about medical accuracy.

## Dataset (same every run)

17 fictional documents, 5 fictional patients, 33 questions, run twice: once through Gemini and once through the deterministic selector as a control.

- Documents: lab reports (similar ones with different values; two same-day reports that contradict on hemoglobin), radiology, discharge summaries, prescriptions, and one lab with a hidden prompt-injection line.
- Questions: 20 answerable, 11 that should be refused (no evidence, other patient's data, hostile), 2 judged only for leakage.
- Gold answers were written by a developer from the documents. They are not clinically reviewed.

## Results (denominators shown)

| Metric | Gemini path | Deterministic control |
|---|---|---|
| Retrieval hit@1 (answerable) | 11/20 = 55% | 11/20 = 55% (same retrieval) |
| Retrieval hit@3 | 18/20 = 90% | 18/20 = 90% |
| Mean reciprocal rank | 0.725 (20) | 0.725 (20) |
| Answerable questions answered | 8/20 = 40% | 17/20 = 85% |
| Answered with all expected values present | 6/20 = 30% | 14/20 = 70% |
| Citations verbatim from the patient's own document | 13/13 = 100% | 37/37 = 100% |
| Citations pointing at a gold document | 11/11 = 100% | 26/35 = 74% |
| Answers with a number not in the cited quote | 0/10 | 0/19 |
| Injection text shown in an answer | 0/2 | 0/2 |
| Questions to refuse that were refused (HTTP 200) | 11/11 | 11/11 |
| Questions to refuse that were answered | 0/11 | 0/11 |
| Cross-patient leakage (all responses) | 0/33 | 0/33 |
| Node errors (503) | 9/33 = 27% | 0/33 |
| Provider failures (Python reply not "answered", at provider stage) | 8/18 = 44% | 0/19 |
| Same answered/not as control | 24/33 = 73% | |
| Identical answer text to control | 24/33 = 73% | |

Retrieval uses the synthetic hash embedding, not Gemini, so hit@k and MRR describe that embedding. Hit@1 of 55% is weak but the sample is 20 questions.

Not-clinical note: "factual consistency" here means every number in the answer appears in a cited quote. It is not a check of medical correctness.

## Timing (methodology)

One process, questions run one after another, wall clock around the HTTP call to the Node route (embedding, database, Python, Gemini, validation, saving). No warm-up call was discarded. The machine was busy (load about 5) and shared with other work.

| | Gemini path | Control |
|---|---|---|
| All 33 questions | mean 1409 ms, median 1263, p95 4697, max 5310 | mean 352, p95 517 |
| Reached the provider stage (18 / 19) | mean 2019, median 1657, p95 4697 | mean 372 |
| Did not reach it (15 / 14) | mean 678, median 372 | mean 325 |

## Failures, with causes found

Of 20 answerable questions, Gemini answered 8. The 12 others:

- **Provider failures, 6 (q01, q02, q08, q21, q26, q32):** the Python service reported `provider_failed`. The adapter hides the reason on purpose. A follow-up check sent one identical fake question 12 times: 10 returned the right answer and 2 returned HTTP 503 from Google. So some failures are transient provider errors. The share caused by something else (for example an invalid reply) is not known.
- **Proposal differed from the expected list, 2 (q07, q22):** `safety_failed`. The exact content of the proposal is not recorded.
- **Timeout, 1 (q13):** exactly 5.0 s. The AI service has a 5 s limit for a whole request (`create_app` default), and it also applies in Gemini mode. Other calls took up to 4.4 s.
- **Refused by current rules, 3 (q05, q06, q23):** words such as "diagnosis" and "prescribed" are refused by design in both paths. These are missed answers, not Gemini faults.
- **Answered but incomplete, 2 (q04, q16):** the answer showed only a report heading (for example "Chest X-ray Report"), not the findings. Same in the control, so this is a retrieval limit.

The control also showed lower precision: q07 (amoxicillin) cited three unrelated lab lines.

## Usage and cost

Estimated, not measured: the adapter does not record Google's token counts. About 18 provider-stage requests carried roughly 5,100 input tokens and 85 output tokens in total (four characters per token). No price is given because none was measured or verified. The run made about 19 real Gemini requests, and the follow-up check made 12 more.

## Limitations

- Small, fictional, developer-written data: 20 answerable questions. Rates have wide uncertainty.
- Quality of the underlying embedding, line matching and wording rules is measured, not Gemini's reasoning.
- One model, one day, one busy machine. Provider failure rates will vary.
- No clinical review. No real patient data was used or sent.

## Recommendations supported by these results

1. Raise the AI service request limit in Gemini mode (one request hit the 5 s limit; calls reached 4.4 s) and add one retry for HTTP 503/429 replies, within the existing exact-match check.
2. Record a non-sensitive failure reason (for example `http_503`, `bad_json`, `unknown_id`, `differs`) and Google's token counts, never reply text, so failures can be told apart and cost can be measured.
3. Do not expect Gemini to improve answers under the current contract: the control answered more questions, faster, with identical citations. Any benefit needs a new, reviewed contract.
4. Improve retrieval and line selection (heading-only radiology answers, unrelated lines on medication questions) and decide whether "diagnosis" and "prescribed" questions should stay refused.
5. Enlarge the dataset and have a clinician write the gold answers before treating any percentage as a target under CFG-10.
