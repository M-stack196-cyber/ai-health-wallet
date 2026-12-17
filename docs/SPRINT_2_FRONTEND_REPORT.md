# Sprint 2 — Complete premium patient website (patient web)

Date 2026-12-17. Branch `patient-web-adapter`. Starting point: Sprint 1.1 checkpoint `becb7e5` (kept; nothing reset). Nothing was pushed, deployed or changed in AWS. No CFG item was approved. All data is fictional (`@example.invalid`), on a disposable local stack.

Simple summary: every patient screen was rebuilt in the Sprint 1.1 design language. The dashboard was not touched visually (before and after screenshots match). The old 4,200-line workspace file is now 334 lines of navigation; each screen lives in its own file.

## 1. Repository status

* HEAD at start: `becb7e5` (Sprint 1.1). Sprint 2 is one new local commit on top (see section 19). Not pushed.
* Untracked on purpose, never committed: the large PNG folders under `docs/evidence/ui/`, all `*.bak` files (every one preserved).
* New safety copies made this sprint: `Workspace.tsx.before-sprint2-wiring.bak`, `workflows.test.tsx.before-sprint2-wiring.bak`.

## 2. Patient screen inventory (what exists now)

| # | Experience (brief item) | Where it lives | File |
|---|---|---|---|
| 1-5 | Sign in, registration, email verification, recovery, password reset | Auth screens (split screen on desktop, dedicated card layout on phones) | `src/Auth.tsx`, `src/AuthArt.tsx`, `App.tsx` |
| 6 | Home dashboard | unchanged from Sprint 1.1 (only labelled-group roles added for accessibility) | `src/Home.tsx` |
| 7 | Medical records | Records workspace | `src/Records.tsx` |
| 8 | Record detail and original viewer | detail drawer | `src/RecordDetailV2.tsx` |
| 9 | Upload | intake workflow | `src/Upload.tsx` |
| 10 | Timeline | chronological view | `src/Timeline.tsx` |
| 11 | Individual report summaries | inside Record detail | `src/RecordDetailV2.tsx` |
| 12 | Longitudinal history summaries | Summaries | `src/Summaries.tsx` |
| 13 | Ask your records | evidence workspace | `src/Ask.tsx` |
| 14-16 | Secure sharing, full and restricted consent, QR and link | Sharing | `src/Sharing.tsx` |
| 17 | Updates and notifications | Updates (one additive block: where an update was sent) | `src/Updates.tsx` |
| 18-22 | Health profile, allergies, family history, guardian, security, privacy, data controls | seven Profile sections | `src/Profile.tsx` |
| 23 | Account and data management | Profile > Data controls (export notice, deletion request) | `src/Profile.tsx` |
| 24 | Logout, session expiry, authorization states | shell, tested in section 9 | `src/Shell.tsx`, `src/Workspace.tsx` |

No duplicate screens were created: each item maps to an existing route (Home, Records, Upload, Timeline, Summaries, Updates, Ask records, Sharing, Profile).

## 3. Proposal-to-UI mapping

| Proposal / SRS idea | Where it shows in the patient site | Honest status |
|---|---|---|
| Store documents by category and hospital | Records: category chips with counts, hospital filter, upload-date filter, sort | Done. Document-date filter and sort work only on loaded records (server has no such filter). |
| Upload and OCR processing | Upload step list, then real extraction and AI-search status | Done. No percentage bar: the client has no upload-progress hook, so it shows an honest "uploading" state. |
| AI summaries | Record detail > Report summary (exact value, unit, operator, printed range, quotation); Summaries for history | Done. The CBC test record cannot be summarised (backend 503, section 12). |
| Medical timeline | Timeline, grouped year then month, "Upload date used" labelled | Done. No trend lines (no data support). |
| RAG question answering with sources | Ask records: answer, evidence panel or sheet, exact quote, open record | Done for answered and insufficient-evidence. No exact-source-fallback or unsafe-request state exists in the backend, so none is drawn. |
| Secure sharing with expiry, QR | Sharing: restricted or all-records-now, separate clinical-profile consent, 1 h to 7 d, link or QR, revoke | Done and verified with the real doctor site (section 9). |
| Allergies and family history | Profile sections, patient-reported, backend already existed | Done. Client methods were missing and were added. |
| Guardian | Profile > Guardian, plus "what a guardian receives" | Existing behaviour kept. Automatic disclosure and serious-finding emails stay blocked (CFG-06, CFG-07, CFG-11). |
| Symptom advice | not offered | Unapproved feature, not built. |

## 4. What was implemented (screen by screen)

**Records** (flagship A). Overview and results line ("3 of 3 loaded records"). Search over file name, hospital, category. Category chips with counts. Hospital and upload-date filters (sent to the server), document-date range (applied to loaded records, said so). Five sort orders. Removable filter chips and "Clear filters". Human titles built only from category plus the confirmed date ("Lab Report · 1 Dec 2026"); the original filename is always shown. Extraction and AI-search chips come from real status calls; unknown shows "Status unavailable". Desktop: table plus a preview pane. Tablet: list plus preview. Phone: touch cards and a filter/sort sheet.

**Record detail and viewer** (flagship B). Title, filename, category, hospital, document date, upload date, real processing and indexing status, original document through the existing authorised open or download flow (no storage URL), edit and delete. The summary section shows each reported value exactly as printed with its unit, operator, printed range and supporting quotation. It never shows `reported_flag`, page numbers, or high/low/normal wording. A 503 is shown once and is not retried in a loop.

**Ask your records** (flagship C). Readable conversation, always-reachable composer (Enter sends, Shift+Enter new line), suggestions built only from records that are really searchable, a "Searchable records" panel with real counts, answer hierarchy (status pill, answer, sources), evidence panel on wide screens, expandable evidence on tablets, bottom sheet on phones, "Check citation" and "Open record", safety notice shown separately, plain error states with a retry button. The Home question box still only fills the composer; nothing is sent until the person presses send. The screen says the conversation is session-only (no history is stored).

**Upload.** Three steps: choose file (drag and drop on web, picker everywhere), describe it (category cards, hospital or lab, free-form date), upload. Selected-file card with replace and remove. Backend error codes become plain sentences and the file is kept after a failure. After upload: one status read, then a manual "Check status". Retry extraction only when the backend allows it. Next actions: View record, Upload another, Go to Records, Ask your records.

**Timeline.** Year and month groups, source hospital, "Document date" versus "Upload date used" (with a pill), category filter, year filter, "N values printed" chip from summaries that already exist, a comparison card for the same printed label and unit across records (no high/low, no arrows, no trend), empty and error states.

**Summaries.** Status, generated date, source count, a "what this covers" card (newest 20 records), reported values by date with quotes, conflicts only when the report really contains them, per-report sections, source buttons, honest "Not inferred" limits, retry. A note says earlier summaries are not stored on the server.

**Sharing.** Four steps: which records (selected, or "All records now"), a separate clinical-profile choice (allergies and family history, both unticked), link or QR with an expiry, then a review sentence. Full access asks for confirmation and states the truth: it takes every active record at creation time (up to 500); later uploads are not added. Shares are listed as Active, Expired or Revoked. The two "Copy link" buttons now have distinct accessible names ("Copy link for the share you just created", "Copy link for share <note> created <date>"), and the same for Share link and Revoke share. No doctor-access events are shown: only the server's view count, and the screen says so.

**Profile.** Sections: Personal details, Allergies, Family medical history, Guardian, Account security, Privacy, Data controls. Allergies and family history are labelled "patient-reported", validated, with add, edit, delete (relatives come from a closed list, so no names are stored). The "what a guardian receives" box states what is and is not sent. Deletion and support-access cards keep the read-once fix and the corrected deletion confirmation.

**Authentication.** Desktop split screen with a shapes-only "answer with its source" illustration (no fake lab values). Phone card layout. Visible labels, inline errors announced as alerts, show/hide password, live password rules that match the backend policy (15 to 128 characters; not blank; not one repeated character; no control characters). A line says the web sign-in is kept in memory only.

## 5. Shared component improvements

* `Button`: optional distinct `accessibilityLabel`, text now wraps instead of clipping.
* Selection controls (`Choices`, upload category cards, timeline filters, sharing checkboxes) now expose `aria-checked` (axe found it missing).
* Labelled summary views now have `role="group"` (axe `aria-prohibited-attr`).
* Sign-in password field uses the valid `current-password` autocomplete value.
* New `bell` icon so Updates and Timeline no longer share one clock icon in the tablet rail.
* `Panel` now builds the API client once per session (it was rebuilt on every render).
* `packages/api`: additive contract types and new client methods (allergies, family history, full-access share). Existing calls unchanged.

## 6. Screen-by-screen completion

| Screen | Status |
|---|---|
| Sign in / register / verify / recover / reset | Complete |
| Home | Unchanged, accepted |
| Records | Complete |
| Record detail and viewer | Complete (no page numbers: backend gives none) |
| Upload | Complete (no progress percentage, no category suggestion step: see gaps) |
| Timeline | Complete (comparison limited to exact label and unit) |
| Summaries | Complete (session-only history: backend gap) |
| Ask your records | Complete |
| Sharing and consent | Complete |
| Updates | Kept; one additive block. Not a full redesign. |
| Profile | Complete (full-account export still waiting on the backend) |

## 7. Responsive verification (Chromium, real browser)

* **Screenshot matrix:** 9 screens × 8 sizes (320×640, 390×844, 430×932, 768×1024, 1024×768, 1440×900, 1920×1080, 2560×1440) × light and dark = **144 captures**. Result: no sideways overflow, no control under 24 px, no script errors.
* **25-width sweep (every screen, light and dark, 450 measurements):** widths 320, 340, 360, 375, 390, 414, 430, 480, 540, 600, 680, 768, 820, 900, 1024, 1100, 1200, 1280, 1366, 1440, 1600, 1680, 1920, 2200, 2560. This includes all 15 widths in the brief. Result: **0 overflow, 0 controls under 24 px, every screen reached.**
* **Touch size (project goal 44 px):** controls under 44 px were 21% on phones in the first run. After raising segmented choices and date buttons to 44 px: **9% on phones, 11% on tablets, 11% on desktop**. What is left is mostly small links and compact chips, all at least 24 px (the WCAG 2.2 AA minimum). The web-preview notice link is 24 px on purpose (a taller one would cover content on phones). This is a remaining gap against the 44 px goal, not a pass.
* **Zoom and text enlargement:** Playwright cannot press Ctrl-plus, so zoom was reproduced the way the browser does it: 200% = 640 CSS px at pixel ratio 2, 400% = 320 CSS px at ratio 4; plus WCAG 1.4.12 text spacing (line height 1.5, letter spacing 0.12 em, word spacing 0.16 em) at 1280 and 390 px. 36 checks: no sideways overflow anywhere. 7 flagged items, all explained and not defects: Sharing has one 1-px-wide visually hidden live-region text (screen readers only); Profile tabs scroll sideways on purpose when narrow. Real browser zoom keys and the browser's own text-size setting were **not** used.
* **Firefox:** 36 captures (390 and 1440, both themes): 0 findings. WebKit: **not run** (section 14).
* Screens were reviewed by eye at phone, tablet and desktop sizes in both themes. Fixes made from that review: Revoke button text clipped on phones, Profile tabs cut off on desktop, search placeholder cut off, Updates and Timeline sharing one icon.

## 8. Accessibility verification

* **Independent tool:** axe-core 4.13.0 (WCAG 2.0/2.1/2.2 A and AA rules), loaded from a local copy that exists on this machine in another project; it was not added to this repository. 10 screens (sign in plus 9) × light and dark × 390 and 1440 = **40 passes. First run: 36 of 40 had findings** (selection controls missing `aria-checked` (critical), labelled views without a role, an invalid `autocomplete` value, one contrast failure on a muted status word). All four were fixed. **Final run: 0 findings.** Log of the first run kept.
* **Keyboard walk (scripted):** 14 Tab presses on each screen: every stop has an accessible name and a visible focus ring (13 or 14 of 14 on every screen).
* The project's own scan (SD-04, light and dark) reports 0 issues.
* **Not done:** no screen-reader session (VoiceOver, NVDA, TalkBack) was run. Escape and dialog behaviour were checked only through unit tests and the share-revoke browser flow, not a full manual pass. A tool pass is **not** a WCAG certification and none is claimed.

## 9. Functional workflow results

| Workflow | How it was checked | Result |
|---|---|---|
| Register, verify email (code from the synthetic mailbox), sign in | PW-03, real backend | Pass |
| Upload, processing, extraction and AI-search status | PW-03, real backend and OCR | Pass |
| Upload validation messages, wrong type, remove file | 13 unit tests; an invalid PDF is refused 422 by the real backend | Pass |
| Search, category, date filters, clear, sort, open record | 10 unit tests (mocked API) | Pass |
| Original document open and download | PW-03 | Pass |
| Individual summary, exact values and quotes | PW-03 with the real summary service; unit tests | Pass (CBC record: backend 503, section 12) |
| History summary | unit tests (mocked API) | Pass; not exercised live in a browser this sprint |
| Ask a question, answer, evidence sheet, retry | real local service, 6 of 6 answered (light/dark, 3 sizes); 503 shown and retried in unit tests and a scripted blocked-request run | Pass |
| Home question box only fills the composer | SD-07 | Pass |
| Share creation, copy link, revoke with confirmation | PW-03 | Pass |
| QR share draws a QR image | handoff script (decoding the QR was not automated; the image is never saved) | Pass |
| **Doctor email-code hand-off** (real share bound to a fictional doctor email, code read from the synthetic mailbox, doctor sees only the shared record, revoked share stops opening) | handoff script, real doctor site | Pass (10 steps) |
| Clinical-profile consent (allergies, family history unticked by default) | unit tests; the share API flags are sent only when ticked | Pass in unit tests. **Not** checked end to end on the doctor site. |
| Allergies and family history add, edit, delete | 11 unit tests (mocked API) | Pass in unit tests. **Not** run against the real backend in a browser. |
| Guardian states | existing guardian tests plus new ones | Pass (no live email) |
| Account deletion request with corrected confirmation | PW-03 | Pass |
| Theme switch, only `light` or `dark` stored | SD-08 and the session script | Pass |
| Session expiry, logout, back button, network failure then Try again | session script (all API calls forced to 401, then blocked) | Pass (7 of 7) |

## 10. Test commands and outcomes (final code)

| Command (from `frontend/`) | Result |
|---|---|
| `npm run typecheck` equivalent: `npx tsc --noEmit -p apps/patient` | Pass, no errors |
| `npm test` (client unit) | 18 of 18 |
| `npm run test:mobile` (Jest, patient) | **91 of 91** (7 suites; 47 are new this sprint) |
| `node --import tsx --test tests/patient.dashboard.browser.ts` (SD-01 to SD-09) | 9 of 9 |
| `node --import tsx --test tests/patient.web.browser.ts` (PW-01 to PW-04) | 4 of 4 |
| `npm run test:r8-quality` (includes the theme-storage guard and Android/iOS bundle export) | 5 of 5 |
| `npm run test:contracts` (disposable Postgres, development database not touched) | 9 of 9 |
| `npm run test:browser` (doctor and admin) | 26 of 26 |
| Sprint 2 scripts: `sprint2-capture`, `-sweep`, `-zoom`, `-a11y`, `-handoff`, `-session`, `-scenarios`, `-ask` (in `tests/screenshots/`) | results in sections 7 to 9 |

Not run: WebKit, native devices, screen readers.

## 11. First-run failures (kept, not hidden)

All logs are in `docs/evidence/ui/sprint2/logs/`.

* `workflows-first-run-after-wiring.log`: 15 of 35 old workflow tests failed right after the new screens were wired in. Cause: tests still used old labels (tab "Your data" is now "Data controls", "Copy link" now has distinct names, the file line text, the "Expand Report summary" step, a timeline pill). Each test was updated on purpose to the new, intended UI; no test was loosened. Support access moved to the Privacy tab.
* PW-03 failed three times in a row in `pw-first-run.log`, `pw-second-run.log`, `pw-third-run.log` for the same reason, one step at a time: after upload the app stays on the Upload success screen (use "View record"); the summary section no longer has an expand step; "Go to Your data" became the "Data controls" tab. Fourth run passed. These are intended UI changes, not product bugs.
* `a11y-first-run.log/.json`: 36 of 40 axe passes had findings (section 8). Real defects; fixed.
* `contracts-first-run-env-failure.log`: the disposable test database link was cleared by a machine restart. Relinked with the project helper; rerun passed 9 of 9. Not a code problem.
* `handoff-first-run.log` to `handoff-third-run.log` and `session-first-run.log` to `session-third-run.log`: my own check scripts had mistakes (a filename match too strict, the first checkbox was the allergies box, theme measured on the wrong element). The app behaved correctly; the scripts were fixed.
* `final-run-1-before-44px-change/`: the first complete final run. Everything passed; a size review then raised segmented choices and date buttons to 44 px, so the whole chain was run again (the folder `final/`).
* The first "before" capture failed to sign in because the backend only allows the browser origin on port 8081; the Sprint 1.1 build was then served on 8081 for the capture.
* Metro (the dev server) served an old cached bundle twice after edits; restarting it with a cleared cache fixed that. This is a development-server quirk, not an app bug.

## 12. Backend and AI reliability findings (investigated; no backend code was changed)

| # | Observation | Evidence | Cause (what is known) | Severity | Smallest fix recommended |
|---|---|---|---|---|---|
| 1 | CBC report summary request returns 503 `SUMMARY_UNAVAILABLE` | Reproduced on the fictional record `lab_report-2026-09-14.pdf` (hospital "Synthetic City Hospital"). The glucose record in the same account completes. 2 of 2 tries returned 503; the third hit the rate limit (429). Extraction for that record is `completed`. | The summary route's `safe()` wrapper turns any unexpected exception (anything that is not an `ApiError` or `SOURCE_INELIGIBLE`) into 503 and logs nothing. The fact catalogue code was run offline on the same CBC text and does not throw (2 facts found), and an ineligible source would give 409, not 503. So the failure is in the snapshot or job-insert step (database side). **Root cause not confirmed.** | Medium: one real report type cannot be summarised. | Log the exception class and Postgres error code (no content) inside `safe()` in `backend/src/summaries/routes.ts`, reproduce, then fix. |
| 2 | First question or index call sometimes returns 503 `RAG_UNAVAILABLE` | One UI capture got the "unavailable" state on the first question; the same question answered 4 of 4 times (150 to 190 ms) straight after. Earlier sessions saw first `rag-index` calls fail the same way. | `wrap()` in `backend/src/rag/routes.ts` has a 30 s abort and a catch-all that returns 503 for any error, with no log. A cold start of the local model is the likely trigger but is **unconfirmed**. | Low to medium | Same: log the error class once; keep the client's single "Retry question" button (no automatic loops). |
| 3 | History summaries are not kept | Only `POST /history-summary-jobs` and `GET /history-summary-jobs/:jobId` exist. | There is no list or latest endpoint. The app keeps the ids in memory for the session and says so. | Medium (a gap against "patients receive summaries") | `GET /history-summary-jobs` (patient scoped, newest first, with requested time). |
| 4 | No measurement aggregation endpoint | Values come from one `GET /documents/:id/summary` per record. Home and Timeline read the newest 8 records with a summary. | Not built. | Low | A patient-scoped endpoint returning reported facts with their evidence and document references. |
| 5 | No page numbers in summaries | `page` is always null; uncertainty code `page_locations_unavailable`. | Extraction keeps no page map for these sources. RAG citations do carry a page when the source has page bounds. | Low | Store page bounds at extraction time. |
| 6 | No cross-record trends | Measurements have no normalised test code, so only exact label plus unit can be matched. | Not built. | Low | Add a normalised code to reported facts. |
| 7 | No patient-visible doctor-access feed | Grants return only `view_count`. | Not built. | Low | An audit-backed read endpoint for the patient's own shares. |
| 8 | Repeated API client and repeated reads | Each screen rebuilt the API client on every render (Sprint 1.1 fixed two repeat reads). | `Panel` called `patientApi(session)` in render. | Low | **Fixed in this sprint** (client built once per session). |
| 9 | Document list shows "processing" next to "Text extracted" | The list's own status stays "processing" by design (migration 0007, tracker M14-008). | The detail screen uses the separate processing endpoint. | Cosmetic | The word is now muted; the chips carry the real state. |

Other gaps met while building (frontend could not close them alone): `api.upload` has no progress callback; category-suggestion endpoints exist but the client has no methods (so there is no suggestion step on Upload); no endpoint reports the real upload size limit (default 5 MB); `suggested_document_date` fields are missing from the shared `MedicalDocument` type; `RagResult` has no `safety_notice` field although the backend sends one (the UI recognises the standard sentence by its text); the shared `History` type lacks fields the server sends; `GET /sharing/grants/:id/documents` has no client method; the server has no document-date filter, no server-side category filter or sort on `GET /documents`, and no batch status call (two requests per record); `api.ask` does not pass the optional `category`; there is no change-password call while signed in (only recovery); full-account export is still pending the backend.

## 13. Remaining functionality gaps

* Upload: no percentage progress and no post-upload category-suggestion confirmation (needs client methods and a decision on the extra step).
* Records and Timeline: document-date filter and sort only cover loaded records.
* Summaries: no stored history.
* Ask: no exact-source-fallback state, no unsafe-request state (backend does not return them), no history, streaming or cancel.
* Profile: no change-password while signed in; full export pending.
* Sharing: a share cannot show its exact record list (no client method); the link cannot be recovered after leaving the page (backend never returns it again).
* Updates: only one additive block; not redesigned.
* Controls under 44 px: see section 8. Everything meets the 24 px WCAG 2.2 AA minimum.

## 14. Approval-dependent blockers (nothing was approved or enabled)

* CFG-06, CFG-07, CFG-11: automatic guardian disclosure, serious-finding rules and related notices stay off. The guardian box says what is and is not sent.
* `reported_flag` stays hidden until its approval decision exists.
* Page-level citations in summaries: need the extraction change above.
* WebKit: not run (see section 8). Needs `sudo apt-get install libevent-2.1-7t64 libgstreamer-plugins-bad1.0-0 libavif16`. **Sudo was not used; permission is needed.**
* Native Android or iOS devices: not tested. Browser screenshots say nothing about native behaviour.
* AWS and real email or AI keys: untouched.

## 15. Before and after

`docs/evidence/ui/sprint2/comparisons/<screen>/` holds `before-<size>-light.png` (Sprint 1.1 build, commit `becb7e5`) next to `after-<size>-light.png` and `after-<size>-dark.png`, at 1440×900 and 390×844, for Home, Records, Upload, Timeline, Summaries, Updates, Ask records, Sharing, Profile and Sign in. Home before and after are the same (dashboard preserved).

## 16. Screenshot ZIP

`~/Downloads/AI_Health_Wallet_Sprint_2_UI_Review.zip`. Contents: `after/` (8 sizes × light and dark × 9 screens), `scenarios/` (populated record detail, answered question and evidence, upload with a chosen file, sharing selection, empty states, loading, error, authentication; mobile, tablet, desktop; light and dark), `comparisons/`, `before/`, `zoom/`, `firefox/`, `logs/`, `a11y` and sweep data, and this report. Excluded: credentials, codes, tokens, share links, QR codes (none were captured), `.env`, databases, backups, `.bak` files. Screens show only the fictional `@example.invalid` account name.

## 17. Local preview

```
export HW_STACK_HOME=$HOME/.local/share/hw-local-stack-ui
./local-stack/up.sh --light --with-patient-web      # starts everything that is not running
open http://localhost:8081                           # patient site
open http://127.0.0.1:8026/messages                  # synthetic mailbox (verification and doctor codes)
open http://127.0.0.1:5173                           # doctor site
```
Fictional accounts for the screenshots are written to `$HW_STACK_HOME/run/*.json` by `frontend/tests/screenshots/seed-scenario.ts` (never printed or committed). The dev server can serve an old bundle after big edits; restart it with `npx expo start --web --localhost --port 8081 --clear` from `frontend/apps/patient`.

## 18. Files modified or added

Modified: `frontend/apps/patient/App.tsx`, `src/AuthArt.tsx`, `src/Home.tsx` (group roles only), `src/Updates.tsx`, `src/Workspace.tsx` (4,233 to 334 lines), `src/design.tsx`, `src/ui.tsx`, `src/Icon.tsx`, `src/workflows.test.tsx`, `frontend/packages/api/src/contracts.ts`, `frontend/packages/api/src/index.ts`, `frontend/tests/patient.web.browser.ts`.
Added: `src/Auth.tsx`, `Records.tsx`, `RecordDetailV2.tsx`, `Ask.tsx`, `Upload.tsx`, `Timeline.tsx`, `Summaries.tsx`, `Sharing.tsx`, `Profile.tsx`; tests `Ask.test.tsx`, `auth-profile.test.tsx`, `records.test.tsx`, `summariesSharing.test.tsx`, `uploadTimeline.test.tsx`; scripts `frontend/tests/screenshots/sprint2-{capture,sweep,zoom,a11y,handoff,session,scenarios,ask}.ts`; this report; text logs under `docs/evidence/ui/sprint2/logs/` plus the sweep and a11y data.
Not touched: backend, migrations, `themeStore.*`, fonts, the tracker (no requirement changed status with evidence), `.bak` files, any `.env`.

## 19. Local Git checkpoint

One local commit with the files above only (no PNG folders, no `.bak`, no `.env`). Not pushed. No `--no-verify`.

## 20. Recommended native mobile scope (next sprint, not started)

1. Port the Records, Record detail, Ask and Sharing structure to native with the same tokens; keep the bottom sheets as real native sheets.
2. Native theme persistence (the web storage exception does not apply there).
3. Camera capture in Upload, native file picker limits, and secure storage for sessions (already native).
4. Real-device checks: screen reader (TalkBack, VoiceOver), large text, keyboard avoidance in Ask, biometric prompts.
5. Needs backend first: upload progress hook, category-suggestion methods, history-summary list, share-record list.

## Notes the owner should know

* Browser-only checks were run. Nothing here claims native Android or iOS behaviour, WebKit or Safari behaviour, or a certified WCAG result.
* Visual review was done by me on the screenshots. The supervisor's own judgement of the look is still the real test.
* The `Updates` screen was kept close to its old layout; it is the one screen not fully redesigned.
