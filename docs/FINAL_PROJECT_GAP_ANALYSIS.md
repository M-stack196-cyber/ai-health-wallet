# AI Health Wallet: Final Project Gap Analysis

Audit date: 2026-12-22. Audit-only. No application code, migration, database, AWS resource or git state was changed. The only file created is this report.

Written for: the project owner and developers who will finish the working system.

## How to read this report

- **Evidence rule.** A feature is not called complete because of a screenshot or a mocked test. The 147-screenshot and Chapter 5 sets are synthetic-fixture evidence of the interface only (`docs/evidence/deliverable-1-ui/PROPOSAL_COVERAGE.md`).
- **Sources read.** The tracker (`docs/PRD_V2_MODULE_DELIVERY_TRACKER.md`), `docs/CFG_REGISTER.md`, `docs/R10_AWS_LIVE_VERIFICATION_AND_HANDOVER.md`, `docs/R7_STAGING_DEPLOYMENT_READINESS.md`, `docs/PHASE_8_AWS_DEPLOYMENT_PLAN.md`, the sprint frontend reports, the scope-amendment and reconciliation proposals, and source files named in each row. I did not re-read the two `.docx` files (SRS v4.0, PRD v2.0). Requirement wording below comes from the tracker rows and your 29-point list.
- **What I ran.** Only read-only commands (`git`, `ls`, `grep`, `sed`). I ran no tests in this audit. Test results quoted below come from the tracker, saved logs under `docs/evidence/`, or my earlier runs in this project session; each says which.
- **Classifications** (your five labels):
  - **Implemented and verified**: code exists and recorded automated tests exercised the real code path on a disposable local database. This does *not* mean device, live-cloud or clinical acceptance; those gaps are listed in the notes.
  - **Implemented, verification pending**: code exists, but a verification the requirement needs has not been done (device, live service, current migrations).
  - **Partially implemented**: part of the requirement has no working code or no approved real component.
  - **Not implemented**: no code.
  - **Blocked**: cannot be finished without a policy, clinical, legal or infrastructure decision.
- **No percentages.** The tracker contains its own control-based estimates. I do not repeat or extend them.

---

## 1. Executive summary

1. The backend is large and well tested on disposable databases. Identity, documents, OCR processing, timeline, sharing, guardian lifecycle and admin are built, with 36 migrations and many named test suites.
2. Three things stand between today's repository and a "fully functional" system:
   - **Native execution is not verified.** An Android debug APK was reportedly built earlier (owner statement; the repository holds no record or file of it). A successful launch and complete device workflows have not been verified. Native camera, file picker, secure storage and share sheet are coded but only tested with mocks and bundle exports.
   - **No real AI provider is approved.** Summaries and RAG answers run on a synthetic/offline provider by default. A Gemini adapter and an Ollama option exist but are off (CFG-01, CFG-02, CFG-10).
   - **Guardian medical email and serious-report alerts cannot be switched on.** The code refuses any mode except `synthetic-offline` (`backend/src/guardian-notifications/config.ts:7-8`), and CFG-06, CFG-07 and CFG-11 are open.
3. One feature is built on the server but missing from the screen: **the doctor cannot see consented allergies and family history.** The endpoint `GET /doctor/clinical-context` exists and is tested (`backend/src/sharing/routes.ts:83`, `backend/src/core7/core7.test.ts`). Neither the shared API client nor the doctor app calls it (zero matches in `frontend/packages/api/src` and `frontend/apps/doctor/src`).
4. **Sprint 7.1 (six-digit OTP) is coded. The tracker reports migrations 0035 and 0036 as not applied to the development database, and the live database was never recorded as upgraded. This audit did not connect to either, so both statuses are historically reported and currently unverified.** Two of the suites that cover it did not finish (section 6). There are no rollback scripts for 0035 or 0036.
5. **The live AWS state and the repository disagree.** R10 says a production stack passed 7 live gates on 2026-11-25. The CFG register says no AWS resource is verified. The live revision was never recorded, and new migrations 0024 to 0036 have not been applied to it, per the deploy plan.
6. **Patient web scope (corrected 2026-12-22).** The original proposal, Section 5, says the system "includes a patient friendly mobile and web application", and Section 8 names React Native for mobile and React.js or Next.js for web. A patient web interface is therefore within the proposal's stated scope, and `web` stays in `app.json`. CFG-13 is open only for approval of the *specific web adapter implementation* on this branch (`docs/CFG_REGISTER.md`), not for whether a patient web app may exist. The SRS/PRD wording that calls patient web a non-goal conflicts with the proposal; that conflict is the thing to reconcile (`docs/SCOPE_AMENDMENT_PROPOSAL_PATIENT_WEB.md`).

---

## 2. Actual repository state

Checked by command on 2026-12-22.

| Item | Finding |
|---|---|
| Remote | `https://github.com/M-stack196-cyber/ai-health-wallet.git` |
| Branch | `patient-web-adapter` |
| HEAD | `6a7be14` "fix(frontend): improve mobile layouts and preserve proposal-aligned UI evidence". The baseline you gave was `40c8087`; it is the parent of HEAD. HEAD adds 16 files: the screenshot scripts, the evidence index files, and the two small fixes (`frontend/apps/doctor/src/style.css`, `frontend/apps/patient/src/Profile.tsx`). |
| Working tree | Untracked only: PNGs and zips under `docs/evidence/` (the Chapter 5 figures, the Chapter 5 zip and the Deliverable 1 zip). No modified tracked files before this report was added. |
| Migrations | 36 files, `0001` to `0036`, in `backend/migrations/`. Rollback scripts exist for earlier migrations only. The last rollback file is `0034_down.sql`; none for 0035 or 0036. |
| Apps | `frontend/apps/{patient,doctor,admin}`, shared client `frontend/packages/api`, Python services `ai-service/{ocr_service,rag_service,summary_service}`. |
| Patient app | Expo SDK 58 / React Native 0.88 (`frontend/apps/patient/package.json`). `app.json` lists `android`, `ios` and `web`. No `android/` or `ios/` native folders exist (managed workflow, generated on build). |
| Tracker date | The tracker header says 29 October 2026, with later notes through 2026-12-19. Parts of it are out of date (section 8, item 12). |

---

## 3. Requirement-by-requirement coverage matrix

**Corrected counts (Sprint 7.2A, 2026-12-22).** Each of the 29 requirements is in exactly one class. The earlier chat summary of this report gave 8/8/9; it was wrong. The matrix below is the source.

| Classification | Count | Requirement numbers |
|---|---|---|
| Implemented and verified (local, synthetic) | 8 | 3, 9, 12, 17, 19, 20, 22, 29 |
| Implemented, verification pending | 9 | 1, 2, 4, 5, 6, 7, 8, 16, 18 |
| Partially implemented | 9 | 10, 11, 13, 14, 15, 21, 25, 26, 27 |
| Not implemented | 0 | none |
| Blocked by policy, clinical approval or infrastructure | 3 | 23, 24, 28 |
| **Total** | **29** | |

Row 29 moved from Partially to Verified (local) because the LangGraph workflow may satisfy the proposal's multi-step requirement.

**Evidence types are kept apart.** *Historical test evidence* is a result recorded in the tracker or a saved log. *Synthetic fixtures* are mocked browser data (all screenshots). *Actual runtime verification* means the real code ran against a real service. *Production acceptance* means approved use with real data. "Verified" in this table means historical test evidence on a disposable local database, and nothing more.

Test names are as recorded in the tracker or in test files. "Local" means a disposable local PostgreSQL with synthetic data.

| # | Requirement | Classification | Implementation | API / DB | Frontend | Test evidence | Missing, pending or concern |
|---|---|---|---|---|---|---|---|
| 1 | React Native patient app | Implemented, verification pending | `frontend/apps/patient/{App.tsx,app.json,src/*}` | Shared client `frontend/packages/api` | Patient screens in `src/` | Android and iOS Hermes bundle exports (R8-BUILD-01, ~2.0 MB each); jest suites (105 tests in 9 suites, run in this project session on 2026-12-21, after the `Profile.tsx` fix) | **Native execution is not verified.** An Android debug APK was reportedly built (owner statement; no record in the repository), but a successful launch and complete device workflows are unverified. `docs/SPRINT_1_1_FRONTEND_REPORT.md:98`, `SPRINT_3_FRONTEND_REPORT.md:25` say so. The screenshots were taken from the web adapter, which is not native. |
| 2 | Patient registration, authentication, profile | Implemented, verification pending | `backend/src/auth/`, `backend/src/patients/`; `Auth.tsx`, `Profile.tsx`, `OtpInput.tsx` | Migrations 0005, 0006, **0035, 0036** | Patient and doctor `OtpInput.tsx` | Tracker (2026-12-19): backend typecheck, frontend typecheck, identity suite 45 pass / 0 fail / 1 skipped, patient auth tests 46/46, shared client 18/18. Re-run 2026-12-22 (Sprint 7.2A): frontend typecheck exit 0, patient auth workflow tests 46/46, full patient jest 128/128 (includes 23 new challenge-storage security tests), shared client 18/18. Backend and identity suites were not re-run. M01 14/14 backend rows implemented | 0035/0036 not applied to the development DB or live DB. See section 6. Patient native secure-storage persistence untested on a device (M11-002 PARTIAL). |
| 3 | Allergies and family disease management | Implemented and verified (local; patient side) | `backend/src/clinical/{repository,routes,validation}.ts`; `Profile.tsx` | Migration 0028 | Patient Profile: allergies and family history tabs | `backend/src/core7/core7.test.ts` C7-05/06 (11/11, log `docs/evidence/PHASE7_core7_real_nomic_embeddings_run4_20261212.txt`). I did not re-run it | Patient-reported, not clinician verified (the UI says so). Native device untested. |
| 4 | Secure storage with AWS S3 | Implemented, verification pending | `@aws-sdk/client-s3` in `backend/package.json`; `backend/src/documents/original-reader.ts`, `processing/operational-resources.ts` | S3 adapter; document tables | Upload and original-view flows | `backend/src/documents/storage.test.ts`; R10 LIVE-03 reports a 201 upload and SHA-256 byte match (2026-11-25, owner record) | Tracker keeps M03-002, M03-007 and M16-003 at NEEDS_REVERIFICATION: no approved current S3 check. Live bucket privacy not re-verified. |
| 5 | Scanned PDF and image uploads | Implemented, verification pending | `backend/src/documents/`; `Upload.tsx`, `platform.ts` | Document routes, migrations 0001–0003 | Upload screen | All four types (PDF, JPG, JPEG, PNG) qualified in backend tests (tracker M03-004); `nativeUpload.test.tsx` | Native picker-to-multipart transport not tested on a device (M11-004 PARTIAL). |
| 6 | Native camera and image selection | Implemented, verification pending | `frontend/apps/patient/src/platform.ts:246-260` (`requestCameraPermissionsAsync`, `launchCameraAsync`, `launchImageLibraryAsync`); `app.json` camera permission text | n/a | "Take a photo" button on Upload | `nativeUpload.test.tsx`; its own header says "The camera is mocked, so this proves our logic, NOT real hardware" | Not verified on real hardware. Permission denial and EXIF/size handling untested on devices. |
| 7 | OCR extraction and record validation | Implemented, verification pending | `ai-service/ocr_service/engine.py` (Poppler + Tesseract, resource limits); `backend/src/processing/` | Migrations 0002, 0003, 0008, 0030 | Processing status and date-confirmation cards | Phase 2.2 reports; R10 LIVE-04 (worker reached `completed` with extracted text); Python OCR contract qualified (M05 9/10 implemented) | **No recorded OCR accuracy measurement** against the owner's CFG-10 demo target (95% character accuracy on 20+ clean documents). I did not find a measured result. Real scanned-report reliability is unproven. M05-009 (prompt-like text in documents treated as data) is PARTIAL. |
| 8 | Document categorization | Implemented, verification pending | `backend/src/categorization/{routes,repository}.ts` (rules-v1 suggestion, patient confirms) | Migration 0031 | Category suggestion card on Upload | `backend/src/phase5/phase5.test.ts` | Suggestions are deterministic keyword rules, not ML. Accuracy not measured. The patient always confirms. |
| 9 | Search and filter by hospital, date, category | Implemented and verified (local) | `backend/src/documents/`; `Records.tsx` | Migration 0008 | Records search, filters, active filter chips | Tracker M04 12/14 implemented; doctor-side filters in `doctor.browser.ts` | M04-005/012 (deletion) partial. Server-side filter by hospital and upload date confirmed in the fixture only in screenshots; backend coverage is the stronger evidence. |
| 10 | Individual report AI summaries | Partially implemented | `ai-service/summary_service/`, `backend/src/summaries/` | Migrations 0004, 0009 | `Summaries.tsx`, `RecordDetailV2.tsx` | `phase4:test` 137/137 (tracker, C4, synthetic provider) | Real model not approved (CFG-01); quality thresholds blocked (M07-011, CFG-10). Only exact printed values and recognised headings are quoted. Live gate returns 503 `SUMMARY_UNAVAILABLE` until sign-off (R10 LIVE-05). |
| 11 | Longitudinal history summaries | Partially implemented | Same as 10 | Migration 0009 | `Summaries.tsx` | Phase 4 suite (bounded 20-record lab subset) | No synthesis across reports; no real-provider evaluation (M07-002, M07-005). |
| 12 | Chronological timeline | Implemented and verified (local) | `backend/src/timeline/`; `Timeline.tsx`; doctor timeline | Migration 0008 | Patient and doctor | M06 8/8 implemented (tracker) | None for the local scope. |
| 13 | Patient RAG Q&A | Partially implemented | `backend/src/rag/`; `ai-service/rag_service/{workflow,components}.py` | Migration 0010, 0027, 0030 (pgvector) | `Ask.tsx` | `phase5:test`; C4-05 11/11 (tracker); R10 LIVE-06 on live | Default is a 32-number synthetic hash embedding and offline answers. Ollama `nomic-embed-text` is an owner-decided demo choice (CFG-02), not approved. Gemini adapter is off (CFG-01). Broad medical-language coverage unqualified (M08-001, M08-003). |
| 14 | Doctor RAG Q&A | Partially implemented | Same backend; `frontend/apps/doctor/src/App.tsx` | Migration 0011, 0033 | Doctor "Ask records" | P6-11, R3-02/02b/03 (grant scope enforced in Node and in the AI service); `doctor.browser.ts` | Same provider gaps as 13. Doctor retrieval limited to the grant is verified locally; nothing is verified on a deployed stack. |
| 15 | Grounded answers and references | Partially implemented | `backend/src/rag/` citation validation; citation chips in `Ask.tsx` and doctor view | n/a | Cited source cards | Citation text must match stored text exactly (CFG-10 demo target, tracker) | Holds for the offline extractive path. Grounding with a real generative model is unevaluated (M08-021 PARTIAL). |
| 16 | Patient-generated QR for in-person visits | Implemented, verification pending | `backend/src/sharing/`; `Sharing.tsx` (backend renders QR SVG) | Migrations 0011, 0023, 0029 | QR panel | `phase6:test`; R10 LIVE-07 | Native SVG rendering, clipboard and share sheet need devices (M11-008 PARTIAL). The doctor page takes a pasted link or reference only (`frontend/apps/doctor/src/App.tsx:241-250`); I found no in-browser QR scanning. That is probably acceptable if the doctor scans with a phone camera app, but the proposal wording should be checked. |
| 17 | Unique sharing links for remote visits | Implemented and verified (local) | Same | Same | Link panel with copy and share | `phase6:test`: expiry, revocation, link 24 h (DEC-19) | Live delivery of links is outside the app. |
| 18 | Doctor email OTP | Implemented, verification pending | `backend/src/sharing/`, `backend/src/auth/smtp-provider.ts` (Gmail SMTP mode); doctor `OtpInput.tsx` | Migrations 0011, **0035** | Doctor OTP step | P6 tests; R10 LIVE-07 (real Gmail OTP, before the six-digit change); R4 limits | Six-digit change not run against a live provider. Sharing suite **did not start** on 2026-12-19 (pgvector prefix missing). CFG-04 security review open. |
| 19 | Full and restricted consent | Implemented and verified (local) | `backend/src/sharing/`; `Sharing.tsx` | Migrations 0023, 0029, 0033 | Selected / all-records toggle with warning | `phase6:test`; core7 C7 tests | None for the local scope. "Full" is capped at 500 records by default (`FULL_SHARE_MAX_DOCUMENTS`). |
| 20 | Doctor-visible active access status | Implemented and verified (local) | Doctor header ("Authorized share", time left, "Temporary access") | Grant lookup on every request | `frontend/apps/doctor/src/App.tsx` | M12-009 (expiry/revocation stops the UI); `doctor.browser.ts` | None for the local scope. |
| 21 | Doctor-visible allergies and family diseases | **Partially implemented** (UI added in Sprint 7.2B; verification pending) | Backend: `backend/src/sharing/routes.ts:82-86` (`GET /doctor/clinical-context`). Client: `doctorApi.clinicalContext()` in `frontend/packages/api/src/index.ts`. UI: `ClinicalContextPanel` in `frontend/apps/doctor/src/App.tsx` | Migrations 0028, 0029 | Doctor Records view, section "Allergies and family history" | Backend C7-05/06 passed locally earlier. Sprint 7.2B: 5 new client tests (23/23 pass) and 12 new doctor browser tests CC-01..CC-12 (18/18 pass in the doctor suite). Browser tests use synthetic route mocks, not the real backend. | Not marked verified: the backend tests were not re-run in 7.2B (no disposable database or Docker). Needs a run of C7-05/06 plus a live patient-to-doctor check on a disposable stack. See `docs/SPRINT_7_2B_DOCTOR_CLINICAL_CONTEXT_REPORT.md`. |
| 22 | Guardian registration and authorization | Implemented and verified (local) | `backend/src/guardians/`; `Profile.tsx` guardian tab | Migrations 0007, 0012 | Invite, status, replace, remove | M02 10/10 implemented; guardian/document suite 22 pass, 1 cancelled on a runner timeout (2026-12-19) | The invitation email goes through the security-email path; no live check after the OTP change. The later registration cases in that suite were never reached. |
| 23 | Authorized guardian report copy and summary email | **Blocked** (policy), partly built | `backend/src/guardian-notifications/` (digest, queue, retry); `config.ts` | Migration 0012, 0026 | Setting "tell my guardian an update is waiting" (notice only) | `phase7:test`; PHASE8_reg_c9 14/14 where C9-09 shows notice-only | The module refuses to start in any mode but `synthetic-offline`. Guardians get a notice with **no report content** until CFG-11 (legal/privacy wording) is approved. No real provider adapter for medical email exists. |
| 24 | Serious-report alerts from approved rules | **Blocked** (clinical) | `backend/src/guardian-notifications/rules.ts` (demo rule, INDETERMINATE handling); `backend/migrations/0021_serious_rule_approval_guard.sql` | Migration 0021 | Admin "serious rules" screen, shows "Not Clinically Approved" | `phase7:test` P7-09/10/19 | CFG-06 open: no clinically reviewed rule exists. CFG-07 wording open. Admin editing cannot approve (by design). Do not invent rules. |
| 25 | Privacy, access control, medical-information validation | Partially implemented | Separate token audiences; `backend/src/http/`; rate limits stored by hash; audit rows | Many (0005, 0014, 0020–0025) | n/a | `r4:test` 12/12 (2026-12-03); C2-01 cross-actor refusal on 23 routes; `phase9:test` | M15: 1 implemented, 9 partial, 1 missing (deployed HTTPS evidence), 1 blocked. Retention/erasure is switched off by default (CFG-12/18). No third-party security review (CFG-16). |
| 26 | Non-diagnostic AI assistance | Partially implemented | Fixed symptom notice (R3); "Informational only" blocks in summaries and answers | n/a | Notices in patient and doctor screens | R3-tests; screenshots show notices | The wording has no clinical or privacy review (M08-007, CFG-07). The tracker also notes no general symptom education exists. |
| 27 | Complete frontend, backend, DB, OCR, AI, email integration | Partially implemented | `infrastructure/staging/*`, `backend/src/local-stack/`, R9 traceability | n/a | n/a | R9 local end-to-end (synthetic); R3-stack cross-service tests | Never run as a whole with a real AI model, a real guardian email, or a real device. See sections 5 to 7. |
| 28 | AWS deployment and secure cloud operation | **Blocked** (infrastructure) | R7 staging files; R10 production record | n/a | n/a | R7 12/12 local container tests (2026-11-06). R10 record of 7 live gates (2026-11-25), owner statement 2026-12-09 | CFG-08 (topology, IAM, network) and CFG-09 (backups) open. Live database is a container, not RDS (`PHASE_8_AWS_DEPLOYMENT_PLAN.md` section 1). Live code revision never recorded. See section 6. |
| 29 | Agentic orchestration and technology alignment | Implemented and verified (local) | `ai-service/rag_service/workflow.py:8-9,115-119` (LangGraph `StateGraph`: authorize, retrieve, assess, context, generate, validate); `langchain-core`, `langchain-text-splitters`, `langgraph` pinned in `requirements-rag.txt` | n/a | n/a | Tracker M08-005, M08-011, M08-012 IMPLEMENTED (Phase 5) | The existing LangGraph RAG workflow (six named steps with an authorization gate and output validation) may satisfy the proposal's multi-step orchestration requirement. An autonomous planning or tool-calling agent is **not** assumed to be required, because no requirement I read says so. The OCR and summary services do not use LangGraph. If a supervisor reads the requirement more broadly, record that in writing. Stack otherwise matches: React Native, React + Vite, Express, PostgreSQL + pgvector, FastAPI, S3. |

---

## 4. Completed implementation

Backed by the tracker and test logs. All "verified" statements are local and synthetic.

- **Identity (M01) and profile/guardian (M02)**: backend rows all implemented. Sessions, refresh rotation, recovery, security email queue, guardian lifecycle.
- **Documents, OCR processing, timeline (M03 to M06)**: upload validation, private storage adapter, lease-fenced extraction, Python Poppler/Tesseract service, library, search, timeline. M06 is fully implemented.
- **Doctor sharing (M09) and doctor web app (M12)**: selected-record grants, QR and link, email OTP, session and revocation, private original, summaries, timeline, scoped RAG. M12 is implemented except the admin clause.
- **Admin (M13)**: identity, RBAC, audit log, account, processing, status, settings, health and support-access APIs. All planned screens exist and pass synthetic browser tests. Tracker: 21 rows PARTIAL and 1 BLOCKED, 0 IMPLEMENTED, because CFG-17 is open.
- **Patient app (M11)**: auth, profile, upload with camera and picker code, records, summaries, timeline, ask, sharing, updates, dark theme. Android and iOS bundles export.
- **Security controls**: separate actors and audiences, per-request database re-checks, hashed rate limits, audit in the same transaction, `r4:test` 12/12.
- **Operations scaffolding**: staging Dockerfiles, secret loader, backup/restore drill, production worker entry.

---

## 5. Missing functionality

1. **Doctor view of allergies and family history** (requirement 21). Sprint 7.2B added the client method and the doctor panel, with mocked-browser tests. Still needed: backend C7-05/06 re-run and a live end-to-end check on a disposable database.
2. **Real guardian email carrying report copy and summary** (23). No provider adapter and the code refuses non-synthetic mode.
3. **Approved serious-report rules and sending** (24). Nothing approved to send.
4. **Real AI provider path** (10, 11, 13, 14). Default is synthetic. Gemini and Ollama paths exist but are off and unevaluated.
5. **Rollback scripts for migrations 0035 and 0036.** Earlier migrations have them; these two do not (`backend/rollback/` ends at `0034_down.sql`).
6. **Deployed HTTPS evidence** in the tracker (M15-005 is MISSING). R10 claims Let's Encrypt TLS; the tracker was not updated to match.
7. **Patient web adapter approval (CFG-13).** The patient web interface is within the proposal's scope (see Executive summary item 6). Only the web adapter implementation awaits approval. Keep the `web` platform and the adapter. `docs/SCOPE_AMENDMENT_PROPOSAL_PATIENT_WEB.md` is still "PROPOSAL ONLY. NOT APPROVED" for the SRS/PRD edit.
8. **Account deletion end to end.** The request exists (R2) and the patient app calls `requestAccountDeletion`; physical erasure is off by default and unapproved (M15-001, M11-009 BLOCKED).

---

## 6. Pending integration and testing

**Sprint 7.1 authentication and unapplied migrations**
- Migration `0035_six_digit_email_otp.sql` adds `failed_attempts`, a password-reset session table and a security-event constraint. `0036_reset_session_invalidation.sql` follows. The tracker states they were not applied to the development database. That is a historical report: this audit did not connect to either database, so the current state of both is unverified.
- The live stack was on an unrecorded revision (the deploy plan assumed migration 0023 from R9). Migrations 0024 to 0036 are historically reported as not applied there (`PHASE_8_AWS_DEPLOYMENT_PLAN.md` section 4, written before 0035/0036 existed). Current live state is unverified.
- Incomplete suites on 2026-12-19: guardian/document suite reached 22 passed, 0 failed, 1 cancelled by a runner timeout, so later registration cases never ran. Doctor-sharing suite did not start because `/tmp/hw-phase5-pg/phase5-owned` (pgvector prefix) was absent.

**Native Android and iOS**
- Never executed. The owner reported an Android SDK, emulator (`hw_pixel`) and KVM, but `SPRINT_3_FRONTEND_REPORT.md` says no run was made. Items needing a device: secure storage, picker URI upload, camera, original open and share, SVG QR, clipboard, screen-capture blocking, background and session expiry.

**Cross-platform browser testing (fixed in Sprint 7.2A, see `docs/SPRINT_7_2A_TEST_INFRASTRUCTURE_REPORT.md`)**
- Before the fix, four test files hard-code `/usr/bin/google-chrome` with no override (`frontend/tests/{doctor.browser,admin.browser,r8.quality,backend.contract}.ts`; `backend.contract.ts` in three places), as does the older screenshot script `sprint2-sweep.ts`. Only `patient.dashboard.browser.ts`, `patient.web.browser.ts`, `sprint2-scenarios.ts` and the Deliverable 1 scripts honour `HW_CHROME`. On macOS, `npm run test:r8-quality` failed in this project session for that reason (environment limit, not a product regression). The doctor and admin browser suites cannot run on macOS until the path is configurable.
- **Update 2026-12-22 (Sprint 7.2A final gate):** all hard-coded paths are replaced by the shared resolver `frontend/tests/browser.ts`. On macOS the doctor browser suite (7/7), admin browser suite (19/19) and complete R8 quality suite (5/5) now run and pass. `frontend/tests/backend.contract.ts` was edited but not run (needs a disposable database). Linux is covered by unit tests only. One doctor test (P8-WEB-03) failed once and could not be reproduced in about 23 later runs; cause unknown.

**Real OCR and RAG reliability**
- No recorded OCR accuracy measurement and no real-model RAG evaluation (M08-021 PARTIAL). Needed before the CFG-10 demo targets can be called met.

**Production email**
- Gmail SMTP is wired (`backend/src/auth/smtp-provider.ts`), off unless configured. R10 recorded real Gmail delivery in November, before the six-digit change. CFG-04 security/provider approval is open. Guardian medical email has no real path.

**Live AWS compatibility**
- R10 is a handover note, not a re-runnable test. The tracker row for R10 says it was recorded from an owner statement on 2026-12-09 with no live server contacted (tracker line 52). The live system uses ap-southeast-2 and `aihealthwallet.app`; R7 staging targets us-east-1 and the older live-verification tooling conflicts with it (R7 notes this needs an owner decision).

---

## 7. Clinical and privacy approval blockers

Nobody has approved any CFG item (`docs/CFG_REGISTER.md`: "No row is at this status today"). Approvals are not mine or the developer's to give.

| CFG | Blocks | Needed |
|---|---|---|
| CFG-01 | Real hosted LLM for summaries and RAG (reqs 10, 11, 13, 14) | Provider, exact model, data-handling agreement, region |
| CFG-02 | Production embeddings | Formal model, size, index and speed approval (Ollama is only owner-decided for the demo) |
| CFG-06 | Serious alerts (24) | Qualified clinician: rules, units, ranges, age and sex context |
| CFG-07 | Indeterminate wording, guardian handling (24, 26) | Safety review of wording |
| CFG-11 | Guardian report copy and summary email (23) | Legal or privacy review of consent and email content |
| CFG-04 | Doctor OTP and email provider (18) | Security review and approved provider |
| CFG-08, CFG-09 | AWS topology, IAM, backups (28) | Account, role, region, schedule, RPO/RTO, restore drill |
| CFG-10 | All quality claims (7, 10 to 15) | Reviewed numeric targets and recorded evaluation |
| CFG-12, CFG-18 | Erasure and retention | Legal approval of periods and legal-hold rules |
| CFG-13 | Approval of the patient web adapter implementation (not the existence of patient web) | Written supervisor approval of the adapter, and the SRS/PRD wording aligned to the proposal |
| CFG-16, CFG-17 | Auth limits; admin and support access | Independent security review; retention number not chosen |

---

## 8. Security and production-readiness gaps

1. No independent security review (CFG-16). Auth limits are code defaults.
2. HTTPS evidence is not in the tracker (M15-005). R10 reports TLS and HSTS but I did not verify it.
3. Staging notes: AI containers share the API network namespace with no egress restriction; IMDS hop limit and instance-profile permissions not set (R7).
4. Live database runs in a container on the EC2 host, not RDS; backups are a nightly local dump with 7-day retention. No encrypted off-host copy or restore drill on live (M16-008 BLOCKED, M16-009 PARTIAL).
5. Monitoring and alerts are not complete across services (M16-007).
6. Deletion and retention are off by default and unapproved. No deletion job exists for audit rows.
7. Cached copies on a doctor device cannot be recalled by design (M15-011), which should be disclosed in the privacy notice.
8. Prompt-injection isolation from documents into the AI is only partly proven (M05-009, M08-021).
9. Rollback gap for 0035/0036 (section 5).
10. Secrets: I reported variable and file names only. I did not open any `.env` file. `git diff --cached` secret-pattern check run by you earlier returned 0 matches.
11. The patient web adapter on this branch is a development aid with CFG-13 approval still open. The web platform itself is in proposal scope and stays.
12. **Tracker drift.** Some rows are older than the code: M03-001/004 say the mobile client is absent, M09-002/006/009 say patient QR and sharing UI wait for M11, and M16/CFG-08 say R10 is unverified while R10 says PASSED. Re-grade these with evidence before any status is quoted to supervisors.

---

## 9. Prioritized development tasks

| Priority | ID | Task | Needs approval? |
|---|---|---|---|
| P0 | T1 | Doctor-visible allergies and family history (client method plus panel, respecting consent) | No |
| P0 | T2 | Apply 0035/0036 to a disposable DB, re-run the identity, guardian/document and doctor-sharing suites to completion; write rollback scripts | No |
| P0 | T3 | Run the patient app on an Android emulator and, if available, an iOS device; capture real native evidence | No |
| P0 | T4 | Record the live AWS revision (read-only `npm run db:status`), take a restore-verified backup, then plan the 0024–0036 upgrade | Owner decision (live change) |
| P1 | T5 | Make `HW_CHROME` the single browser path in all `frontend/tests/*.ts`; run doctor and admin browser suites on macOS | No |
| P1 | T6 | Measure OCR accuracy on 20+ synthetic scans and record it against the CFG-10 demo target | No |
| P1 | T7 | Evaluate one real model path on synthetic data only (Ollama local first; Gemini only if CFG-01 is decided) for summaries and RAG | CFG-01 for hosted |
| P1 | T8 | Re-verify S3 privacy, TLS and cross-actor isolation on the live stack after T4 | Owner (live access) |
| P2 | T9 | Obtain written approval of the patient web adapter (CFG-13) and align the SRS/PRD wording with the proposal. Do not remove the web platform or adapter | Supervisor |
| P2 | T10 | Guardian real-email adapter, built behind the existing disabled flag, with notice-only default retained | CFG-11 before enabling content |
| P2 | T11 | Serious-alert rule intake process for a clinician; no rules authored by developers | CFG-06, CFG-07 |
| P3 | T12 | Update the tracker rows listed in section 8 item 12, with evidence | No |
| P3 | T13 | Record in writing that the LangGraph RAG workflow satisfies the multi-step orchestration requirement, unless a supervisor names a broader requirement | Owner |

---

## 10. Recommended sprint sequence

1. **Sprint A, close the known code gap and Sprint 7.1:** T1, T2, T5, T12.
2. **Sprint B, native proof:** T3 (Android emulator first), then fix whatever breaks.
3. **Sprint C, AI quality on synthetic data:** T6, T7.
4. **Sprint D, live system:** T4, T8, after the owner confirms a maintenance window.
5. **Sprint E, approvals and policy-gated features:** T9, T10, T11, as approvals arrive. Do not start T10 content delivery or T11 before the matching CFG item is approved.
6. **Sprint F, handover:** T13 and a final tracker re-grade.

---

## 11. Acceptance criteria for each remaining task

- **T1.** With a grant that includes allergies and family history, the doctor page shows them, labelled "patient-reported, not verified". With a grant that excludes them, the page shows "not shared" and the request returns no items. A revoked or expired grant shows nothing. Tests: extend `doctor.browser.ts` and `backend.contract.ts`; existing C7-05/06 still pass.
- **T2.** On a disposable PostgreSQL 16 with pgvector, migrate 0001 to 0036 clean; `identity:phase1:test`, guardian/document and doctor-sharing suites finish with 0 failed and 0 cancelled. `0035_down.sql` and `0036_down.sql` restore the 0034 schema in a rehearsal.
- **T3.** On an Android emulator: register, verify OTP, sign in, take a photo, pick a file, upload, see OCR status, open the original, create a QR and a link, sign out. Secure storage keeps the session across restart and clears on logout. Screenshots are from the device, labelled native.
- **T4.** The live revision and applied migration list are recorded. A restore of the new backup into a scratch container is verified before any change. No change is made without the owner's go-ahead.
- **T5.** No hard-coded `/usr/bin/google-chrome` remains. `HW_CHROME` selects the browser on macOS and Linux. Doctor and admin browser suites run on macOS.
- **T6.** The report lists number of documents, method and the measured character accuracy, and compares it to the CFG-10 demo target without changing the target.
- **T7.** On the synthetic corpus, 100% of answered questions cite text matching the stored text, and none cite outside the grant. Failures are listed, not hidden.
- **T8.** Read-only checks pass: bucket not public, API refuses cross-actor tokens, admin routes absent from public origin. Results recorded with the date and revision.
- **T9.** A written approval of the web adapter is stored in the repo, naming the approver and date, and `docs/CFG_REGISTER.md` CFG-13 is updated by the approver (not by a developer). The `web` entry in `app.json` and the adapter remain. SRS/PRD wording matches the proposal.
- **T10.** Mode stays notice-only until CFG-11 is approved. Failed deliveries are recorded and retried within bounds. No guardian receives content for a non-active relationship.
- **T11.** A named clinician supplies rules with units and ranges. Approval metadata is filled in. Tests cover indeterminate results. No developer-authored rule is activated.
- **T12.** Each changed row names the test, file and date. No status moves up without evidence.
- **T13.** A short note states which components provide multi-step orchestration (the LangGraph RAG workflow) and records any supervisor-stated extra requirement. No autonomous agent is built without such a requirement.

---

## 12. Existing components that must not be rebuilt

- **Identity and sessions**: `backend/src/auth/`, migrations 0005, 0006, 0035, 0036. Extend only; apply and test.
- **Document pipeline**: `backend/src/documents/`, `backend/src/processing/`, `ai-service/ocr_service/`, migrations 0001 to 0003, 0008, 0030.
- **Sharing**: `backend/src/sharing/` (grants, OTP, QR, scope), migrations 0011, 0023, 0029, 0033, and the doctor session handling in `frontend/packages/api/src/client.ts`.
- **RAG workflow and citation validation**: `ai-service/rag_service/workflow.py`, `backend/src/rag/`.
- **Summary service and contracts**: `ai-service/summary_service/`, `summary_contracts/`.
- **Clinical profile**: `backend/src/clinical/`, migration 0028.
- **Guardian lifecycle and notification module**: `backend/src/guardians/`, `backend/src/guardian-notifications/` (do not remove the synthetic-only guard).
- **Admin app and APIs**: `frontend/apps/admin/`, `backend/src/admin/`, `backend/src/support-access/`, migrations 0013 to 0025.
- **Patient app**: all screens in `frontend/apps/patient/src/`, including the camera, picker, secure-store and share code in `platform.ts`.
- **Doctor app**: `frontend/apps/doctor/src/App.tsx`. Add the allergies panel; do not restructure.
- **Deployment and recovery tooling**: `infrastructure/staging/*`, `backend/src/production-worker.ts`.
- **Test infrastructure**: `infrastructure/identity/run.mjs` and the named suites. Fix hard-coded paths in place.
- **Screenshot and evidence scripts**: `frontend/tests/screenshots/deliverable1/*` and the evidence folders. They are submitted Deliverable 1 material.

---

## Appendix: statements I could not verify

- The state of the development and live databases (no connection made).
- Whether R10's live gates still pass today.
- The wording of the SRS and PRD (I used the tracker's rows).
- Any test result not listed as run in this project session. Those come from the tracker or saved logs and I did not re-run them.
