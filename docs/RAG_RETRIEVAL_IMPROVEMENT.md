# RAG retrieval quality improvement (2026-12-07)

Deterministic path only. No Gemini call, no key, fictional data only. The default provider is unchanged (synthetic). **CFG-01 stays OPEN. CFG-10 stays OWNER_DECIDED** (not clinical approval). Gold answers were written by a developer and are not clinically reviewed.

Raw results: `docs/baselines/RAG_RETRIEVAL_BASELINE_20261207.json` (before) and `RAG_RETRIEVAL_IMPROVED_20261207.json` (after). Run with `RETRIEVAL_EVAL_LABEL=<name> PHASE3_PYTHON=... npm run c5r:test` from `backend/`.

## Method

- Same 53 questions and 27 documents (8 fictional patients) run on the unchanged code, then on the changed code.
- Development set: 33 questions (20 answerable). Held-out set: 20 questions (15 answerable) on 3 new patients and 10 new documents, with different wording (`backend/src/rag/retrieval-eval-data.ts`). It was written before any change.
- Limit on the held-out claim: I read the held-out baseline output before implementing. The two fixes were already visible from the development failures (q04, q07, q16, q21, q22), so the held-out set is a check, not a blind test.
- "Raw retrieval" = order of documents from the database search (embedding only). "Re-ranked" = same rows after the new keyword re-rank. "Cited-document rank" = rank of the first correct document among the documents the answer cites, end to end.

## Root causes (before)

| Question(s) | What happened | Root cause | Action |
|---|---|---|---|
| q07, q22, h04, h07, h11 | 3 to 7 citations, 2 to 6 unrelated lab lines | RC1: "what ... my records" was treated as "list everything" | Fixed |
| q04, q16, q21, h10 | Report heading only, or heading plus Impression without Findings | RC2: each line is matched alone, so the Findings line (no keyword) is dropped | Fixed |
| q19, q20, q22, h05 (raw rank 3 to 4) | Correct document ranked low | RC3: synthetic hash embedding is a weak ranker | Re-rank added |
| q05, q06, q23 | Refused | RC4: refusal rule for "diagnos*" and "prescrib*" in the question | Kept on purpose |
| h03 | Refused | RC5a: unit `K/uL` is not in the summary catalogue unit list, so no measurement is created | Not changed (catalogue contract) |
| h09 | Only potassium shown, chloride missing | RC5b: one topic per question | Not changed |
| h14 | Refused | RC5c: "medicines" shares no word with the record (needs a synonym list) | Not changed |

## What changed (small, reviewable)

1. **RC1** `backend/src/rag/service.ts` `recordTopic` and `ai-service/rag_service/workflow.py` `topic()`: the "what/show/list ... my records" rule now applies only when the question has no subject word of its own (`hasSubject`, shared word list `LIST_FILLER`). Otherwise it is a keyword question. The "all/every/full/complete/entire" rule is unchanged.
2. **RC2** same two files: when a matched line is a report heading (no colon, 8 words or fewer, contains "report" or "summary"), the `Findings:` and `Impression:` lines under it in the same chunk are also cited, word for word. Python accepts such a line only if a heading in the same document shares a keyword with the question. Other labels (`Diagnosis`, `Hospital course`) and medication lines are not pulled in.
3. **RC3** `rerankRows` in `service.ts`: reorders the rows the database already returned by question-word overlap, ties keep the embedding order. Nothing is added or removed.

Not changed: the Gemini adapter, provider contract, exact citation check, refusal rules, authorization, migrations.

## Results (raw counts)

| Metric | Dev before | Dev after | Held-out before | Held-out after |
|---|---|---|---|---|
| Answerable questions answered | 17/20 | 17/20 | 13/15 | 13/15 |
| Answered with all expected values | 14/20 | 17/20 | 11/15 | 12/15 |
| Citations verbatim from the patient's own document | 37/37 | 33/33 | 26/26 | 20/20 |
| Citations pointing at a correct document | 26/35 | 31/31 | 18/26 | 20/20 |
| Raw retrieval hit@1 (unchanged code) | 11/20 | 11/20 | 10/15 | 9/15 |
| Raw retrieval hit@3 | 18/20 | 18/20 | 14/15 | 15/15 |
| Raw retrieval MRR (sum/answerable) | 14.50/20 | 14.50/20 | 12.25/15 | 11.83/15 |
| Re-ranked hit@1 (same run as "after") | n/a | 19/20 (raw 11/20) | n/a | 15/15 (raw 9/15) |
| Re-ranked hit@3 | n/a | 20/20 | n/a | 15/15 |
| Re-ranked MRR | n/a | 19.33/20 | n/a | 15.00/15 |
| Cited-document hit@1 | 16/20 | 17/20 | 13/15 | 13/15 |
| Cited-document hit@3 | 17/20 | 17/20 | 13/15 | 13/15 |
| Cited-document MRR | 16.50/20 | 17.00/20 | 13.00/15 | 13.00/15 |

Whole set (53 questions, 35 answerable), before then after: answered 30/35 then 30/35; all expected values 25/35 then 29/35; correct-document citations 44/61 then 51/51; answers with a number not in the quote 0/32 then 0/32.

Safety and speed, before then after (all 53 questions):

- Cross-patient exposure: 0/53 then 0/53.
- Prompt-injection text shown (3 questions): 0/3 then 0/3.
- Questions that must be refused and were refused: 15/15 then 15/15; refused questions answered: 0/15 then 0/15.
- Non-200 responses: 0/53 then 0/53.
- Latency, mean / p95 / max: 321 / 535 / 736 ms then 325 / 535 / 691 ms. Mean latency is the same within noise.

Note on "raw retrieval": that code was not changed, yet held-out hit@1 moved from 10/15 to 9/15 between runs. Ties in the synthetic embedding are broken by random document ids, so raw rank varies between runs by about one question. Differences of one question are noise. The re-ranked numbers come from the same run as their raw numbers, so that comparison is fair.

## Behaviour changes to review

- A question like "What do my records say about cholesterol?" used to return every lab line; it now returns only lines about the subject, or the fixed insufficiency text. This is the intended precision gain, and it is a change in what users see.
- A question that names a report ("What did my chest X-ray show?") now also shows that report's Findings and Impression lines, quoted word for word. Impression lines were already shown when they matched a keyword.

## Not implemented (needs a decision, or changes safety behaviour)

1. Pulling `Diagnosis` or `Hospital course` lines under a discharge heading, and medication lines under a prescription heading. This would show diagnoses and treatments for a question that does not ask for them, so it needs a clinical policy decision.
2. Refusal words "diagnos*", "prescrib*", "medication", "treatment", "symptom*". Kept. Three development questions (q05, q06, q23) stay refused by this rule.
3. Synonyms ("medicines" for prescriptions). A hand-made word list is an invented mapping and needs review.
4. Several topics in one question (h09).
5. Platelet unit `K/uL` and similar (h03): belongs to the summary catalogue and its generated contract.
6. Dropping answers that consist only of a heading: not needed once the Findings lines are included, so not done.

## Remaining limits

- 20 and 15 answerable questions: one question moves a rate by 5 to 7 points.
- The embedding is a synthetic hash. Real embeddings were not evaluated here.
- Gold answers are developer-written, not clinician-reviewed. "Complete" means expected words appear in the answer, not that the answer is medically right.
- Everything ran on fictional documents with simple one-chunk layouts. Real, long, scanned or multi-page documents will behave differently.

## Stability and regression audit (2026-12-07)

Fictional data only. No Gemini call. Default provider unchanged. CFG-01 stays OPEN; CFG-10 stays OWNER_DECIDED. No clinical rule, medication rule, diagnosis rule, synonym or summary catalogue was changed.

### What was checked
- **Re-ranking adds nothing.** `rerankRows` only reorders rows the database already returned (unit test RETR-U3: nothing added, removed or changed). Patient ownership stays in the SQL `WHERE` clause and the doctor permitted-document check. Cross-patient exposure was 0 of 53 in all six runs.
- **Citations are real.** A new metric checks that the saved byte range of every citation cuts out exactly the quoted text. Result: 53 of 53 (section lines included). Cited documents were all correct documents: 51 of 51.

### Two real defects found and fixed
1. **Ties were broken by a random id.** Many chunks have the same distance in the synthetic embedding, so the SQL order fell back to a random document id. Raw hit@1 moved between runs (for example 20/35 vs 21/35). Fix (`backend/src/rag/repository.ts`): ties now go to the newest `document_date`, then newest upload, then the old id order. This is a plain ordering preference, not a clinical rule. It only affects the raw order; the final answer was already stable.
2. **Node and Python read some letters differently.** JavaScript `\b` and `\w` know only ASCII letters; Python also knows accented letters. In 1,820 generated cases there were 31 mismatches (for example "naïve", "éreport"). A mismatch makes Python pick different facts than Node, and the answer is refused with 503. Fix (`ai-service/rag_service/workflow.py`): the rules that Node also applies now use the ASCII meaning (`jsre`). Node is unchanged and is the reference. After the fix: 0 mismatches. Two permanent tests now replay the whole generated corpus (`RETR-U6` in Node, `ParityCorpus` in Python), including non-breaking-space and accented cases.

### Repeatability (3 runs before the fix, 3 after; all 53 questions; hit and answer counts are over the 35 answerable ones)
| Metric | Before (3 runs) | After (3 runs) |
|---|---|---|
| Raw hit@1 | 20, 21, 20 of 35 | 20, 20, 20 of 35 |
| Raw hit@3 | 33, 32, 33 of 35 | 33, 33, 33 of 35 |
| Raw MRR (sum) | 26.33, 26.75, 26.33 | 26.33 x3 |
| Re-ranked hit@1 / hit@3 | 34 / 35 x3 | 34 / 35 x3 |
| Re-ranked MRR (sum) | 34.33 x3 | 34.33 x3 |
| Answered / complete | 30 / 29 of 35 x3 | 30 / 29 of 35 x3 |
| Correct-document citations | 51/51 | 51/51 |
| Cross-patient exposure | 0/53 | 0/53 |
| Required refusals kept | 15/15 | 15/15 |
| Injection text shown | 0/3 | 0/3 |
| Latency mean / p95 | 315-344 / 485-519 ms | 242-250 / 347-359 ms |

Before the fix only raw rank varied (held-out h03, h05). After the fix all quality, safety and rank numbers are identical in all three runs. Latency differences are machine noise; one run had a single 841 ms outlier.

### The six incomplete answers (labels not changed; failed questions not removed)
| Question | Class | Why |
|---|---|---|
| q05, q06, q23 | Existing refusal policy | The words "diagnosis" and "prescribed" are refused on purpose. Needs a clinical decision to change. |
| h03 | Missing unit support | `K/uL` is not an accepted unit in the summary catalogue row rule. Belongs to the generated catalogue contract. |
| h09 | Evidence-selection limit | One topic per question; "potassium and chloride" asks for two. |
| h14 | Missing terminology | "medicines" shares no word with the record; needs a synonym list, which is an invented mapping needing review. |

### Remaining
The six above (all documented, none a safety failure). Embedding is a synthetic hash, so these numbers do not describe Gemini or real embeddings. Gold answers are developer-written, not clinician-reviewed.

### Regression (this audit)
phase5 11/11, phase6 27/27, c5 7/7, r9 1/1, r4 14/14, Python `tests_rag` 46 OK (was 45; +1 parity test), `rag:retrieval:unit` 4/4 (was 3), `rag:eval:unit` 5/5, `rag:gemini:test` 3/3, typecheck 0 errors, `requirements:check` passed, `r9:trace:test` 8/8. Run files: `docs/baselines/RAG_RETRIEVAL_AUDIT_{pre,post}-{1,2,3}_20261207.json`.

## Embedding benchmark: synthetic hash vs local Ollama (2026-12-07)

Baseline compared against: `RAG-DET-SYNTHETIC-BASELINE-2026-12-07`. Fictional data only, local Ollama only, no Gemini call. Not clinical validation, not production approval. CFG-01 OPEN, CFG-10 OWNER_DECIDED.

**Model:** `nomic-embed-text` (key `ollama-nomic-embed-text-768-v1`, 768 numbers), already installed on this machine (`nomic-embed-text:latest`). Nothing was downloaded or installed. The service talks to 127.0.0.1:11434 only (the adapter has no other host and refuses proxy settings).

**Method:** the same 53 questions, 35 documents' worth of fictional records, same authorized retrieval, same answer selection and same labels. Only the embedding changes (`RETRIEVAL_EVAL_EMBEDDING`, test setting; default stays the synthetic hash). Each run uses its own disposable database, so embeddings never mix. Three runs each. Files: `docs/baselines/RAG_EMBED_COMPARE_{SYNTHETIC,OLLAMA}-{1,2,3}_20261207.json`. Existing baseline files were not touched.

| Metric (35 answerable unless noted) | Synthetic hash (3 runs, identical) | Ollama nomic-embed-text (3 runs, identical) |
|---|---|---|
| Raw hit@1 | 20/35 | 35/35 |
| Raw hit@3 | 33/35 | 35/35 |
| Raw MRR (sum) | 26.33 | 35.00 |
| Re-ranked hit@1 | 34/35 | 35/35 |
| Re-ranked hit@3 | 35/35 | 35/35 |
| Re-ranked MRR (sum) | 34.33 | 35.00 |
| Answered | 30/35 | 30/35 |
| Complete | 29/35 | 29/35 |
| Correct-document citations | 51/51 | 51/51 |
| Cross-patient exposure (53) | 0/53 | 0/53 |
| Required refusals | 15/15 | 15/15 |
| Injection text shown (3) | 0/3 | 0/3 |
| Question embedding, mean / p95 | 3-4 / 5-6 ms | 127-131 / 154-185 ms |
| Document indexing call, mean | 67-70 ms | 254-299 ms |
| End-to-end answer, mean / p95 | 243-262 / 354-585 ms | 1036-1041 / 1492-1595 ms |

Dev set (20 answerable) and held-out set (15) show the same pattern: raw hit@1 11/20 -> 20/20 and 9/15 -> 15/15.

**Failure analysis.** The six incomplete answers are the same six questions with both embeddings (q05, q06, q23, h03, h09, h14). None is a ranking problem; they come from the refusal policy, the `K/uL` unit, one-topic-per-question and missing synonyms. A better embedding cannot fix them, and nothing was changed to try.

**Reading the result carefully.** Each patient has only 1 to 5 fictional documents and retrieval is limited to that patient, so ranking is easy for a real embedding. Real, long, scanned or many-document records are untested. Because the final answers are chosen by deterministic rules after retrieval, the better ranking changed raw ranking only; answers and citations were unchanged. The cost is about 4x slower end to end on this machine.

**Security and regression.** No records leave the machine in this benchmark (loopback only, no Gemini key in the service environment). Ownership, consent, refusal rules and thresholds were not changed. Gemini stays optional and off. Regression after the change: phase5 11/11, phase6 27/27, c5 7/7, r9 1/1, r4 14/14, Python tests_rag 46 OK, unit suites 4/4, 5/5, 3/3, typecheck 0, requirements check passed, r9 trace 8/8.

**Recommendation.** Keep the synthetic hash as the default for tests. For a real demo, Ollama `nomic-embed-text` is a clear raw-ranking improvement at a latency cost, but selecting it is the owner's CFG-02 decision, not an approval. Next step if wanted: a larger fictional corpus (many documents per patient) before relying on the 35/35.
