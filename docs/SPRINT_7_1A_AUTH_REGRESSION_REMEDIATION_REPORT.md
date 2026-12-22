# Sprint 7.1A: Authentication regression remediation report

Date: 2026-12-22. Branch `patient-web-adapter`. Nothing is committed or pushed.

## 1. Repository baseline

- HEAD `15a87c1` (Sprint 7.2B). The regression was introduced by commit `40c8087` ("implement secure six-digit OTP"). It changed the implementation and most tests, but missed three places in `backend/src/phase6/phase6.test.ts` and some other helpers (section 7).
- Written and checked on macOS. The real database suites were run earlier on the Ubuntu ThinkPad.
- Not touched: document validation, timeouts, the P2-13 upload interruption (still unresolved, as instructed), any `.env` file, any database, AWS.

## 2. Original failing test evidence (kept as reported from the ThinkPad)

| Suite | Result |
|---|---|
| Backend TypeScript | passed |
| Identity security | 49 passed, 0 failed, 1 intentionally skipped |
| Guardian and documents | first 32/33, then 33/33 on a diagnostic rerun (P2-13 intermittent, unresolved) |
| Document closure | 25/25 |
| Phase 6 doctor sharing | **24/27 passed, 3 failed** |

Phase 6 failures: **P6-04** (`phase6.test.ts:183`, expected 403, got 202), **P6-10** (`:230`, expected 3 dispatched emails, got 1), **C2-04** (`:504`, a secret-length assertion failed on a six-digit doctor OTP).

## 3 and 4. Root cause and classification

| Test | Root cause | Classification |
|---|---|---|
| P6-04 | Since 40c8087, `requestOtp` in `backend/src/sharing/repository.ts` answers a request made inside the resend cooldown with **202 and the existing challenge** (`challenge_id`, `expires_in`, `resend_after`) instead of 403. This is deliberate: the doctor page needs the timer. Nothing new is created, queued or sent. | **Outdated test.** The old test checked an HTTP status, not the guarantee. No implementation defect. |
| P6-10 | The test calls the legacy `security.issueChallenge()`. It still exists only so old link tokens can be consumed. It makes a 64-hex token. The email dispatcher (`security-email.ts:123`) correctly refuses a non-six-digit token for `verify_email` and `reset_password`, so two of the three emails were never sent. The supported path is `issueOtpChallenge`, reached through `POST /auth/verification/resend` and `POST /auth/forgot-password`. | **Outdated test** (obsolete interface). The dispatcher refusal is correct and was kept. |
| C2-04 | The test required every secret to be longer than 20 characters, including the six-digit doctor OTP. Its failed-attempt fixture also sent `uuid.000…0` (64 zeros), which is a malformed legacy credential, not a real wrong six-digit code. | **Outdated test.** |

Result: no implementation defect was found, so no production code was changed.

## 5. Exact changes (all tests)

`backend/src/phase6/phase6.test.ts`
- **P6-04** rewritten. Same scenarios (identity validation, expired challenge, five wrong codes, cooldown, rate limit) plus proofs, see section 6.
- The `wrongOtp` helper and the leak check moved to `backend/src/auth/otp-test-helpers.ts` with standalone tests (section 13).
- **P6-10** now mounts the real identity routes in the test app (`createPatientRoutes`, `/api/v1/auth`) and uses the real endpoints. The expected count stays at **3**.
- **C2-04**: long secrets keep length and format checks (share link `sh1.`+64 hex, doctor token `ds1.`+uuid+64 hex, patient token three-part, AI service token over 20 characters). The OTP and the wrong OTP are checked as exactly six digits, as strings, with leading zeroes kept. The failed attempt is now a real wrong six-digit code, and the test confirms it reached verification (`attempt_count = 1`). Added API-log checks for record text (`Glucose: 90 mg/dL`, `90 mg/dL`, `Glucose`).
- Incidental matches: see section 13 (the first version of this rule was too broad and was replaced).

Other tests with the same obsolete assumption:
- `backend/src/phase9/phase9.test.ts` (two places): the captured OTP was the whole `id.123456` string, but verification needs the six digits. Fixed with `.token.split('.')[1]` (the pattern already used in that file).
- `frontend/tests/backend.contract.ts`: the doctor helper looked for a 64-hex token and for the challenge id in the email, and the browser step used the old field label. Replaced with `emailedOtp(email)` (finds the email by recipient and subject, reads the six digits) and the label "Six-digit email verification code".

## 6. Security guarantees now proved by P6-04

- Immediate resend cannot bypass the cooldown: 4 suppressed requests get the same generic 202 shape, repeat only the challenge id the doctor already has, and never return the code.
- No new usable challenge: row counts in `doctor_otp_challenges` and `patient_auth_challenges` are unchanged.
- No new email: the outbox row count and the dispatched email count are unchanged (after a drain).
- The existing challenge is not invalidated: it still verifies and opens a session afterwards.
- The persistent rate limit still returns 429 (checked twice) and still creates nothing.
- Expired challenge cannot authenticate. Five wrong six-digit codes exhaust the attempts, the correct code is then refused, and no session row exists.
- Binding: the code fails for another grant and for another doctor email.
- A denied request (unknown share token) returns only `SHARE_ACCESS_DENIED` and the generic message.

P6-10 proves for all three purposes: each of the three eligible recipients gets exactly one email (subject and purpose-specific text), a verified account and an unknown address get the same generic API answer and no email, queue payloads hold no plaintext address, no medical or profile text is in the emails, and the codes belong to their own challenge and account (a reset code is refused for another account, the right codes are accepted). The guardian email stays an invitation token, not a six-digit code.

## 7. Audit findings

Fixed: items above. **Reported but not changed (cannot be run on this Mac):**
- `frontend/tests/backend.contract.ts` test **P8-API-01**: was still on the legacy 64-hex token flow. **Fixed in the final review (section 13).**
- Still affected, **not changed** (need a live local stack with a mail catcher; not part of the checks here): `frontend/tests/patient.web.browser.ts` (`mailedCode`, line 37 to 42, and the field label "Complete code from email" at line 87), `frontend/tests/screenshots/seed-patient.ts` (line 23, posts `{token}` to `/auth/verify-email`) and `frontend/tests/screenshots/seed-scenario.ts` (line 41, same). They parse a 64-hex token from the verification email, which is now a six-digit code, so they will fail to find a code.
- Guardian invitation emails still use the 64-hex token (correct, not a defect). `issueChallenge` is still tested on purpose in `identity-security.test.ts` for the old-link path.

## 8. Actual test results on this Mac

| Check | Result |
|---|---|
| `npm ci --ignore-scripts` in `backend/` (to get the compiler) | done, installs into the git-ignored `node_modules` |
| `npm run typecheck` (backend, covers tests) | **passes**, 0 errors, run after all edits |
| `leaksCode` and `wrongOtp` logic, standalone Node check | the expected 4 classifications and the 2 helper outputs were all correct |
| `node --import tsx --test src/auth/otp-test-helpers.test.ts` (no database) | 5 tests, 5 pass, 0 fail, 0 cancelled, 0 skipped |
| Real-database suites | **not run** (below) |

## 9. Pending ThinkPad tests (not run here)

This Mac cannot run them: `infrastructure/identity/run.mjs` uses `/usr/lib/postgresql/16/bin` and a pgvector build at `/tmp/hw-phase5-pg` (absent), and it has PostgreSQL 17. Nothing was claimed as passed. Pending: `phase6:test` (the three fixes, P6-12), `identity:phase1:test`, `phase2:guardian-documents:test`, `core7:test`, `phase7:test`, `phase9:test` (phase9 edit), and frontend `test:contracts` (contract edit).

Exact commands on the ThinkPad (from `backend/` unless stated; each uses its own disposable database through the runner):

```
git status && git log -1 --oneline
npm run typecheck
node --import tsx --test src/auth/otp-test-helpers.test.ts
npm run phase6:test
npm run identity:phase1:test
npm run phase2:guardian-documents:test
npm run core7:test
npm run phase7:test
npm run phase9:test
cd ../frontend && npm run test:contracts
```
`phase6:test` needs the pgvector prefix and a Python path as the runner requires (`PHASE3_PYTHON=<absolute path>`), the same as in the earlier ThinkPad run. Run the suites one at a time, record exact pass, fail and skip counts, and report any failure with its output. Do not add retries or longer timeouts.

## 10. Git diff summary

Modified: `backend/src/phase6/phase6.test.ts`, `backend/src/phase9/phase9.test.ts`, `frontend/tests/backend.contract.ts`. New: `backend/src/auth/otp-test-helpers.ts`, `backend/src/auth/otp-test-helpers.test.ts`, this report. No production code, migration, `.env` or database change.

## 11. Remaining limitations

- Everything above that needs a database is unverified until the ThinkPad run. A P6-04, P6-10 or C2-04 assertion could still need a small adjustment, for example the exact outbox row count.
- The patient browser test and two seed scripts are still outdated (section 7).
- The intermittent P2-13 upload interruption and the single P8-WEB-03 timeout are unchanged and unexplained.

## 12. Acceptance recommendation

Accept the diagnosis: all three Phase 6 failures come from outdated tests, and the six-digit OTP implementation keeps its security guarantees. Accept the test changes only after the ThinkPad run passes for `phase6:test`, `phase9:test` and `test:contracts`.

## 13. Final source review corrections

**1. Leak detection (C2-04).** The old rule ignored any six-digit match preceded by two digits and a period, so `OTP=12.482913` was hidden. That was too broad. It is replaced by `leaksCode` in `backend/src/auth/otp-test-helpers.ts`. It ignores only a **complete, range-checked ISO-8601 timestamp with fractional seconds and a zone** (for example `2026-01-01T00:00:01.482913Z`). Only that span is removed. The rest of the line is still searched. A time without a date, a timestamp without a zone, and an impossible date are not ignored. Standalone tests H-02 and H-03 cover: a normal leak, a leading-zero leak, a code inside JSON, `OTP=12.482913`, an incidental timestamp (ignored), a real leak on a timestamp line, a code glued to a timestamp, repeated occurrences, and longer digit runs (a different number). All long-secret, record-text and question assertions in C2-04 are unchanged. Known limit: text that is a perfectly valid full timestamp is trusted as a timestamp.

**2. Phase 9 OTP parsing.** Both places now use `otpFromEnvelope(token, expectedChallengeId)`. It requires the envelope `<challenge-id>.<six digits>` (the current mailer contract in `security-email.ts`), checks that the id equals the challenge returned by the API, returns a string with leading zeroes kept, and throws on anything else (missing, wrong id, 5 or 7 digits, hex, extra parts, whitespace). Tests H-04 and H-05.

**3. P6-10 encryption claim.** The comment said "no address and no code". Only addresses were asserted. The claim now matches the checks: no plaintext address in the stored bytes; nonce is 12 bytes and tag 16; payloads are removed after delivery. Authenticated ciphertext is covered by the existing test '1B' in `identity-security.test.ts`. I did **not** search random ciphertext for the six-digit code, because that could match by chance. Instead the test checks that at rest the code exists only as a 64-hex HMAC hash that differs from the code. The generic-response check now compares eligible and ineligible requests for the **same purpose** (verification: unverified vs verified account; reset: real vs unknown address), ignoring only `challenge_id` (still checked to be a uuid). The count stays at exactly 3 emails.

**4. Doctor resend assertions.** The outbox query now joins `patient_security_email_deliveries.challenge_id` to `doctor_otp_challenges.auth_challenge_id` (the schema reference; both equal the challenge id). The rate-limit loop now uses `sharing.requests - 1` suppressed requests, so the next request is the first over the budget (the first request used one). To show it is the intended budget (per link and doctor email) and not an unrelated exhausted one, a second link for the same email and IP is served immediately after the 429. No production limit was changed.

**5. P8-API-01** now uses the real flow: `register` returns the challenge, `verifyEmailOtp` with the six digits from the email, `forgot`, `verifyPasswordResetOtp`, then `resetWithSession` with the reset token. All existing assertions are kept (login before verify fails, profile, session cleared after reset, new password works, logout). The email helper `emailedOtp(to, subject)` finds mail by recipient and subject. Additional affected files are listed in section 7.

**Executed here:** backend typecheck (passes, 0 errors, after all edits) and the 5 standalone helper tests (5 of 5). **Not executed (need the ThinkPad):** `phase6:test`, `phase9:test`, `identity:phase1:test`, `phase2:guardian-documents:test`, `core7:test`, `phase7:test`, and `test:contracts`.
