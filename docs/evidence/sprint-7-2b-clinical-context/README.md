# Sprint 7.2B evidence: doctor Clinical Context panel

**Source: synthetic fixtures.** Every image was taken from the real doctor web app, but the API answers were Playwright route mocks that
follow the real `GET /api/v1/doctor/clinical-context` contract (see `backend/src/sharing/routes.ts`). They are **not** live backend
responses. No real patient data was used. Names, emails and reports are invented (`@example.invalid`).

These images show how the screen looks. They are not proof that the real backend enforces consent. That proof is in the backend
tests `backend/src/core7/core7.test.ts` (C7-05/06), which need a disposable database and were not run in this sprint.

| File | What it shows |
|---|---|
| 01-desktop-both-categories.png | Desktop, light: allergies and family history both shared (restricted access, synthetic fixture). |
| 02-desktop-both-categories-dark.png | Desktop, dark theme: same state as 01 (synthetic fixture). |
| 03-mobile-both-categories.png | Mobile 390x844: both categories shared; the two sections stack (synthetic fixture). |
| 04-desktop-restricted-consent-not-shared.png | Desktop: patient shared neither category; the panel says 'Not shared by the patient', not 'none' (synthetic fixture). |
| 05-desktop-full-access-no-clinical-consent.png | Desktop: full document access WITHOUT clinical consent; allergies and family history stay hidden (synthetic fixture). |
| 06-desktop-shared-but-empty.png | Desktop: both categories shared but nothing recorded; the panel says 'None recorded', which differs from 'Not shared' (synthetic fixture). |
| 07-mobile-restricted-consent-not-shared.png | Mobile: neither category shared (synthetic fixture). |
| 08-mobile-shared-but-empty.png | Mobile: shared but nothing recorded (synthetic fixture). |
| 09-desktop-partial-allergies-only.png | Desktop: allergies shared, family history not shared (synthetic fixture). |

Script: `frontend/tests/screenshots/sprint7-2b-clinical-context.ts`. Deliverable 1 and Chapter 5 evidence are untouched.
