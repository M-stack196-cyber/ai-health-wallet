# Sprint 1 frontend report: shared design foundation and flagship patient dashboard

Date 2026-12-16. Branch `patient-web-adapter`. Starting point: Phase 8 commit `574be63`; no later commits existed. Everything here is local; nothing was pushed or deployed; no database other than a new disposable local-stack database was touched; no CFG item was approved. All data is fictional (`@example.invalid`).

## 1. Repository state at the start
Branch `patient-web-adapter`, clean tracked tree (only untracked `*.bak` backup files, all left alone). The frontend was already committed: Expo/React Native app with a react-native-web adapter, doctor and admin Vite apps, shared `@health-wallet/api` package.

## 2. Architecture assessment and decision
The patient **web** app already exists as the Expo web adapter (`index.web.ts`, `WebApp.tsx`, `metro.config.js` shims). It shares screens, state and API code with the native app. I kept it. **No architecture migration**: a separate React web app would duplicate ~60,000 lines of tested screens, and the shared code is what keeps web and phone behaviour identical. The cost is that web-only polish (CSS, hover) goes through React Native styles. This is a trade-off I recommend keeping for Sprint 2; revisit only if the supervisor requires a separate React DOM codebase.

## 3. Screen inventory
| App | Screen | Class |
|---|---|---|
| Patient | Sign in, Register, Verify, Recover/Reset | Preserve and refine (visual pass in Sprint 2; web tests for these screens are stale, see section 12) |
| Patient | **Home dashboard** | **Redesigned in Sprint 1** |
| Patient | App shell (sidebar, header, tab bar, drawer) | **Refined in Sprint 1** |
| Patient | Records, Upload, Timeline, Summaries, Updates, Ask records, Sharing, Profile (allergies, family history, guardians, security) | Preserve and refine; Ask records and Records are the next major redesigns |
| Patient | Native camera capture, native share sheet | Native-only; cannot be judged in a browser |
| Doctor | Share entry, OTP, overview, records, timeline, summaries, RAG Q&A | Preserve and refine; major redesign Sprint 3 |
| Admin | Patients, Processing, Guardians, Share grants, Deliveries, Settings, Serious rules, System health, Audit | Preserve and refine; major redesign Sprint 4 (admin must never show medical content) |
| Missing or blocked | Guardian report copies and serious-finding alerts (CFG-06/07/11), full-sharing consent wording screens (proposed, privacy review), lab-value charts (backend returns no structured values), page-level citations | Blocked by approval or by backend |

## 4. Original prototype: strengths and limits
The zip `HealthWallet-UI` is a single 140 KB clickable HTML file (Sign in, Create account, Home, Records, Upload, Timeline, Summaries, Ask records, Sharing, Profile, with invented data). Strengths: forest/emerald identity, Bricolage/Figtree/JetBrains Mono type, calm layout, clear nav groups. Limits: simulated data and actions, one fixed shell, no real status, no doctor or admin apps. The existing React Native app already follows it closely. **The Claude Artifact URL was not opened** (it needs a signed-in Claude session I do not have here); the zip was the visual reference. I did not re-read the FYP proposal .docx in this sprint; the proposal mapping below relies on `docs/PROPOSAL_TRACEABILITY_AND_RECONCILIATION.md` and the Phase 7 and 8 inventories.

## 5. Proposal to frontend mapping (patient dashboard slice)
| Proposal need | Dashboard element | Data source |
|---|---|---|
| Personal dashboard | Command header, status sentence | profile, documents, grants, status lookups |
| Document management and categories | Your vault (count, category meter, hospitals, latest date) | documents list |
| OCR/processing status | Recent records chips "Text extracted / Extracting / Queued" | `GET /documents/:id/processing` |
| Automatic indexing status | Chips "AI search ready / Not indexed yet / Indexing…" and the assistant's "N of M searchable" | `GET /documents/:id/indexing-status` (Phase 7, PROPOSED M08-023) |
| RAG Q&A with citations | Records assistant panel (honest capability list) | links to the Ask screen |
| Timeline | Timeline preview, dated records | documents list |
| Summaries | Latest history summary (session only), link | existing summary flow |
| Sharing and expiry | Secure sharing (active count, last three grants and state) | `GET /sharing/grants` |
| Recent access and activity | Access and activity feed from real timestamps | documents, grants, summaries |
| Quick actions (6) | Upload, Records, Ask AI, Timeline, Summaries, Share | existing routes |

## 6 to 8. What was built
**Design foundation** (`frontend/apps/patient/src/`):
* `theme.ts`: palette moved to the brief (cloud `#F5F8F6`, emerald `#196C5C`, mint `#DDF3E7`, forest `#0F3028`, jade accent `#4DBE97`; dark foundation already matched), new `space` scale, `typeScale`, a manual theme preference (Match device / Light / Dark, memory only, because this app writes nothing to browser storage).
* `design.tsx` (new): `Meter` (proportion bar with named legend and one spoken summary), `Fact`, `StatusChip` (icon plus words, never colour alone), status wording that maps unknown backend values to "Status unavailable", never to success.
* `Icon.tsx`: sun, moon, monitor icons.
**Shell** (`Shell.tsx`): theme button in the header, wider content column (1360), tighter top spacing, the sidebar footer no longer shows a decorative bar or an empty size figure ("4 files · loaded", a bug from missing `size_bytes`) and says "Private by design" with a true statement instead.
**Data** (`WorkspaceData.tsx`, `packages/api`): additive `indexingStatus()` client call; one-shot status lookups for the 8 newest records (no polling; "Refresh status" is a button); failures give `null` and show "Status unavailable".
**Dashboard** (`Home.tsx`): command header with a computed status sentence; dark "Records assistant" panel (accurate capabilities: grounded in own records, cites sources, says when evidence is missing, not medical advice; no sample answers); vault panel; secure-sharing panel; six quick actions; Recent records with real two-stage status and an AI-search meter; timeline preview; latest history summary; access and activity feed. The old five equal stat cards, the all-zero "Document processing" grid (it showed "Processing 4, Completed 0" for records whose text was in fact extracted) and the duplicate "Recently added" list were removed.
Not done by design: lab-value charts and reference ranges. The backend returns reports as documents, not structured values, so any chart would be invented. The vault meter is the only chart and it counts real documents.

## 9 to 11. Screenshots (`docs/evidence/ui/sprint1/`)
`before/` and `after/`: light and dark, at 320x640, 360, 390, 430 (phones), 768x1024 and 1024x768 (tablet), 1366 (laptop), 1440, 1920 and 2560 (desktop); each as a viewport shot and a full-content shot, plus `checks.json` (overflow and small-control sweep over the 15 widths). Notes: the "before" full-content images show only the first screen because the old capture did not grow the window (the app scrolls inside one content area); the "before" desktop and tablet images were taken correctly after a first batch that showed the sign-in screen (that first batch was overwritten). The account is fictional; no OTPs, tokens or share links appear.
**Not verified:** a real phone, Safari or Firefox, browser zoom beyond the 15-width sweep, device orientation changes (only the 768x1024 and 1024x768 pair), Android/iOS native rendering.

## 12. Test results (first runs kept in `docs/evidence/ui/sprint1/logs/`)
| Command (from `frontend/`) | Result |
|---|---|
| `npm run typecheck` | pass |
| `npm test` (shared client) | 18/18 |
| `npm run test:mobile` (jest) | **first run 33/35: two tests failed.** (a) they looked for the removed "No completed documents" card; I replaced the assertion with "nothing claims text was extracted when the status call gave no answer" and made the call-count check count only the list endpoint; (b) the rerun then exposed a **real bug in my new code** (a malformed status response threw); fixed. Result 35/35, then 41/41 with 6 new dashboard tests (`dashboard.test.tsx`). Log: `mobile_jest_*`. |
| `node --import tsx --test tests/patient.dashboard.browser.ts` (new, real Chrome, local stack) | first run 4/6 (two mistakes in my own test: upper-case CSS text, button name); 6/6 after fixing the test: sections present, theme change, no overflow 15 widths x 2 themes, project accessibility scan clean (lowest contrast 4.84 light, 6.17 dark), keyboard focus ring, quick action |
| `npm run test:contracts` (phase8, isolated DB, real backend) | first run failed to start (test PostgreSQL link under `/tmp` had vanished; `relink.sh` restored it); rerun 9/9 |
| `npm run test:r8-quality` | 5/5 |
| `npm run test:browser` (doctor and admin) | 26/26 |
| `expo export` Android + iOS Hermes bundles | exit 0 (JavaScript bundle compiles; **not** a device run) |
| `tests/patient.web.browser.ts` (older patient web test) | **1/4. Failing and not fixed**: PW-01 to PW-03 look for registration-screen labels ("Date of birth (YYYY-MM-DD)") and banner text the current sign-in screen does not have. I did not touch those screens (`App.tsx` unchanged), so these tests were stale before Sprint 1; I did not run them on the previous commit to prove it. |
Accessibility: WCAG 2.2 AA is a target, not a certification. The scan checks labels, names, focusable controls and a contrast reference; there was no screen-reader session, no zoom-400% reflow test, no reduced-motion test (the dashboard adds no animation).

## 13. Preserved
Auth flow, all existing routes and quick-action destinations, record detail drawer, sharing, Ask, doctor and admin apps (26/26 browser tests), native Android/iOS bundle compile, API client (additive only), backend untouched.

## 14. Files
Added: `apps/patient/src/design.tsx`, `apps/patient/src/dashboard.test.tsx`, `tests/patient.dashboard.browser.ts`, `tests/screenshots/{capture,seed-patient}.ts`, `docs/SPRINT_1_FRONTEND_REPORT.md`, `docs/evidence/ui/sprint1/**`.
Changed: `apps/patient/src/{theme.ts,Icon.tsx,Shell.tsx,Home.tsx,WorkspaceData.tsx,workflows.test.tsx}`, `packages/api/src/index.ts`.

## 15. Remaining UI requirements and honest gaps
* Fonts still load from Google Fonts at runtime. For a health product this leaks a visit to a third party and is slow; self-host the three OFL fonts (needs the font files and a decision on bundling; Sprint 2).
* The 768 and 820 width sweep found one control under 24 px (probably the collapsed-sidebar toggle) and the search placeholder is clipped at 768; fix in Sprint 2.
* Theme choice is not remembered across reloads (deliberate, no browser storage).
* "Latest history summary" is session-only by existing design.
* Records, Upload, Ask records, Sharing, Profile, auth screens still carry the older styling.
* Native mobile, doctor and admin not started (as instructed).

## 16. Backend-dependent or blocked
Indexing chips need the Phase 7 endpoint (PROPOSED); the local stack reports "Not indexed yet" for every record because automatic indexing is not run in the local demo worker, not because indexing failed. Lab charts need structured values (none exist). Guardian report content, alerts: CFG-06/07/11. Full-sharing consent screens: privacy review.
One unexplained event: the first seeding upload on the *older* stack returned HTTP 400 once and succeeded on a repeat; the body was not captured. It resembles the open P2-13 failure; recorded, not diagnosed.

## 17. How to run the preview
```
export HW_STACK_HOME=$HOME/.local/share/hw-local-stack-ui   # a separate local stack with all 34 migrations
./local-stack/setup.sh && ./local-stack/up.sh --light --with-patient-web
cd frontend && HW_SEED_OUT=$HW_STACK_HOME/run/screenshot-patient.json node --import tsx tests/screenshots/seed-patient.ts
```
Open http://localhost:8081 and sign in with the account named in that JSON file (a fictional account; read the file yourself, it is not printed here). Stop with `./local-stack/down.sh`. Metro may serve an old bundle after edits on this machine; restart it with `--clear`. Other local URLs: doctor http://127.0.0.1:5173, API http://127.0.0.1:5000/api/v1/health, mailbox http://127.0.0.1:8026/messages.
I did **not** use the older stack's `--reset` (an attempt to delete its database was blocked); it still exists under `~/.local/share/hw-local-stack` but its database lacks migrations 0024 to 0034, which made `GET /sharing/grants` return 500 there.

## 18. Recommended Sprint 2
Records library and record detail (the most-used screen), then Ask records (chat, citation cards, insufficient-evidence states), self-hosted fonts, the 768/820 fixes, and tests for the sign-in screens; then Sprint 3 native mobile shell, Sprint 4 doctor, Sprint 5 admin.
