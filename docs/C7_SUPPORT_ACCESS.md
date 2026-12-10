# Exceptional admin support access: owner-decided demo policy (Phase C7)

Date: 2026-12-05. Rows: M13-020, M15-010, V-33. Config: CFG-17.

**This is not legal, privacy or security approval.** The owner chose these values for the demo. CFG-17 stays open.

## Values the owner chose (2026-12-05)

| Question | Choice |
| --- | --- |
| Does the patient have to agree? | Yes, every time. The patient allows it in the app. |
| What can support see? | Account and processing **status only**, as counts. No medical content. |
| How long does it last? | 1 hour, then it ends by itself. The patient can end it sooner. |
| Who may use it? | Only admins with the new permission `admin.support_access.use`. Only the `support_admin` role holds it. |
| How long are audit records kept? | No automatic deletion is built. The owner's target of about 6 years is **open** until a legal reviewer confirms a number. |

## How it works

1. The patient taps "Allow support access for 1 hour" in the app (`POST /api/v1/patients/me/support-access`, with the exact text `ALLOW_SUPPORT_ACCESS`). There is never more than one open grant.
2. A support admin asks for the status snapshot (`POST /api/v1/admin/patients/:id/support-access/snapshot`). The request must give a reason from a fixed list and a short written reference (for example a ticket number).
3. The server re-checks in the database: the grant is open, not ended, not expired, and the account is active. If not, the answer is 403 and the refusal is written to the admin audit log. A patient who does not exist gets exactly the same answer, so the route cannot be used to look for accounts.
4. The snapshot holds counts only: account state, deletion-request state, processing jobs by state, failures by error code, doctor shares by state, guardian links by state.
5. The look, a row the patient can see ("support looked, reason X, time"), and the admin audit row are written in one database transaction.
6. The patient can end access at once (`POST /api/v1/patients/me/support-access/revoke`) and can see every look (`GET /api/v1/patients/me/support-access`). The patient view names no staff member.

## What support never gets

No record title, file name, hospital name, extracted text, chunk, value, summary, answer, e-mail address or name. The code of the snapshot does not touch those tables, and a test checks both the answer and the source file for them. There is still no admin route that browses, downloads or edits a medical record.

## Protections in the database

- A grant can last at most 1 hour (CHECK constraint). It can only be ended once. The expiry time cannot be changed, even by the owner role.
- The patient-visible trail is append-only: update and delete are refused.
- The application role can add grants and set `revoked_at` only. It cannot stretch a grant.

## What is not done

- **Approval.** No legal, privacy or security review has happened. CFG-17 stays OPEN.
- **Audit retention number.** Nothing deletes audit rows. The final number is still open.
- **Patient is not told by e-mail.** The patient sees the trail in the app. No notification is sent.
- **A separate database identity for admins** is still only recommended (see the Phase 7 limits in the tracker).
- **Real devices and a real browser** were not used. Tests ran against a disposable local database with synthetic data.

## Evidence

- `backend/src/deletion/deletion.test.ts` (`npm run r2:test`): C7-01 to C7-05. No grant means refusal and an audit row. Wrong role is refused and audited. Snapshot holds no content marker. Patient sees every look. Ending access works at once. Expired grant works for nothing. Over-long window is refused by the database. Bad bodies are refused and audited. Nobody can stretch a grant or edit the trail.
- `backend/src/phase9/phase9.test.ts` (`npm run phase9:test`): the pinned permission, route, table and import lists were updated after a separation review.
- `frontend/apps/patient/src/workflows.test.tsx`: the app card.
