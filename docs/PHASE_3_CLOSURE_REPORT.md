# Phase 3 closure report: RAG retrieval gaps (2026-12-10)

Fictional data only. Disposable local databases. Loopback Ollama only. No Gemini call, no AWS, no deployment. CFG-01 OPEN, CFG-10 OWNER_DECIDED, no CFG approved. **No requirement status was changed.** Not clinical validation. Not production readiness.

## 1. Scope of Phase 3
1. `K/uL` unit accepted (PH3-01). 2. Questions naming several lab tests (PH3-02). 3. Same-test synonyms (PH3-03, PH3-04). 4. Scan words no longer match a different scan. 5 and 6. Date lookup through confirmed `document_date`; ranges narrow nothing (PH3-05, PH3-06).
Steps 1 to 3 were already in the tracker. **Steps 4 to 6 were in the working tree and their tests existed, but the tracker had no entry for them until now.** I did not write or change any source code in this closure. I only ran tests and benchmarks and wrote documents.

## 2. Test commands and results
Environment: `source ~/.local/share/hw-test/env.sh` (Python from `~/.local/share/hw-test`, `/tmp/hw-phase5-pg` linked to the saved prefix). All from `backend/` unless noted. The working tree has many uncommitted changes, so results describe this tree, not the last commit.

| Command | Result |
|---|---|
| `npm run typecheck` | 0 errors |
| `npm run rag:retrieval:unit` | 10/10 |
| `npm run rag:eval:unit` | 5/5 |
| `npm run rag:gemini:test` | 3/3 |
| `npm run r9:trace:test` | 8/8 |
| `cd ../ai-service && python -m unittest tests_rag.test_rag tests_rag.test_retrieval tests_rag.test_gemini tests_rag.test_ollama_embeddings` | 47/47 |
| `npm run phase4:test` | **1st run 138/139 (P4-01 failed, log not kept)**, then 139/139 on 3 runs |
| `npm run phase5:test` | **1st run failed P5-01 and the tests after it, log not kept**, then 16/16 on 4 runs |
| `npm run phase6:test` | 27/27 |
| `npm run c5:test` | **1st run 6/7 (C5-07 failed, log kept)**, then 7/7 on 3 runs |
| `npm run r4:test` | 14/14 |
| `npm run r5:test` | 13/13 |
| `npm run r9:test` | 1/1 |
| `npm run phase2:guardian-documents:test` | 33/33 |
| `npm run phase3:test` | 24/24 |
| `npm run phase7:test` | 24/24 |
| `npm run phase9:test` | 51/51 |
| `npm run requirements:check` | passed (232 features, 18 CFG, 0 APPROVED; says production readiness not claimed) |
| Large benchmark, Ollama | passed, 1 run |
| Large benchmark, synthetic | **run 1 failed (statement timeout, log kept)**, run 2 passed |

Not run: `phase8` (needs a browser contract run), `r2`, `r7` (about 1 hour, deployment readiness), `c9`, `c5g`/`c5e` (real Gemini, forbidden here), `phase1`. They were not part of this phase's change set. I did not check whether any of them is affected.

## 3. Benchmark outcome (details: section 11 of `RAG_LARGE_CORPUS_BENCHMARK.md`)
- 0 regressions against the post-Phase 2 results, per question, for both embeddings.
- Required refusals: 38 to 40 (Ollama), 39 to 40 (synthetic). Must-refuse questions answered: 0 of 40.
- Date-named answerable questions answered correctly: 59 to 60 (Ollama), 55 to 60 (synthetic). Answers that cite the right document for those: 50 to 60 and 47 to 60.
- Completeness: Ollama 162 to 163 of 163; synthetic 125 to 130 of 163.
- Unsupported numbers 0, cross-patient exposure 0 of 207, attack text shown 0 of 5, non-200 responses (including 503) 0 of 207, in all four runs.
- Synthetic answered fell 147 to 145: two "abdominal ultrasound" questions went from a wrong-scan answer to a refusal.
- Latency medians unchanged; p99 got worse in both runs (not diagnosed, backlog H4).
- Real Ollama retrieval is clearly better than the synthetic hash on this fictional corpus. That says nothing yet about real documents or a real answer model.

## 4. Open problems found (see `PRODUCTION_HARDENING_BACKLOG.md`)
- H1 document validation timeout under concurrent Ollama load (422 for a good file), with a 10-point investigation plan. **Unresolved.**
- H2 statement timeout in `unindexedDocumentIds` during the synthetic benchmark. **Unresolved.**
- H3 intermittent failures: P4-01, P5-01, C4-05 (owner-reported, no log), earlier phase5 and R4-05. **Unresolved.** Logs for P4-01 and P5-01 were not saved this time; I only printed counts. Future runs must save full output.
- H4 p99 latency rise. H5 `/tmp` test environment fragility.

## 5. Files added or changed in this closure (all documentation or evidence; no source code)
- Changed: `docs/RAG_LARGE_CORPUS_BENCHMARK.md` (new section 11), `docs/PRD_V2_MODULE_DELIVERY_TRACKER.md` (one evidence paragraph, no status change).
- Added: `docs/PHASE_3_CLOSURE_REPORT.md`, `docs/PRODUCTION_HARDENING_BACKLOG.md`.
- Added benchmark artifacts: `docs/baselines/RAG_LARGE_CORPUS_POST_PHASE3_SYNTHETIC_20261210.json`, `docs/baselines/RAG_LARGE_CORPUS_POST_PHASE3_OLLAMA_20261210.json`.
- Added failure logs: `docs/evidence/PHASE3_SYNTHETIC_RUN1_FAILED_statement_timeout_20261210.txt`, `docs/evidence/PHASE3_C5_RUN1_FAILED_C5-07_validation_timeout_20261210.txt`.
- Earlier this session (not part of this closure): `docs/SCOPE_AMENDMENT_PROPOSAL_PATIENT_WEB.md`.
- Outside the repo: UI-audit screenshots and ZIPs, the stack database migrations 0024 to 0027 applied to the isolated demo database, and `/tmp/hw-phase5-pg` link. Nothing was committed or pushed.

## 6. Limits
Templated fictional text; developer-written gold answers; one benchmark run per embedding; CPU-only shared machine; no clinician review; no real model; first-run failures without logs; steps 4 to 6 have no earlier tracker record to compare with.

## 7. Blockers and decisions for the owner
- CFG-01, CFG-02, CFG-10 and the clinical review of refusal words stay open and belong to the responsible reviewers.
- Decide whether H1 and H2 must be fixed before Phase 4 or scheduled in the hardening phase. I recommend investigating H1 first because it can show a wrong error to a patient.
- I stopped here. Phase 4 has not been started.
