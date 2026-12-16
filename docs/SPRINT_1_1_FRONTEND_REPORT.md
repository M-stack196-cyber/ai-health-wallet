# Sprint 1.1 — Premium visual refinement and flagship dashboard (patient web)

Base: commit `323f3f6` (Sprint 1), kept as is. Scope: the patient website only (Expo React Native Web). No backend, AWS, CFG or doctor/admin changes. Nothing was pushed or deployed.
All data below is fictional and local. Screenshots were taken in Google Chrome and Firefox against the local synthetic stack. They are **not** phone, Safari or WebKit evidence.

## 1. What changed, in plain words

| Area | Sprint 1 | Sprint 1.1 |
|---|---|---|
| Records assistant | Large dark panel, three paragraphs of promise text | Compact panel: name, a real question box, a one-line honest search status, short safety line. Suggested questions appear only when a lab report or prescription is really searchable, and only on screens 768px and wider. |
| Question box | "Ask your records" button only | Typing a question and pressing the button opens **Ask your records with the question already filled in**. Nothing is sent from Home. The patient still presses Send there. |
| Overview | "Your vault" card plus a share card | One compact strip: Records, Searchable by AI, Active shares, Latest record. |
| Quick action tiles | Six tiles repeating the sidebar | Removed. Each card has its own link; the header has one Upload button (phones use the bottom bar). |
| Recent records | Filename as title, long jargon chips | Title built from real metadata only: "Lab Report · 1 Dec 2026" (date shown only when the patient has confirmed it). The original file name stays on the second line. Chips: "Text extracted", "Searchable by AI", "Not searchable yet". |
| Values | none | New card "Values in your reports": value, unit and the range **as printed in the report**, with the source record. No high/low/normal wording anywhere. |
| Layout | One layout stretched | One column on phones and small laptops, two columns from 1280px, three from 1800px. |
| Fonts | Loaded from Google Fonts | Bricolage Grotesque, Figtree and JetBrains Mono are served by the app itself (SIL OFL, notices included). No font request leaves the app. |
| Theme | Lost on reload | A Light or Dark choice is remembered in this browser. Only the single word "light" or "dark" is stored. |

## 2. Structured evidence investigation (task 4)

**Available today through an approved patient API contract:** `GET /documents/:id/summary` returns `reported_information`. Each measurement has a label, value, operator, unit and the reported range, and **each part carries the exact quote and byte positions** it came from. Example from the local stack: `Glucose`, `92`, `mg/dL`, `70 - 99`, quote "Glucose: 92 mg/dL (70 - 99)".

How the dashboard uses it: after the lists load it reads the summary of the newest (up to 8) non-failed records, once, without polling. A 404 means "no summary yet" and shows nothing. Only measurements that have both a label and a value are shown, exactly as printed.

**Deliberately not shown:** the contract also has a `reported_flag` (high/low/normal as printed by the report). It is not shown, so the app never looks like it classifies a result. That needs an owner decision.

**Missing API capabilities (not invented, not worked around):**
1. No bulk or aggregate endpoint for reported values across records. The dashboard needs up to 8 single reads. Needed: one patient-owned endpoint listing reported measurements for the newest N records.
2. Values exist only after the patient requests a summary for that record. There is no extraction-only structured data. Needed: structured facts available from the extraction stage, or an approved decision that a summary request is the trigger.
3. No page numbers. `page` is `null` and every summary carries the code `page_locations_unavailable`.
4. No trend data across dates (no cross-record time series endpoint), so no trend chart was drawn.
5. No patient-facing record of a doctor opening a share, so the dashboard never says a doctor accessed anything. Share state (active, revoked, expired) comes only from the grants list.
6. Observed backend behaviour, not changed: in the seeded CBC report (`White cells: 6.4 x10^9/L`), requesting a summary answered `503 SUMMARY_UNAVAILABLE`. The glucose report summarised fine. Cause not investigated (backend work is out of scope).

Record titles come from `category_label` and the confirmed `document_date` only. There is no extracted test name, so the app does not make one up.

## 3. Old patient browser tests PW-01 / PW-02 / PW-03

First run evidence is kept in `docs/evidence/ui/sprint1_1/logs/pw-investigation/`.

**Baseline (before Sprint 1):** commit `574be63` was extracted with `git archive` into a scratch folder (working tree untouched) and served on port 8082. **PW-01, PW-02 and PW-03 failed there too** (PW-04 passed). So Sprint 1 did not cause them. Note: that baseline used the current shared `@health-wallet/api` package through the workspace link (only additive types differ).

What each failure really was:
| Test | Cause | Decision |
|---|---|---|
| PW-01, PW-03 | The date-of-birth label changed on purpose to "Date of birth (e.g. 2026-11-09 or 9/11/2026)" (commit ae4f508, free-form dates; the Jest tests already use it). | Stale test text, updated. |
| PW-02 | **Real defect.** `WEB_NOTICE` (no screen-capture protection in a browser, sign-in kept in memory, downloads outside the app's control, native sharing may be unavailable) was still in the code but no longer drawn since the UI polish commit `d1d3ebb`. | App fixed: the notice is shown again. Open on laptop and desktop, one tappable line on phones and tablets. |
| PW-03 (summary step) | The record panel keeps "Report summary" collapsed. | Stale test, now expands it first. |
| PW-03 (sharing step) | The record panel is a modal with a backdrop over the sidebar. | Stale test, now closes it first. |
| PW-03 (Copy link) | The new share appears twice (just-created card and share list), each with a Copy link button. | Test uses the first. Observation: two identical names on one screen is a small screen-reader ambiguity. |
| PW-03 (deletion) | Account deletion moved to Profile → "Your data". | Stale test, updated. |
| PW-03 (deletion confirmation) | **Real defect.** After a successful deletion request (HTTP 202) the server ends every session on purpose. Two cards (deletion policy, support access) re-read their data on every re-render because `api` is rebuilt each time. The repeat call answered 401 and signed the patient out **before the "Deletion requested" confirmation could be read**. | App fixed: both cards read once. |

Other real defects found and fixed: the dashboard stayed on "Checking…" forever when every record had failed (loader guard); the collapsed sidebar squashed the profile button to 12px (the "small control" at 768/820); the search placeholder was clipped at 768 (shorter text, breadcrumb hidden under 1100px); empty live-region boxes added about 36px of blank space at the top of every screen.

Still open, observation only: `patientApi(session)` is rebuilt on every render in `Panel`. Making it stable would stop repeat reads everywhere, but it could change other screens, so it was not done in this sprint.

## 4. Fictional scenarios (real backend workflows only)

Created by `frontend/tests/screenshots/seed-scenario.ts` (register, verify by mailbox, upload, wait for extraction, index, summary, share, revoke). Credentials stay outside the repo.

| # | Scenario | Result |
|---|---|---|
| A | New patient, no records | Produced. Screenshots 390 and 1440, both themes. |
| B | Records being extracted/indexed | **Not captured as a live state.** Extraction finishes in seconds locally. The chip words ("Extracting…", "Queued", "Preparing search…") are covered by unit tests only. Unblock: a test-only delay or paused queue in the synthetic OCR/worker. |
| C | Indexed records | Produced (3 of 3 searchable). Note: on the first attempt two index calls answered 503 and left a 1-of-3 state; the seeder now retries like a patient would. |
| D | Active share | Produced (link share and QR share). |
| E | Revoked share | Produced. **Expired share: not producible.** The shortest allowed lifetime is 1 hour, and editing the database directly would not be a real workflow. |
| F | Evidence-grounded summary | Produced (Glucose 92 mg/dL, range printed 70 - 99). The CBC summary failed as in section 2. |
| G | Failed processing / service unavailable | Produced for failed processing: with the OCR service stopped, uploads were marked failed by the worker. The pre-fix capture is kept as `G-processing-failed-ocr-down-BEFORE-loader-fix-*` (it shows the stuck "Checking…"). **Not captured:** the whole backend being unreachable. A failing status endpoint is covered by a unit test. |

Also tried: uploading an unreadable PDF is refused at upload with HTTP 422, so a "failed record" cannot be made that way.

## 5. Tests and results

| Check | Result |
|---|---|
| `npm run typecheck` (api, doctor, admin, patient) | pass |
| `npm test` (client unit) | 18 / 18 |
| `npm run test:mobile` (Jest, patient) | 44 / 44 (was 41; one test replaced, four added) |
| Dashboard browser test (Chrome), now SD-01 to SD-09 | 9 / 9. New: tiny-control check at 15 widths, typed question not sent, theme storage, fonts local. |
| Old patient browser test PW-01 to PW-04 | 4 / 4 after the fixes above (7 earlier runs kept as evidence) |
| `npm run test:r8-quality` (includes Android and iOS Hermes bundle export) | 5 / 5. First run failed 1 (below). |
| `npm run test:browser` (doctor and admin, Chrome) | 26 / 26 on the third run. Run 1 failed 2 and run 2 failed 1, all page-load or 5-second locator timeouts while the machine was heavily loaded. Doctor and admin code was not changed. |
| `npm run test:contracts` (phase 8, real backend, disposable DB) | 9 / 9 |
| Firefox 157 (Playwright) | 19 / 19 checks (content, real value, fonts local, no overflow or tiny controls at 4 widths × 2 themes, theme storage, typed question, no script errors) |
| Width sweep, 25 widths from 320 to 2560, both themes | no horizontal overflow, no control under 24px |
| Accessibility scan (own scanner, 390/768/1366/2560 × 2 themes) | 0 issues. Lowest contrast sampled: 5.18 light, 6.17 dark. This is a check, not a WCAG certification. |

Timing note: after the last small phone-only layout edit (suggestion chips and secondary metric lines hidden under 768px) I re-ran typecheck, Jest (44/44), the dashboard browser test (9/9) and the patient web browser test (4/4), and re-took every screenshot. `r8-quality`, doctor/admin and contracts ran just before that edit; they do not exercise it (r8 only compiles the bundles, which typecheck also covers).

Guard test change (decided with care): `R8-BUILD-02` forbids any plain browser storage in the patient code. The theme choice first used it inside `theme.ts` and failed the guard. The saving now lives in one tiny file, `themeStore.web.ts` (phones use a no-op `themeStore.ts`). The guard now allows that one file only and checks that it touches exactly one key, reads back only "light" or "dark", and has nothing else in it. Tokens and health data are still never stored; PW-03 still proves storage is empty after sign-in and after reload.

## 6. Not verified / blockers

- **WebKit:** downloaded but cannot start. Needs `sudo apt-get install libevent-2.1-7t64 libgstreamer-plugins-bad1.0-0 libavif16` (or `sudo npx playwright install-deps`). Not run. Real Safari is a separate thing and was not tested.
- **Native phone app:** not tested on a device or emulator. The Android and iOS bundles compile (R8-BUILD-01). The native app does not remember the theme choice.
- **Browser zoom:** the 320px sweep stands in for 400% zoom on a 1280px window (no sideways scroll). Text-only enlargement was not tested.
- Scenario B and expired shares: see section 4.
- Doctor and admin apps, native app and the other patient screens were not redesigned (not part of this sprint).
- The tracker `docs/PRD_V2_MODULE_DELIVERY_TRACKER.md` was **not** changed: no requirement row changed status and no CFG item was touched.

## 7. Files

Changed: `frontend/apps/patient/src/{Home,Shell,WebApp,Workspace,WorkspaceData,design,theme,ui}.tsx|ts`, `dashboard.test.tsx`, `workflows.test.tsx`, `frontend/packages/api/src/contracts.ts` (optional types only), `frontend/tests/{patient.dashboard.browser,patient.web.browser,r8.quality}.ts`.
Added: `frontend/apps/patient/src/themeStore.ts`, `themeStore.web.ts`, `frontend/apps/patient/public/fonts/*` (6 font files, 3 licences, `NOTICE.txt`), `frontend/tests/screenshots/seed-scenario.ts`, `docs/SPRINT_1_1_FRONTEND_REPORT.md`, `docs/SPRINT_1_PROPOSAL_ALIGNMENT.md` (written during the Sprint 1 review), `docs/evidence/ui/sprint1_1/{comparison,logs}`.
Left alone: all `*.bak` files.

## 8. Run it locally

```
export HW_STACK_HOME=$HOME/.local/share/hw-local-stack-ui
./local-stack/up.sh --light --with-patient-web      # patient web: http://localhost:8081
cd frontend && HW_SCENARIO=summary node --import tsx tests/screenshots/seed-scenario.ts   # creates a fictional patient; credentials go to $HW_STACK_HOME/run
```
Mailbox: http://127.0.0.1:8026/messages. If the page looks old after an edit, restart the Expo server with `--clear`.

## 9. Evidence

`docs/evidence/ui/sprint1_1/comparison/` has 20 side-by-side images (Sprint 1 left, Sprint 1.1 right) at 390x844, 768x1024, 1366x768, 1440x900 and 2560x1440, in both themes, viewport and full page. The review ZIP also holds the 11-size matrix, the 25-width sweep, the scenario shots and Firefox shots (not committed, to keep the repository small).
