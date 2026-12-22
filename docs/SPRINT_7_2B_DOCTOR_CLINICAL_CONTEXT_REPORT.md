# Sprint 7.2B: Doctor Clinical Context report

Date: 2026-12-22. Branch `patient-web-adapter`. Nothing is committed or pushed.

## 1. Baseline

- HEAD `04cccc5` (Sprint 7.2A). Before this sprint the backend endpoint existed but no frontend code called it.
- The Sprint 7.2A browser resolver (`frontend/tests/browser.ts`) and the R8-BUILD-02 storage exception were not touched.

## 2. Original proposal requirement

Patient allergies and family diseases are kept in the profile and shown to the doctor for quick clinical context. The doctor portal also shows the patient's current access status. This is requirement 21 in `docs/FINAL_PROJECT_GAP_ANALYSIS.md`.

## 3. Existing backend contract (not changed)

`GET /api/v1/doctor/clinical-context` (`backend/src/sharing/routes.ts:82-86`, SQL function `doctor_clinical_context` in migration 0029).

- Doctor session bearer token only. No query string, no body.
- Every "not allowed" case returns `403 SHARE_ACCESS_DENIED` (invalid or expired session, revoked or expired grant, zero accessible documents).
- 200 body: `provenance: "patient_reported_not_verified"`, `consent {mode, record_count, include_allergies, include_family_history, expires_at, seconds_remaining, state}`, and `allergies` and `family_history`. Each is `{shared:false}` or `{shared:true, items:[...]}`.
- The two consent flags are independent of `mode`. Full document access does not imply clinical consent.
- The patient app already offers the unticked-by-default checkboxes "Include my allergies" and "Include my family history" (`apps/patient/src/Sharing.tsx:376,382`; tested in `summariesSharing.test.tsx`).

## 4. Architecture

Backend decides. The client only asks and shows. The panel keeps data in React state only. The `Workspace` remounts for each new grant (key), the shared `ApiClient` epoch rejects answers that arrive after a clear, and a per-load counter drops stale answers.

## 5. Shared client changes

- `packages/api/src/contracts.ts`: types `DoctorAllergy`, `DoctorFamilyHistoryEntry`, `SharedCategory<T>`, `ClinicalContext`.
- `packages/api/src/index.ts`: `doctorApi(client).clinicalContext()`. It uses the existing doctor session token and error handling (401 or 403 ends the session). A patient token is never used.

## 6. Doctor UI changes

`apps/doctor/src/App.tsx`, `style.css`. A "Clinical context" panel at the top of the Records view, with two separate sections: "Patient allergies" and "Family medical history".

- Labelled "Patient-reported · not clinician-verified".
- Access line: full or restricted access, document count, and which clinical categories the patient shared.
- Four distinct category states: available (items), "None recorded" (shared but empty), "Not shared by the patient" (with "this is not a statement that there are none"), and "temporarily unavailable" (with a Try again button and a note that it does not mean nothing is recorded). A fifth text, "Access has ended", shows when the session ends.
- Severity is shown only as reported ("Severity: moderate (as reported)" or "Severity not stated"). No diagnosis or severity is invented.
- Uses existing colours, spacing and components. Works in light and dark. The two columns stack on phones.

## 7. Consent and privacy controls

- Not shown unless the backend returns the category as shared. Full access without consent shows both as "Not shared".
- Cleared on logout, session end, revoke, expiry, and on a new patient or grant (workspace remounts).
- A late answer from an old grant or a failed refresh cannot bring old data back.
- Nothing goes to localStorage, sessionStorage, the URL or logs (tested).
- A failed refresh replaces old data with "unavailable". It never shows an empty list.

## 8. Files

Modified: `frontend/apps/doctor/src/App.tsx`, `frontend/apps/doctor/src/style.css`, `frontend/packages/api/src/contracts.ts`, `frontend/packages/api/src/index.ts`, `frontend/tests/client.test.ts`, `frontend/tests/doctor.browser.ts`, `docs/FINAL_PROJECT_GAP_ANALYSIS.md`, `docs/PRD_V2_MODULE_DELIVERY_TRACKER.md`.
New: `frontend/tests/screenshots/sprint7-2b-clinical-context.ts`, `docs/evidence/sprint-7-2b-clinical-context/` (9 PNGs and a README), this report.

## 9. Commands and 10. Results (run sequentially, from `frontend/`)

| Command | Result |
|---|---|
| `npm run typecheck` | 0 errors |
| `npm test` (shared client) | 23 tests, 23 pass, 0 fail, 0 cancelled, 0 skipped (5 new) |
| `node --import tsx --test tests/doctor.browser.ts` | 18 tests, 18 pass, 0 fail, 0 cancelled, 0 skipped (CC-01..CC-12 are new; P8-WEB-01..06 and R8-WEB-01 still pass) |
| `npm run test:mobile` (patient jest) | 10 suites, 128 tests, 128 pass |
| `node --import tsx --test tests/r8.quality.ts` | 5 tests, 5 pass |
| `node --import tsx --test tests/browser.test.ts` | 9 tests, 9 pass |
| `node --import tsx --test tests/admin.browser.ts` | 19 tests, 19 pass |

Notes:
- The doctor suite was run three times in this sprint. The first run had 3 failures, all in my new tests (two bad text locators and a bad second-login step). They were fixed. P8-WEB-03 passed every time in this sprint, with no retries added. Its earlier single timeout is still unexplained.
- A screenshot review caught a fixture error (`severity: null`; the real contract sends `"unknown"`). The UI now also treats a missing severity as "not stated". This is why the app was changed after the first doctor run, and the suite was re-run afterwards (18/18).
- **NOT RUN, pending:** backend C7-05/06 (`backend/src/core7/core7.test.ts`) and `npm run test:contracts`. They need a disposable PostgreSQL 16 with pgvector. Docker is not running and `/tmp/hw-phase5-pg` does not exist. No database was touched. The browser tests use route mocks, so they are not real backend authorization evidence.
- The `frontend/` typecheck does not cover `frontend/tests/`.

## 11. Visual evidence

`docs/evidence/sprint-7-2b-clinical-context/` (index in its README). All images are **synthetic fixtures** (mocked API answers following the real contract), not live service responses. Shows: desktop both categories (light and dark), mobile, allergies only, neither shared, full access without clinical consent, shared but empty (desktop and mobile). Deliverable 1 and Chapter 5 evidence were not changed.

## 12. Remaining limitations

- Real backend authorization was not re-run (see section 10). A live patient-to-doctor check on a disposable stack is still needed.
- The patient web adapter approval (CFG-13) and native device checks remain open.
- Clinical content is patient-entered data. The feature gives no clinical judgement and no CFG-gated approval is claimed.
- No keyboard-only check beyond the Try again button and the automated accessibility scan.

## 13. Git diff summary

6 tracked files changed (491 insertions, 2 deletions before docs), plus one new script, the evidence folder and this report. No backend, migration, `.env` or cloud change.

## 14. Acceptance recommendation

Accept the frontend work as **implemented, verification pending**. Do not mark requirement 21 as fully verified until C7-05/06 run on a disposable database and one live check passes.
