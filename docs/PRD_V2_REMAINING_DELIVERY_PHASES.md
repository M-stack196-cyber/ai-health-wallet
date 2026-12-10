# PRD v2 remaining delivery phases

Date: 2026-11-05

This plan follows `AI_Health_Wallet_Revised_SRS_v4_0.docx` and `AI_Health_Wallet_Module_Wise_PRD_v2_0.docx`. It does not change requirements or approve any CFG item. Each phase stops for evidence review before the next phase starts.

## Phase R1 - Local defect closure

- Requalify the real admin contract test `P9-ADMIN-API-01` against the disposable backend and database.
- Re-run the requirements checker, backend typecheck/build, frontend typecheck, client tests and focused browser/contract tests.
- Do not claim release readiness from local tests.

R1 local verification (2026-12-03): COMPLETE. The requirements checker, backend typecheck/build, frontend typecheck, frontend client tests (18/18), real-backend contract suite (9/9, including `P9-ADMIN-API-01`) and browser suite (26/26) passed. The first concurrent run had a synthetic Python readiness failure (0/9 contracts) and one browser timeout (25/26); isolated reruns passed. This is local evidence only, not release acceptance.

## Phase R2 - Account deletion and retention contract

- Obtain approved CFG-12/CFG-18 decisions for deletion, retention, legal hold, backups and irreversible-deletion timing.
- Implement the patient deletion-request workflow, immediate session/access revocation, auditable state and downstream document/artifact handling.
- Add negative tests for old sessions, files, grants, RAG, summaries, guardian delivery and admin views.

Required owner input: retention period, legal-hold behavior, backup deletion behavior, deletion states, approval owner and evidence reference.

R2 status (2026-12-03): BLOCKED. The owner confirmed CFG-12/CFG-18 are not approved and supplied no approver, date or approval reference. Do not implement irreversible deletion, scheduled purging, or patient-facing completion claims. Unblock only with documented legal/privacy approval covering retention periods and triggers, legal-hold placement/release, backup deletion and recovery behavior, deletion states/transitions/cancellation, and irreversible-deletion verification. The 30-day value remains a placeholder.

## Phase R3 - Cross-service integration closure

- Complete M14 API/service ownership contracts.
- Reconcile Node/Express orchestration with Python OCR/AI boundaries.
- Requalify the real admin contract test (covered in R1) and complete the remaining service failure/retry classifications.
- Produce one reproducible integrated local stack using synthetic data.

R3 status (2026-12-03): PARTIAL. Local synthetic qualification passed: local-stack safety tests 15/15; OCR suite 23/23; summary suite 130/130; RAG suite 10/10 after correcting the P5-06 expectation to match current-source on-demand indexing; email failure/retry suite 9/9; full synthetic R9 chain 1/1. R3 remains open: M14 contracts and remaining service failure/retry gaps are not fully closed, M14-002 RDS qualification and M14-003 CFG-02 are not done, and the persistent local demo stack/worker was not started. No M14 status was upgraded.

## Phase R4 - Security and privacy hardening

- Complete M15 cross-actor, grant, OTP, RAG, admin, deletion and log-redaction coverage.
- Define and test HTTPS, secrets, audit retention and abuse controls.
- Keep exceptional admin medical-content access disabled unless separately approved.

Required owner input: CFG-16 security/session values, CFG-17 admin policy, audit retention, security reviewer and privacy reviewer.

R4 status (2026-12-03): PARTIAL. The real-application synthetic security suite passed 12/12 (`cd backend && npm run r4:test`, R4-01–12) using disposable PostgreSQL, which was stopped after the run. No development database was accessed. The suite does not close the phase: CFG-16/17 approvals and reviewers are still pending, and HTTPS/deployment checks, approved audit retention, deletion/retention gates, exceptional admin-access auditing, and remaining M15-012 coverage are open. Do not enable gated behavior or claim release readiness.

## Phase R5 - Real email provider qualification

- Select and approve the security-email, doctor-OTP and guardian-notification provider.
- Configure a synthetic-recipient test environment without committing secrets.
- Test delivery, bounce/failure, retry, idempotency, expiry and provider outage behavior.

Required owner input: provider, region/data handling, test-domain authorization, sender identity and security/privacy approval.

R5 status (2026-12-03): BLOCKED for real-provider qualification. `cd backend && npm run r5:test` passed 9/9 with the synthetic adapter and disposable PostgreSQL; the database was stopped, and no real provider, mailbox or development database was used. Applicable requirements: M01-004, M09-010, M10-003 and M10-009. Unblock with an approved provider and region/data-handling decision, authorization for a synthetic test domain and sender identity, and security/privacy approval including CFG-04. Do not send real messages or claim provider acceptance before then.

## Phase R6 - Clinical and AI configuration

- Approve CFG-01 hosted/local model boundary and data handling.
- Approve CFG-02 embedding model, dimensions, vector strategy and benchmark thresholds.
- Approve CFG-06/CFG-07 serious rules, units, population context and indeterminate wording.
- Run the approved AI/OCR/RAG evaluation set.

Required owner input: qualified clinical reviewer, rules/gold data, model/provider decision and CFG-10 quality thresholds.

R6 status (2026-12-03): PARTIAL. The synthetic suites passed after fixes: `PHASE3_PYTHON=/tmp/hw-phase3-python/bin/python npm run r6:test` passed 21/21 (Phase 6) and 24/24 (Phase 7); backend typecheck passed, and the R4 suite passed 12/12 after the RAG change. Initial attempts included a missing-interpreter setup failure and test failures (R6-02, R6-04); the final test record in the module tracker preserves the attempts and fixes. No approved clinical/model evaluation was possible. M07-011 (CFG-10), M08-010 (CFG-02), M08-022 (CFG-01), M10-011 (CFG-06) and M10-012's CFG-07 wording/interpretation remain open. Unblock with the qualified clinical approver, approved model/provider and data-handling decision, rules and gold evaluation data, approved units/population context and indeterminate wording, and recorded CFG-10 thresholds. Do not activate real clinical rules or claim clinical acceptance.

## Phase R7 - AWS deployment and operations

- Approve CFG-08 topology, region, IAM, network and managed secrets.
- Deploy API, workers, RDS, private S3, Python services and clients in a disposable AWS environment.
- Verify HTTPS, private objects, monitoring, alerts, backups, restore, rollback and ownership.

Required owner input: AWS account/role, region, budget approval, topology approval, deployment window and operations owner. Secrets must be entered directly into the owner-controlled environment, never sent through chat.

R7 status (2026-12-03): PARTIAL. Local readiness and recovery tests passed 12/12 (`cd backend && npm run r7:test`), and doctor/admin TypeScript checks and production builds passed. The first R7 run passed 9/12; stale migration counts and the web image's missing Expo tsconfig dependency were fixed and the suite passed on rerun. Checks used synthetic data, disposable PostgreSQL and local Docker only; no AWS, deployed services or development database were accessed. AWS deployment remains blocked by M16-001/M16-004/M16-008 and partial on M16-009/M16-010. Unblock with the approved CFG-08 topology and CFG-09 operational decisions, owner-provided AWS account/role, region and budget approval, deployment window and operations owner. No cloud changes were made.

## Phase R8 - Client/device and quality acceptance

- Test installed Android/iOS workflows, secure storage, file picker, original sharing and screenshot privacy.
- Run doctor/admin browser acceptance against the deployed stack.
- Complete accessibility, usability, load and availability tests against approved CFG-10 thresholds.

Required owner input: target devices, accessibility threshold, performance targets, test participants or approved synthetic usability protocol.

R8 status (2026-12-03): PARTIAL. `cd frontend && PHASE3_PYTHON=/tmp/hw-phase3-python/bin/python npm run r8:test` passed typecheck, client 18/18, mobile 27/27, quality 5/5 and browser 26/26. The first contract run passed 8/9 because P9-ADMIN-API-01 timed out at a confirmation click; an isolated contract rerun passed 9/9, with no proven cause for the initial timeout. No installed-device, screen-reader, deployed-stack, usability-participant or threshold-based load/availability acceptance was done. M11-002/004/005/008 native device acceptance and M17-007 remain open; M11-009 is BLOCKED on CFG-12/18 and policy; M17-008 is BLOCKED on CFG-10 thresholds; M17-009 is local synthetic only. Unblock with target devices and screen readers, approved accessibility/performance thresholds, participants or approved synthetic usability protocol, and deployed doctor/admin environment. Do not equate browser emulation or local measurements with device or release acceptance.

## Phase R9 - Full E2E and handover

- Run patient registration -> upload -> OCR -> summary/RAG -> doctor QR/link/OTP -> doctor review -> guardian delivery.
- Reconcile all 232 PRD rows and all SRS registers.
- Produce deployment, rollback, restore, security, privacy, clinical and user documentation.
- Obtain final owner/security/privacy/clinical/operations acceptance.

R9 status (2026-12-03): PARTIAL. The integrated synthetic flow passed 1/1 with all 10 V-23 steps, and the traceability suite passed 5/5, including checks for all 232 PRD rows. The disposable database was stopped; no development database, AWS, real provider/model or patient data was used. Release handover is still open: no deployed stack, real-provider/device acceptance, or final owner/security/privacy/clinical/operations sign-off exists. Open gate examples include M15-009/010, M16-001/004/008, M11-009 and M17-008, plus the provider and clinical approvals recorded in the tracker. Do not claim release acceptance.

## Release rule

A phase is complete only when its focused tests pass and its external approvals/evidence are recorded. No phase may mark a requirement complete merely because code or an isolated test exists. Any unavailable AWS, email, clinical, privacy or security input remains explicitly BLOCKED.
