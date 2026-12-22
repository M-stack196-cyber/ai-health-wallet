# Sprint 7.2A: Audit Reconciliation and Cross-Platform Test Infrastructure

Date: 2026-12-22 (updated after the final quality-gate resolution). Nothing was committed or pushed. No migration was applied and no database or AWS was contacted. Auth *screen* code changed in one narrow way (see section 5).

## 1. Repository baseline

| Item | Value |
|---|---|
| Branch | `patient-web-adapter` |
| HEAD | `6a7be14` (the baseline named in the task) |
| Machine | macOS, Google Chrome installed at `/Applications/Google Chrome.app` |
| Starting tree | Untracked evidence PNGs/zips and `docs/FINAL_PROJECT_GAP_ANALYSIS.md` only |

## 2. Audit corrections (`docs/FINAL_PROJECT_GAP_ANALYSIS.md`)

1. **Counts recalculated** from the 29 matrix rows; each requirement is in exactly one class (section 3 below). The earlier chat summary (8/8/9) was wrong.
2. **Patient web scope.** Rewritten: the proposal (Section 5, "patient friendly mobile and web application"; Section 8, React Native plus React.js or Next.js) puts a patient web interface in scope. CFG-13 now reads as approval of the *web adapter implementation*. The `web` platform in `app.json` and the adapter stay. Tasks T9 and the sprint text no longer suggest removal. I quote the proposal wording as you supplied it; I did not open the proposal file in this sprint.
3. **Native wording.** Now says an Android debug APK was reportedly built (owner statement; no APK or record exists in the repository, `git ls-files` shows none and docs do not mention it) and that successful launch and device workflows are unverified.
4. **Migrations 0035/0036 and the AWS database** are described as historically reported and currently unverified, because no database was contacted.
5. **Evidence types** are defined separately in section 3 of the analysis: historical test evidence, synthetic fixtures, actual runtime verification, production acceptance.
6. **Agentic orchestration.** Requirement 29 moved to "Implemented and verified (local)". The LangGraph RAG workflow may satisfy the multi-step requirement. No autonomous planning agent is assumed. T13 now only records this in writing.
7. Section 6 browser-testing text is marked as fixed by this sprint.

## 3. Corrected 29-requirement classification counts

| Classification | Count | Requirements |
|---|---|---|
| Implemented and verified (local, synthetic) | 8 | 3, 9, 12, 17, 19, 20, 22, 29 |
| Implemented, verification pending | 9 | 1, 2, 4, 5, 6, 7, 8, 16, 18 |
| Partially implemented | 9 | 10, 11, 13, 14, 15, 21, 25, 26, 27 |
| Not implemented | 0 | none |
| Blocked | 3 | 23, 24, 28 |
| Total | 29 | |

I re-counted the matrix rows with a script. It gave 8 verified, 9 pending, 9 partial, 3 blocked.

## 4. Browser infrastructure changes

New shared resolver `frontend/tests/browser.ts`, exporting `resolveBrowser()` (testable) and `browserPath()` (cached). Order:

1. `HW_CHROME`, if set. If the file does not exist it is an error, never a silent fallback.
2. A browser in the usual place for the platform: macOS Google Chrome or Chromium app; Linux `/usr/bin/google-chrome`, `google-chrome-stable`, `chromium`, `chromium-browser`, `/snap/bin/chromium`.
3. Playwright's managed Chromium, if installed.
4. Otherwise a clear error that lists what was checked and the three ways to fix it.

No new dependency. It reuses `@playwright/test`, already installed. Every hard-coded `/usr/bin/google-chrome` (and the `HW_CHROME ?? "/usr/bin/google-chrome"` forms) now calls `browserPath()`. Launch arguments (`--no-sandbox`, headless and so on) and all assertions are unchanged. A search for `google-chrome` under `frontend/tests` now finds only the resolver. The Deliverable 1 screenshot helper `deliverable1/common.ts` uses the same resolver.

Linux behaviour is covered by unit tests with injected paths only. I had no Linux machine, so real Linux launches were not run.

## 5. Final security-policy decision (R8-BUILD-02)

**Decision (owner, verified technically in this sprint):** one narrowly scoped browser `sessionStorage` exception, for pending email-code challenge metadata only. It is not a general storage allowance. Every other patient source file stays under the existing ban on `AsyncStorage`, `localStorage` and `sessionStorage`. The theme store keeps its own older, separate exception.

### 5.1 Is the challenge ID a bearer credential? No.

Checked in `backend/src/auth/routes.ts` and `backend/src/auth/security-repository.ts`:

| Action | What the server needs | Challenge ID alone? |
|---|---|---|
| Verify email (`POST /auth/verify-email`) | account email **and** challenge ID **and** the six-digit code | No |
| Reset-password verify (`POST /auth/reset-password/verify`) | same three | No |
| Reset password (`POST /auth/reset-password`) | a separate `reset_token` returned only after the code is accepted | No |
| Resend / forgot | the email; the ID is only a hint to keep the same challenge | No access granted |

- The code is checked against a keyed hash that includes the patient, email, challenge ID and a server secret. The server also checks that the purpose matches and that the challenge is unexpired and unconsumed.
- After 5 wrong codes the challenge is consumed and locked (`failed_attempts`, `EMAIL_OTP_MAX_ATTEMPTS`). Rate limits apply per email and address.
- The reset token is kept in memory only (`Auth.tsx`, "it is not saved") and is never written to storage.
- No safe-lifecycle problem blocked the exception. I did not stop to report one.

### 5.2 Exact approved stored schema

One key, `health-wallet-auth-challenge-v1`. Exactly four fields, no others:

```
{ "challenge_id": "<uuid>", "expires_at": <ms epoch>, "purpose": "verify_email" | "reset_password", "resend_at": <ms epoch> }
```

Never stored: access or refresh tokens, passwords, one-time codes, reset tokens, email addresses, patient, medical or guardian data.

### 5.3 Lifecycle and validation (all implemented and tested)

| Requirement | How it is met |
|---|---|
| 1 Strict schema validation | `validateAuthChallenge` in `authChallengeStore.types.ts`: plain object, exactly the four keys, UUID id, safe positive integers |
| 2 Known purposes only | Exactly two. `doctor_share_otp` and `guardian_invitation` are rejected |
| 3 Malformed, invalid, expired rejected | Malformed or invalid: error shown and the value is **removed**. Expired: not restored and removed. A time more than 15 minutes ahead is rejected (the server issues 5 minutes) |
| 4 Removed after success | Already done in `Auth.tsx` (verify and reset paths) |
| 5 Removed when replaced or abandoned | A new save overwrites the single key. "Change email" clears it. Added: a successful **sign-in** also clears it (`Auth.tsx`, +2 lines), so a half-finished verification cannot linger or carry to another account |
| 6 Logout and account transition | Pre-login metadata only, cleared at sign-in. The tab's `sessionStorage` also ends with the tab. No tokens exist in it to clear at logout |
| 7 Not shared across purposes | One key holds one challenge; purposes are validated and the server enforces the purpose |
| 8 Not logged | Searched: no `console` or logger calls in the auth screen or stores. Test ACS-08 confirms no console output |

The save path re-validates and copies the four fields explicitly. The phone store (`authChallengeStore.ts`, device keychain, this device only) uses the same key, schema and cleanup.

### 5.4 Limits, stated plainly

`sessionStorage` is **not encrypted** and any script running in the page can read it, including script injected by a cross-site-scripting (XSS) flaw. Mitigation here is limited exposure: the value is non-secret and useless without the email and the emailed code, expires in 5 minutes, and dies with the tab. This does not reduce the need for XSS defences such as a Content Security Policy. Not changed in this sprint.

### 5.5 How R8-BUILD-02 now checks it

All storage usages were reviewed, not only the first one. The previous run stopped at the first violation.

- The generic loop still bans plain storage in every patient source file, except the theme store and the challenge web store.
- The challenge web store is **not skipped**. It is held to stricter checks: `sessionStorage` appears exactly once, only via the shared validated store; no other storage API and no direct reads or writes; no sensitive words and no parsing of its own; stays under 15 lines.
- The shared schema is imported and checked: exact key, exact four fields, exact two purposes, and it must reject extra `email`, `otp`, `token`, `password`, `access_token`, `refresh_token` and `reset_token` fields. The schema file must touch no storage itself.
- Only other violation found: a **comment** in `platform.web.ts` that contained the word `sessionStorage`. It had no storage code. I reworded the comment and left the test strict.
- **Mutation check:** I temporarily (1) added `window.localStorage` use to the web store and (2) added an `email` field to the schema. R8-BUILD-02 failed both times with a clear message. The files were then restored and diffed identical.

### 5.6 Dedicated security tests

`frontend/apps/patient/src/authChallengeStore.test.tsx`: **23 passed, 0 failed.** They cover exact schema and key (ACS-01), no sensitive field written (ACS-02), purposes and replacement (ACS-03), 16 malformed or invalid payloads each rejected and removed (ACS-04), expiry (ACS-05), clear (ACS-06), id normalisation (ACS-07) and no console output (ACS-08).

## 6. Doctor P8-WEB-03 intermittent failure: investigation

**Observed:** 1 failure in the first full doctor run: `page.waitForEvent("download")` timed out at 30 s. The click itself had completed. The download never fired.

**Reproduction attempts (no change to test or app):**

| Attempt | Result |
|---|---|
| Second full suite | 7 / 7 pass |
| Isolated P8-WEB-03, 2 runs, then 10 runs | 12 / 12 pass |
| Vite dependency cache cleared (moved aside), 3 full runs | 3 / 3 pass (7 / 7 each) |
| 6 CPU busy-loops during 5 full runs | 5 / 5 pass |
| Final verification run | 7 / 7 pass |

About 23 executions of this test after the failure: 0 failures.

**Hypotheses checked and ruled out by reading the code** (`frontend/apps/doctor/src/App.tsx`):
- A dropped click: `run()` clears its lock before it clears `busy`, so an enabled button means a free lock.
- A stuck `busy` flag: `dispose()` does not change the version counter that guards `setBusy(false)`.
- Missing `acceptDownloads`: the test context sets it, and it passes normally.
- Cold Vite: reproduced by clearing the cache, no failure.

**Conclusion: unresolved, intermittent.** I could not reproduce it or identify a cause. It occurred once, on the first launch of Chrome through the new resolver. I made **no fix and no claim of one**. I did not add retries or raise timeouts. If it returns, capture `page.on("console")`, request logs and a Playwright trace on the failing run.

## 7. Modified files

Modified (22): in `frontend/apps/patient/src/`: `Auth.tsx`, `authChallengeStore.ts`, `authChallengeStore.types.ts`, `authChallengeStore.web.ts`, `platform.web.ts` (comment only). Also `frontend/package.json` (script `test:browser-path`), and under `frontend/tests/`: `admin.browser.ts`, `backend.contract.ts`, `doctor.browser.ts`, `patient.dashboard.browser.ts`, `patient.web.browser.ts`, `r8.quality.ts`, and screenshot scripts `capture.ts`, `sprint2-{a11y,ask,capture,handoff,scenarios,session,sweep,zoom}.ts`, `deliverable1/common.ts`.

New: `frontend/tests/browser.ts`, `frontend/tests/browser.test.ts`, `frontend/apps/patient/src/authChallengeStore.test.tsx`, `docs/SPRINT_7_2A_TEST_INFRASTRUCTURE_REPORT.md`, `docs/FINAL_PROJECT_GAP_ANALYSIS.md`.

Not modified: any migration, backend file, doctor or admin app code, `app.json`, or any existing test assertion except the deliberate R8-BUILD-02 policy update above.

## 8. Commands executed (final verification, one at a time, from `frontend/`)

1. `npm run typecheck`
2. `node --import tsx --test tests/browser.test.ts`
3. `npx jest --runInBand src/authChallengeStore.test.tsx` (in `apps/patient`)
4. `npx jest --runInBand src/workflows.test.tsx src/auth-profile.test.tsx`, then the full patient suite `npx jest --runInBand`
5. `npm test` (shared API client)
6. `node --import tsx --test tests/doctor.browser.ts`
7. `node --import tsx --test tests/admin.browser.ts`
8. `node --import tsx --test tests/r8.quality.ts`

Also during the work: the mutation checks, the reproduction runs in section 6, and read-only `grep`, `sed` and `git` commands. Backend contract tests were **not** run: no confirmed disposable PostgreSQL was set up.

## 9. Actual results (final run)

| # | Check | Passed | Failed | Skipped | Cancelled |
|---|---|---|---|---|---|
| 1 | Typecheck | exit 0 | none | n/a | n/a |
| 2 | Browser resolver tests | 9 | 0 | 0 | 0 |
| 3 | Challenge storage security tests | 23 | 0 | 0 | 0 |
| 4 | Auth workflow tests (2 suites) | 46 | 0 | 0 | 0 |
| 4b | Full patient jest (10 suites) | 128 | 0 | 0 | n/a |
| 5 | Shared API client | 18 | 0 | 0 | 0 |
| 6 | Doctor browser suite | 7 | 0 | 0 | 0 |
| 7 | Admin browser suite | 19 | 0 | 0 | 0 |
| 8 | **Complete R8 quality suite** | **5** | **0** | **0** | **0** |

R8 detail: R8-BUILD-01 (Android and iOS bundles export) through R8-BUILD-05 all pass. Earlier in the sprint R8-BUILD-02 failed with the first violation; the resolved results are above. The patient jest count rose from 105 (2026-12-21) to 128: +23 new challenge storage tests.

Linux: resolver behaviour is checked only by the injected-path unit tests (BR-04 to BR-08). **No Linux runtime verification was done.**

## 10. Remaining environmental limitations

- Browser launches were proven on macOS only.
- P8-WEB-03 is an unexplained one-off (section 6).
- `frontend/tests/backend.contract.ts` was edited (browser path) but never run; it needs a disposable PostgreSQL 16 with pgvector.
- The ad-hoc strict check of `tests/` shows 15 pre-existing type errors in `admin.browser.ts` lines 1117 to 1126. `tests/` is not part of the project typecheck.
- Not verified: native execution (an Android debug APK was reportedly built; launch and workflows unverified), the development and AWS database migration states, the XSS posture of the deployed web app, the challenge store in a real browser (tests use injected storage; R8 checks the wiring statically).
- Open and unchanged: CFG-06/07/11 blocks, no approved AI model, CFG-13 approval of the web adapter.

## 11. Git diff summary

`git diff --stat`: 22 files changed, 183 insertions, 63 deletions (tracked files). Four untracked source and test files plus two docs. Largest changes: `authChallengeStore.types.ts` (strict schema and store factory), `r8.quality.ts` (+31 lines of exception checks). Nothing committed or pushed.

## 12. Final Sprint 7.2A acceptance recommendation

**Recommend acceptance, with two stated caveats.** The acceptance target was a fully passing R8 suite with narrowly scoped, explicitly tested controls. That is met: R8 5/5, the exception is limited to four non-secret fields, it was proven to fail when broken, and 23 dedicated tests pass. Cross-platform browser resolution works on macOS and is unit-tested for Linux.

Caveats to carry forward: (1) P8-WEB-03 remains an unexplained single failure, watch it; (2) the new sign-in cleanup and stricter read-time validation change auth-screen behaviour slightly (never weaker), so it deserves a manual device check when native testing starts.

**Recommended next task:** gap-analysis T1, the doctor view of consented allergies and family history. Then T2, running the identity suites against a disposable database.
