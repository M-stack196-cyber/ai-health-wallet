# Deletion and erasure: owner-decided demo policy (Phase C6)

Date: 2026-12-04. Rows: M04-005, M04-012, M11-009, M15-001, M15-002, M15-003, M15-009. Config: CFG-12, CFG-18.

**This is not legal, privacy or security approval.** The owner chose these values for the demo. CFG-12 and CFG-18 stay open. `deletion_policy.approved` is still impossible to set, and the old gate `assert_physical_deletion_allowed()` still blocks.

## Values the owner chose (2026-12-04)

| Item | Value |
| --- | --- |
| Wait before real erasure of a deleted record | 30 days |
| Wait before real erasure of a deleted account | 30 days after the request |
| Legal hold | An admin places it with a reason and a written reference. While it is active, nothing of that patient is erased. |
| Backups | Erased data is **not** removed from backups. Backups are handled in phase C10 (CFG-09). |

## How it is switched on

Erasure is **off** after the migration is applied. The database owner turns it on with one statement, run as the database owner (not the application role):

`UPDATE public.deletion_demo_policy SET mode = 'owner_decided_demo';`

The wait can be changed in the same table (`grace_days`). The application role can only read this table. The production worker (`backend/src/production-worker.ts`) checks for due work every cycle and does nothing while the mode is `off`. Do not run this on the development database unless you want real erasure there.

## What happens

1. The patient deletes a record, or requests account deletion. Access ends at once (this already existed): sessions, doctor shares and guardian links stop. Nothing is erased yet.
2. After the wait, the worker takes each due item in one database transaction: it locks the patient, checks for a legal hold, removes the stored file, then erases the rows. If removing the file fails, nothing is erased and the next run tries again.
3. **A record** is erased with: the file, extracted text, chunks, embeddings, summaries and their jobs and snapshots, serious-finding results, guardian items for it, and every saved answer that used it. The record row is removed. A row in `erasure_log` keeps only ids, time and row counts.
4. **An account** is erased with all its records as above, plus saved answers, history requests, guardian contacts and links, doctor grants and sessions, and queued security-email contents. The profile row stays only as an empty marker: status `deleted`, name `[erased]`, an unusable email and password, no birth date, phone or sex. The deletion request and its audit rows stay (they hold no personal data).

## What is not done

- **No undo.** The earlier plan said a patient could undo during the wait. The database deliberately blocks restoring a deleted record ("Deleted document access cannot be restored"), and account deletion cannot be reversed either. Adding undo means weakening those tested rules, so it was not built. It needs an owner decision.
- **Backups and S3 versions.** Backups are not rewritten. If the bucket keeps old object versions, `remove` deletes the current version only. Both are for phase C10.
- **Audit rows.** Admin audit rows that name a patient id stay (append-only by design). They hold ids, not personal data. The retention period for them is CFG-17.
- **A hold placed late.** If erasure has already started for an item, a hold placed afterwards cannot bring it back.
- **Approval.** No legal, privacy or clinical review has happened. The wording the app shows says so.

## Evidence

- `backend/src/deletion/deletion.test.ts` (run with `npm run r2:test`): C6-01 to C6-07. Off by default, application role cannot erase, account erased with a marker found in no table afterwards, wait respected, legal hold blocks and releases, file failure rolls back, other patients untouched, admin hold routes and their audit rows.
- `backend/src/phase6/phase6.test.ts` (`npm run phase6:test`): C6-08. Real summaries, chunks, embeddings, answers and a doctor share are erased for one record, a unique marker is gone from every table, another record and another patient are untouched, and the application role cannot use the erase bypass.
- `frontend/apps/patient/src/workflows.test.tsx`: the app shows the server's wording, and the careful default when the server says erasure is off.
