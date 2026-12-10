# Unified health update (digest): developer defaults (Phase C9)

Date: 2026-12-05. Rows: M10-002, M10-011, M10-012, M10-013, M18-003, M18-004. Config: CFG-06, CFG-07, CFG-11.

**This is not clinical, privacy or legal approval.** No clinician was available, so no clinical rule was invented. Serious-finding alerts stay off. CFG-06, CFG-07 and CFG-11 stay OPEN, and M10-011, M18-003 and M18-004 stay BLOCKED.

## What was built

- **One update per patient and period.** Every new, readable report in the period goes into one combined update. Duplicates (same file hash) and unreadable reports are listed as unavailable, never invented.
- **Separate delivery records per recipient.** The patient gets an in-app notification (full detail) and, if they choose, a short e-mail notice. A consented, active guardian gets a short e-mail notice only.
- **Interval.** Default 24 hours. The patient sets a whole number of seconds, minutes, hours or days. Limits (default 1 hour to 30 days) live in the table `digest_policy`. They are developer defaults and are marked not approved. Seconds are allowed only if the database owner switches on the testing flag.
- **Durable scheduling.** The worker (`production-worker.ts` and the local demo worker) runs `runDue` and `drain`. Runs follow a fixed grid, missed runs are skipped, one patient is never processed twice at once, and a restart picks up expired leases without a second send.
- **Lab comparison.** Only the reference range printed on the same report is used. Result is below, within, above, or unable to verify. Unable reasons: missing unit, missing range, ambiguous value, range not recognised, invalid range, scanned (OCR) page, conflicting values, not a number. Values on the boundary count as within. No age, sex or population range is ever used.
- **Evidence.** Each item shows document id, category, filename, page, the exact quote, byte offsets, source file hash, read time and catalogue version.
- **Guardian.** Consent is tied to one guardian relationship. Sharing needs an active guardian. The notice has no report content. Authorisation is checked again at send time, so a revoked guardian or withdrawn consent stops a queued notice. Detail for guardians stays disabled until CFG-11 is approved.
- **Erasure and deletion.** A deleted or restricted document drops out of every read at once. Erasing an account deletes all digest rows (migration 0026 extends `erase_patient_rows`).
- **Frontend.** New "Updates" screen in the patient app: settings card, notification centre, evidence with an "Open report" link.

## Endpoints (all patient-only, `no-store`)

`GET` and `PUT /api/v1/patients/me/digest-settings`, `GET /api/v1/patients/me/digests`, `GET /api/v1/patients/me/digests/:id`, `POST /api/v1/patients/me/digests/:id/read`.

## Migration

`backend/migrations/0026_unified_digest.sql` (additive): `digest_policy`, `digest_settings`, `health_digests`, `health_digest_documents`, `health_digest_items`, `health_digest_deliveries`, `health_digest_events`, write-once triggers, grants, and the extended erase function.

## Not done

- **Serious-finding classification.** `serious_findings` is always empty. Needs CFG-06 (clinician, rules, units, ranges) and CFG-07 (indeterminate wording).
- **Guardian detail.** Needs CFG-11 (privacy and legal review of consent and e-mail content).
- **Interval limits and notice wording** are developer defaults, not approved.
- **OCR labs** are always "unable to verify".
- **Real e-mail and real device** were not used. Tests use a recording provider and synthetic data. The SMTP provider itself was tested in C8 against a fake server only.
- **No AI provider** is called. The text comes only from quotes and printed ranges.
- Not production-ready.

## Evidence

- `backend/src/digests/digests.test.ts` (`npm run c9:test`): C9-01 to C9-14.
- `frontend/apps/patient/src/workflows.test.tsx`: "health updates (C9)" (4 tests plus the existing ones).
