# PRD v2 completion phases (C1 to C12)

Date: 2026-12-04. Sources: SRS v4.0 and PRD v2.0 only. Built from the tracker (`PRD_V2_MODULE_DELIVERY_TRACKER.md`), which stays the evidence record.

Rules for this plan:
- One phase at a time. A phase is closed only when its tests pass and the tracker is updated with evidence.
- A phase that needs an owner decision or an outside service stops and asks first.
- Owner-chosen values may be recorded as "owner-decided, NOT legal / clinical / security approval". They never mark a CFG gate as approved.
- Synthetic data only. No secrets in files or chat.

| Phase | Goal | Needs from owner | Main rows |
| --- | --- | --- | --- |
| C1 | Check the real baseline: run every suite on the current working tree, fix failures that belong here, correct stale tracker notes, record R10 as unverified | Nothing | M17-001/002, M17-011, tracker accuracy |
| C2 | Close code-only security gaps: OTP/grant misuse, prompt-injection, admin escalation and deletion negative tests; backend and service log redaction; admin audit coverage | Nothing | M15-012, M14-011, M13-008/019, M17-006 |
| C3 | Cross-service contract catalogue; move the traceability checker off the old 127-control baseline; CFG register skeleton (all 18, status only) | Nothing | M14-004/005/007/008, M17-011, M18-002/009 |
| C4 | Summaries and RAG beyond lab values (synthetic provider only); general symptom education within DEC-06 | Confirm scope of "general report" (which report types) | M07-001/002/004/005, M08-001/003/007 |
| C5 (STEP 1 DONE 2026-12-05: local embeddings; STEP 2, the answer model, NOT started) | Real AI model adapter, embedding benchmark and evaluation set | CFG-01 provider/model/data handling; CFG-02 embedding choice; CFG-10 numbers | M07-011, M08-004/010/021/022, M14-003 |
| C6 (DONE 2026-12-04 with owner-decided demo values; undo, backups and approval still open) | Deletion and retention: real erasure of file, OCR text, chunks, embeddings and summaries; legal-hold endpoints; deletion policy text in the app | CFG-12/18: retention periods, legal-hold rules, backup behaviour, policy text | M04-005/012, M15-001/002/003/009, M11-009 |
| C7 (DONE 2026-12-05 with owner-decided demo values; approval and audit retention number still open) | Exceptional admin support access with full audit | CFG-17: roles, scope, approval steps, audit retention | M13-020, M15-010, V-33 |
| C8 (DONE 2026-12-05 against a fake SMTP server; the real Gmail send is not yet tested and provider approval is open) | Real email provider qualification | CFG-04: provider, test domain, sender identity | M01-004, M09-010/019, M10-003/009 |
| C9 (COMPLETE — LOCAL SYNTHETIC SCOPE ONLY, 2026-12-05, as a unified digest with developer defaults; serious-finding rules and guardian detail stay BLOCKED on CFG-06/07/11) | Serious-finding rules and guardian consent | CFG-06/07: clinician, rules, units, wording; CFG-11: consent wording | M10-002/011/012/013, M18-003/004 |
| C10 | AWS deployment, HTTPS, private S3, RDS, backups, monitoring, secrets, restore drill | CFG-08/09: AWS account/role, topology, region, backup targets, budget | M16, M15-005/006, M03-002/007 |
| C11 | Device, accessibility, usability, load and real-document OCR/RAG quality tests | Devices, thresholds (CFG-10), testers or an approved protocol | M11, M17-003/007/008/009 |
| C12 | Final traceability, residual risks, handover, sign-off table | Owner, security, privacy, clinical and operations reviewers | M17-010, M18 |

## Phase status log

- C1: COMPLETE 2026-12-04. Evidence is in the tracker ("C1 baseline requalification"). No code was changed. Three timing-sensitive failures passed on re-run; their cause is unproven.
- C2: COMPLETE 2026-12-04. Six new security tests (C2-01 to C2-06), no application code changed. Evidence is in the tracker ("C2 security test additions"). One admin audit observation is open for owner decision.
- C3: COMPLETE 2026-12-04. Contract catalogue, CFG register (18 items, none approved), checker extended, seven stale rows re-graded in text. No row status changed. Evidence is in the tracker ("C3 documents and checks").
- C4: COMPLETE 2026-12-04 for the synthetic scope. Summaries and RAG now cover prescription, discharge and radiology text with exact quotes. General symptom education (M08-007) was not built: it needs an approved source (CFG-01/06). No row status changed. Evidence is in the tracker ("C4 summaries and RAG beyond lab values").
- C9: COMPLETE — LOCAL SYNTHETIC SCOPE ONLY 2026-12-05. Not production-ready. Unified digest (migration 0026, `backend/src/digests/`, patient "Updates" screen). Evidence is in the tracker ("C9 unified digest" and "C9 final blocker investigation").
  - Backend C9 suite: 14/14 (`npm run c9:test`, C9-01 to C9-14).
  - Frontend contract suite (`npm run test:contracts`): 9/9 passing in three consecutive runs (0 fail, 0 cancelled, 0 skipped).
  - `P9-ADMIN-API-01` failed 3 of 3 runs before the fix. Confirmed cause: a test race. The test typed into the previous setting's form before the settings panel switched to `auth.reset_seconds`, so 600 was checked against the old 1 to 200 range and no "Confirm change" button appeared. Fix: the test now waits for the panel heading to show `auth.reset_seconds` (a state-based wait, no longer timeout). Only `frontend/tests/backend.contract.ts` changed. No application code was modified. Authorization, audit and admin approval were not weakened. Limit of the evidence: the failing validation message itself was not captured; the diagnosis rests on request timing and on the fix removing the failure.
  - OPEN investigation item: r2 `C7-04` returned a 500 once on a first regression run and passed on rerun. The cause is not found. It is not explained and not blamed on load.
  - CFG-06, CFG-07 and CFG-11 stay unapproved (CFG register unchanged). M10-011, M18-003 and M18-004 stay BLOCKED. No tracker status was changed in C9.
- C5 step 1: COMPLETE for local embeddings only, 2026-12-05. Step 2 (summary and Q&A model, CFG-01) is NOT started, so C5 as a whole is not complete. Ollama `nomic-embed-text` (768 numbers) is registered by migration 0027 as a candidate and is used only when `RAG_EMBEDDING_MODEL` names it; the synthetic 32-number embedding stays the default. Tests: Python 27/27, backend `npm run c5:test` 7/7 (7 with real Ollama, 0 skipped). CFG-02 is OWNER_DECIDED (not approved). CFG-10 stays OPEN. Open items: a C7 bug (500 on support access, cause found, not fixed) and the phase4 P4-05 first-run failure (cause not investigated). Evidence is in the tracker ("C5 step 1") and `docs/C5_EMBEDDINGS.md`.
