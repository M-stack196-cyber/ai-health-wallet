# Phase 4 Closure Report: M07 Medical AI Summarization

Date: 2026-12-11. Written for the owner (a student), in simple English.
**Phase 4 is ready for your review. No later phase was started. Nothing was pushed or deployed. No CFG item was approved.**

## 1. Initial assessment
Before changing anything I read the summary code. The design already refuses free-form AI text. It copies exact facts from the report, checks them, and prints fixed wording. I found gaps where medical text was **silently skipped**:
- lines longer than 300 characters;
- facts beyond the 32nd;
- lab rows with a bracketed range, an H/L flag or a "<" sign;
- noisy OCR rows;
- the same test twice in one report with different values (never flagged);
- history: hard refusal above 20 reports, no grouping of repeated tests.

## 2. Preserved functionality
Nothing was rebuilt. Job queue, leases, retries, idempotency, deletion and revocation fencing, doctor consent, owner isolation, the fixed wording and the pinned v1 contract are unchanged. RAG and the digests still use the old tolerant catalogue function (unchanged behaviour). The Phase 3.1 fixes are intact (phase5, c5 and the Phase 4 suite pass).

## 3. Newly completed functionality
- **Strict catalogue** `summaryCatalogue` (catalogue v4): long lines are split at sentence ends with exact byte positions; if a line cannot be split, or there are more than 32 facts, the report is **refused** instead of cut short.
- **More rows understood**: bracketed ranges, H/L/N flags, "<" and ">" signs are copied exactly.
- **Noisy OCR**: `13,5`, `9O` and `Glucose 1 05` become "value unclear", never a different number.
- **Conflicts**: the same test with different values or units in one report is flagged (`C1`…) and both values are shown.
- **History**: the 20 most recent reports are used, the rest are reported as left out. New `timeline` and `timeline_text` group repeated tests by date, merge identical duplicates, flag same-date disagreements, mark latest vs earlier, and label upload dates as upload dates. No trends, averages or advice.
- Pipeline revision `2` to `3` (TypeScript and Python kept in step) so older jobs are not mixed with the new catalogue.

## 4. Individual summarization status
Working for labs, prescriptions, imaging, clinical notes, discharge text under recognised headings. Exact numbers, units, dates, doses are copied from the source. Reported facts are separate from the fixed general explanations. Missing/unclear values are shown as unavailable. No diagnosis or prescribing wording. No "serious" classification.

## 5. Longitudinal status
Chronological, source-attributed, patient-scoped (and doctor-consent-scoped), duplicates merged, conflicts shown, missing values counted. Date source is always labelled.

## 6. Coverage improvements and tests
`m07.unit.ts` covers: single page, several findings, missing values, noisy OCR, conflicts, duplicates, ranges/flags, multi-page text, long documents, long lines, hostile text, insufficient text, no advice wording, timeline rules. `P4-11` covers more than 20 reports through the real Python service.

## 7. Evaluation results (fictional data, deterministic path only)
`docs/evidence/PHASE4_deterministic_eval_20261211.json`: 500 fictional single-test reports. Exact value 500/500, exact unit 500/500, quote bytes exact 500/500, mean 0.05 ms per report for extraction. This is **not** a real-model score. Hallucination and unsupported-claim risk is blocked by design for this path (every fact must match source bytes). No clinical thresholds were invented; CFG-10 is still not given.

## 8. Synthetic vs real AI
See `docs/M07_REAL_AI_READINESS.md`. No real model is active. Local-model quality was not measured.

## 9. Files and functions changed
- `backend/src/summaries/catalogue.ts` (`summaryCatalogue`, `buildCatalogue`, `ROW_RE`, `markConflicts`, `sentenceSpans`)
- `backend/src/summaries/timeline.ts` (new: `assembleTimeline`, `renderTimeline`)
- `backend/src/summaries/history.ts` (`request`, `get`)
- `backend/src/summaries/{routes,offline-runtime,client}.ts`, `backend/src/app.ts`, `backend/src/local-stack/server-entry.ts`
- `ai-service/summary_service/protocol.py` (`expected_recipe`)
- Tests: `backend/src/summary-checks/m07.unit.ts` (new), `backend/src/phase4/phase4.test.ts` (P4-11)
- Docs: this report, `M07_REAL_AI_READINESS.md`, tracker section, `docs/evidence/PHASE4_*`

## 10. New tests and commands (from `backend/`, after `source ~/.local/share/hw-test/env.sh`)
- `npx tsx --test src/summary-checks/m07.unit.ts` (also run by `npm run summaries:jobs:test`)
- `npm run phase4:test` (includes P4-11)

## 11. Full regression results
| Suite | Result |
|---|---|
| typecheck | clean |
| m07.unit.ts | 19/19 (first run 15/19; 4 wrong test assumptions fixed; all 4 logs kept) |
| phase4:test | 140/140 (first run 139/139 before P4-11; P4-11 failed twice on my wrong assertions, logs kept) |
| summaries:contracts:test | 103/103 |
| summaries:jobs:test | 67/67 (before m07.unit.ts was added) |
| summaries:service:test | first run 34/35 (system python3 has no FastAPI); 35/35 with project Python |
| Python `unittest` in ai-service | 342/345; 3 errors, all `No module named jsonschema` (environment). **Not run, not passing.** |
| phase5, phase6, phase7, c9, c5 | 16/16, 27/27, 24/24, 14/14, 8/8 (clean serial run) |
| summaries:jobs:db:test | refused to run bare (isolation guard); it runs only inside the isolated runners. Not run separately. |
| summaries:evaluate | needs `--receipt`; not run. |
| 20-patient RAG benchmark | **not re-run** after the ROW_RE change. c5 and phase5 pass, but benchmark equality is not shown. |

Honest notes: a first parallel run of phase5 to c9 collided (two chains wrote the same logs; phase5 hit the known "Python not ready" cold start). Those logs are in `PHASE4_contended_logs/` and are not counted. The clean serial run is the evidence.

## 12. M07 requirement-by-requirement
Statuses are **not upgraded** (no CFG approvals, no real model).
| ID | Evidence added | Status |
|---|---|---|
| M07-001/004 | strict catalogue, exact quotes, tests U01-U07, P4-11 | PARTIAL (page citations null; 32-fact and 32 KB limits; limited catalogue) |
| M07-002/005 | timeline, 20 most recent, P4-11, U20-U24 | PARTIAL (cap 20; clinical date only from document date metadata) |
| M07-003/009 | doctor scope tests existing (phase6 27/27, P4-05 selected scope) | PARTIAL |
| M07-006/010 | unchanged; U12 refuses insufficient text | IMPLEMENTED |
| M07-007 | U03-U05, U13 | PARTIAL |
| M07-008 | recipe revision 3 recorded | IMPLEMENTED |
| M07-011 | no thresholds exist | BLOCKED (CFG-10, CFG-01) |

## 13. Remaining blockers
CFG-01, CFG-10, privacy/security review, real key, contract v2 (page numbers, truncation code), clinician-reviewed test set.

## 14. Outstanding approvals
All CFG items stay pending. Dev DB cleanup needs your approval (section 17).

## 15. Production readiness limitations
No real model; page citations unavailable; reports over 32 facts or 32 KB are refused; catalogue covers supported labs and headings only; any "label number" line (e.g. "Report 0") is quoted as a unit-less measurement (same as before this phase, extra but exact); H1, H4, H7 and intermittent P4-01, P5-01, C4-05 failures remain open; the 3 jsonschema tests and the benchmark re-run are not done.

## 16. Local Git checkpoint
One local commit (not pushed); hash in the final message. `.bak` files excluded.

## 17. Dev database cleanup (read-only inspection; nothing deleted)
Two patients match `documents-a-%@example.invalid`: `683d123c-2df6-485e-a613-031faf2d254e` (from my accidental run on 2026-12-10) and `218ad245-9c7f-46ae-9175-8bc6a7f0b5f0` (2026-12-02, not mine). Each has 1 challenge, 1 email delivery, 2 security events, no documents. The wildcard DELETE would have hit both. A prepared, **not executed** script for the first only is `docs/evidence/PHASE4_dev_db_cleanup_PROPOSAL_NOT_EXECUTED.sql` (ends in ROLLBACK; needs the owner/migration role because the app role cannot delete security events). The second needs your separate decision.
