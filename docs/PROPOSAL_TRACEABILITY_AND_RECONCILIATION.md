# Proposal reconciliation: decisions, proposed amendments and traceability (version 2)

Version 2, 2026-12-10. Written for: the project owner and supervisor, who must review it. It replaces version 1 of this file.
Status: **PROPOSAL FOR REVIEW. NOT APPROVED.** SRS v4.0 and PRD v2.0 are unchanged. No tracker status, CFG status, migration or code was changed. No implementation was started and nothing was deployed.

## 0. How to read this document

- **Owner intent** = what the owner told me on 2026-12-10 in chat. It is a product decision for planning. It is **not** a supervisor, clinical, privacy or security approval. I have no evidence that the supervisor approved anything.
- **Formal approval needed** = a decision that must come from a named responsible party (supervisor, clinical reviewer, privacy reviewer, security reviewer) before the item is built for real patients or the approved documents change.
- "Evidence" lines name a file, a test or a command. "Not verified" means I did not test it.
- IDs such as FR-056 or M19-001 are **proposed** numbers. They do not exist in the approved documents.

## 1. Sources and the version discrepancy (D0)

| Source | Version |
|---|---|
| Proposal (owner's intended scope baseline) | `~/Downloads/FYP_Proposal(final).docx`, cover date "10 07, 2026" |
| SRS | v4.0, 28 October 2026; says its source is the "submitted 11-page FYP proposal", **submitted 25 September 2026** |
| PRD | Module-Wise PRD v2.0 |
| Code and evidence | Working tree on branch `patient-web-adapter` (uncommitted), `docs/PRD_V2_MODULE_DELIVERY_TRACKER.md`, this repository |

**Owner intent (D0):** `FYP_Proposal(final).docx` is the intended scope baseline. SRS v4.0 and PRD v2.0 stay in force until the conflicts below are approved.

**Discrepancy to document.** The SRS cites a proposal submitted on 25 September 2026. The final file is dated about 7 October 2026. I searched the owner's home folder for other proposal files and found only `FYP_Proposal(final).docx` for this project (other FYP files there belong to other projects); the September file is not available. I did not count pages, so I cannot list every difference. Two proposal statements appear in no SRS or PRD text: allergies and family disease history, and "full or restricted" access shown on the doctor portal. That suggests they were added later (my inference).

**Proposed SRS note (for approval, to be added to SRS "Document governance" as an amendment record, not applied):**
> Amendment A-1. The intended scope baseline is the final proposal `FYP_Proposal(final).docx` (cover date 7 October 2026). This SRS was written from the proposal submitted on 25 September 2026. Requirements added or changed because of differences between the two are listed in the Reconciliation Register (`docs/PROPOSAL_TRACEABILITY_AND_RECONCILIATION.md`). Supervisor approval of the final proposal as the scope baseline: **not verified** at the time of writing.

## 2. Intended resolution of every discrepancy

| # | Discrepancy | Owner intent (2026-12-10) | Resolution proposed here | Formal approval still needed |
|---|---|---|---|---|
| D0 | Proposal version | Final proposal is the baseline | Amendment A-1 above | Supervisor: confirm final proposal as baseline |
| D1 | Allergies and family disease history: absent from SRS, PRD and code | Accept for planning | New requirements FR-056 to FR-060 and PRD rows (section 5) | Privacy reviewer: new sensitive data class, retention and deletion. Supervisor: scope. |
| D2 | Full or restricted sharing, visible consent scope | Accept both modes. Full = all eligible existing records at the time of sharing. Restricted = patient-selected records. No automatic access to future uploads. Separate consent for allergies and family history. | FR-061 to FR-063 (section 5) | Supervisor: scope. Privacy reviewer: consent wording, and the cap for "full". |
| D3 | Guardian gets report copy and summary (proposal) but runtime sends a notice only | Compare attachments with secure notification plus authenticated access; recommend; do not implement | Section 7 | Privacy reviewer and supervisor (CFG-11) before any medical content goes to a guardian |
| D4 | Serious alerts need clinically reviewed rules | Keep clinical approval; prepare technical rule-management and test requirements only | Section 8 | Clinical reviewer: every threshold, unit, range and wording (CFG-06, CFG-07) |
| D5 | Patient website in proposal; PRD calls it a non-goal | Include it in product scope | Amendment package (section 5) plus `SCOPE_AMENDMENT_PROPOSAL_PATIENT_WEB.md` | Supervisor (CFG-13). Security reviewer: web session design. |
| D6 | Symptom guidance | Informational and reviewed only | FR-068 and safety gate (section 9) | Clinical reviewer: guidance content and wording (CFG-01 family) |
| D7 | AI categorization | Prepare requirements: suggestions, uncertainty, confirmation, correction, manual fallback | FR-064 (section 10) | Supervisor: taxonomy. Clinical reviewer: category definitions if medical. |
| D8, D9, D10 | Real embeddings and real LLM | Prepare a plan; approve no provider | Section 11 | Supervisor, privacy and security reviewers: provider, model, data handling (CFG-01, CFG-02) |
| D11 | MongoDB and/or PostgreSQL in proposal | Keep PostgreSQL and pgvector | Record as resolved; no change | None, unless a technical need appears |
| D12 | Admin panel not in proposal | Keep and improve | Already SRS v4.0 section 20; keep the no-medical-content rule | Security reviewer for any new admin power |
| D13 | Test data | Fictional or authorized de-identified data only | No change | Privacy reviewer before any real data |

## 3. Decisions summary: intended product decisions versus approved decisions

| Decision | Owner intent (planning) | Formally approved? |
|---|---|---|
| Final proposal is the scope baseline | Yes | **No evidence of supervisor approval** |
| Patient web is in scope | Yes | No. CFG-13 is OPEN. |
| Allergy and family history feature | Yes | No |
| Full and restricted sharing modes | Yes | No |
| Guardian delivery architecture | Recommendation only | No. CFG-11 OPEN. |
| Serious-alert rules | Clinical approval is kept | No rule is clinically approved. CFG-06 and CFG-07 OPEN. |
| AI categorization | Yes, as suggestions only | No |
| Real embedding model | Planning only | No. CFG-02 is OWNER_DECIDED for a local demo model, not an approval. |
| Real LLM provider | Planning only | No. CFG-01 OPEN. |
| PostgreSQL and pgvector kept | Yes | Already the SRS baseline (DEC-01) |

## 4. Reuse: existing functionality that can be reused

| Need | Existing piece (evidence) |
|---|---|
| Patient profile, ownership, row isolation | `patients` table, M02 profile and guardian lifecycle (`guardian_contacts`, `guardian_relationships`), patient auth and RLS (migrations 0005, 0007) |
| Sharing grants, expiry, revoke, OTP, doctor sessions | `doctor_sharing_grants`, `sharing_grant_documents`, `doctor_otp_challenges`, `doctor_share_sessions` (0011, 0023); `phase6:test` 27/27 |
| Doctor portal, records, timeline, summary, ask | `frontend/apps/doctor` and `/doctor/*` routes in `frontend/packages/api/src/index.ts` |
| Audit | `admin_audit_events`, `document_access_events`, `doctor_share_events`, `patient_security_events` (append-only patterns) |
| Deletion and erasure | `erase_patient_rows()` (0024), `patient_deletion_requests`, `erasure_log` |
| Real-time digest and notices | C9 `health_digests*` tables (0026), `digest_settings` |
| Guardian evidence path | P7 `guardian-notifications` module (0012); routes mounted in `app.ts` |
| Vector search and RAG | `rag_chunk_embeddings`, `rag_embedding_models`, LangGraph workflow, large benchmark harness (Phase 3 evidence) |
| Rule approval guard | migration 0021 `serious_rule_approval_guard`, `admin_serious_rule_versions` |
| Patient web base | Expo web adapter (`index.web.ts`, `metro.config.js`, `src/platform.web.ts`), assessed in the scope amendment |
| Admin console | `frontend/apps/admin`, 9 sections, RBAC (M13 backend) |
| Test harnesses | `phase*:test` suites with disposable Postgres; `retrieval-eval.test.ts`; screenshots of current UIs |

## 5. Proposed SRS and PRD amendments (for approval; nothing applied)

### 5.1 SRS additions (proposed IDs continue after FR-055 and NFR-08)

| Proposed ID | Requirement (proposed wording) | Source |
|---|---|---|
| FR-056 | The system shall let a patient create, read, update and delete structured allergy records: allergen (text, required), category (medication, food, environmental, other), reaction (text, optional), severity as reported by the patient (mild, moderate, severe, unknown), onset date (optional), status (active, inactive, unknown). Every record shall be labelled patient-reported. | Proposal sections 1, 4, 6 |
| FR-057 | The system shall let a patient create, read, update and delete structured family medical history records: relative (closed list), condition (text, required), age at onset (optional), notes (optional, bounded). Every record shall be labelled patient-reported. | Same |
| FR-058 | Allergy and family history records shall belong to one patient, be isolated by row-level rules like other patient data, be validated with explicit allowlists and size limits, be audited, and be covered by deletion and erasure. | Security model, SRS NFR |
| FR-059 | A sharing grant shall carry two separate consent flags, `include_allergies` and `include_family_history`, both **off by default**, set only by the patient when the grant is created. They cannot be widened later; widening needs a new grant. | D2 |
| FR-060 | A doctor shall see allergy or family history entries only when the active grant includes them, read-only, labelled "patient-reported, not verified", with no AI interpretation or diagnostic conclusion. | D1 |
| FR-061 | A grant shall have a mode. **Restricted:** only patient-selected records. **Full:** all records eligible at the moment of sharing, fixed as a list when the grant is created. Records uploaded later are **not** included unless the patient creates a new grant (a standing consent policy would need separate approval). | D2 |
| FR-062 | Every access path (file, API, RAG, summary, timeline) shall enforce the grant's mode, record list, flags, expiry and revocation, and re-check them on each request. | Existing FR on scoped access |
| FR-063 | The doctor portal shall show the current consent scope and access status: mode, number of records, whether allergies and family history are included, expiry time, time remaining, and state (active, revoked, expired). | Proposal sections 1, 4, 6 |
| FR-064 | The system may suggest a document category from extracted evidence. A suggestion is shown with its evidence and an uncertainty label. It becomes the document's category only after the patient confirms it. A confirmed value is never changed by the system. Manual categorization always works. | D7 |
| FR-065 | The system shall provide the patient interface as a responsive web application in addition to the native mobile application, with the same approved patient workflows and the same backend authorization. | D5, proposal sections 5 and 8 |
| FR-066 | After a document is processed successfully, the system shall index it for patient questions automatically, with a visible state (pending, indexed, failed) and a retry path. | Proposal (RAG), Phase 3 evidence |
| FR-067 | Serious-rule management shall support versioned rules with a named reviewer's approval record, dual control for activation, rollback, audit, and no activation without an approval record. The system shall not contain unreviewed thresholds as active rules. | D4 |
| FR-068 | Symptom-related answers shall be informational only, limited to reviewed guidance text, with a prompt to contact a qualified professional. No diagnosis, no prescribing, no treatment decision. | D6 |
| FR-069 | **Conditional on privacy approval (CFG-11):** guardian delivery of report content shall use authenticated, time-limited, revocable access, not email attachments. | D3 |
| NFR-09 | All four interfaces shall work from 360 px to 1440 px wide (patient web and mobile, doctor, admin), meet the accessibility targets set under CFG-10, and share one design system. | Owner standard |

### 5.2 SRS amendments to existing text (proposed wording changes only)

| Existing text | Proposed change |
|---|---|
| FR-034 "React Native patient mobile interface" | Keep. Add FR-065 beside it. |
| FR-004 "using the mobile application" | "using the patient mobile or web application" |
| Sections stating "the patient application remains React Native", the mobile scope paragraph, and "presented through the mobile application" | Reword to "patient mobile and patient web" |
| Out-of-scope paragraph (patient web) | Remove patient web from out of scope |
| CFG-13 | Change status only after supervisor approval is recorded with evidence |
| DEC-10 (patient selects shared records) | Add: "or all eligible existing records at the time of sharing (full mode)" |
| Acceptance and completion criteria (AT-13, V-22, V-23, V-25 to V-30, completion list) | Add patient web, allergies, family history, consent scope display |

### 5.3 PRD additions (proposed IDs; the PRD has 18 modules and 232 rows, so these would change counts and need approval)

| Module | Proposed rows |
|---|---|
| M02 (profile) | M02-011 allergy CRUD (FR-056); M02-012 family history CRUD (FR-057); M02-013 ownership, validation, audit, erasure (FR-058) |
| M09 (sharing) | M09-020 grant mode full or restricted (FR-061); M09-021 per-grant flags for allergies and family history (FR-059); M09-022 enforcement on every path (FR-062); M09-023 snapshot of record list at creation |
| M12 (doctor web) | M12-011 consent scope and access status display (FR-063); M12-012 patient-reported data display (FR-060) |
| M11 (patient mobile) | M11-012 allergy and family history screens; M11-013 sharing mode and consent flags; M11-014 category suggestion review |
| **M19 (new module): Patient Responsive Web** | M19-001 patient web interface (FR-065); M19-002 session design approved by security reviewer; M19-003 responsive layouts; M19-004 accessibility and cross-browser acceptance; M19-005 hosting and release. M11-011 ("no additional patient web application") would be superseded. |
| M04, M05 | M04-015 category suggestions and confirmation (FR-064); M05-011 evidence for suggestions |
| M08 | M08-023 automatic indexing (FR-066); M08-024 reviewed symptom guidance (FR-068) |
| M10 | M10-015 guardian authenticated access (FR-069, conditional) |
| M13 | M13-023 serious-rule management console and approval record (FR-067) |
| M17 | rows for the acceptance criteria in section 12 |
| PRD section 2.2 and M11-011 | Remove the patient web non-goal after approval |

## 6. D1 and D2 implementation requirements (planning detail)

**Data and migrations (new, additive; next number is 0028, numbering not final).** Tables `patient_allergies` and `patient_family_history` with `patient_id` FK, CHECK allowlists for category, severity, status and relative, length limits, `created_at` and `updated_at` using `clock_timestamp()`, `deleted_at`, `source` fixed to `'patient_reported'`. Row-level security by patient, explicit `REVOKE` and `GRANT` for `health_wallet_app`. Two boolean columns on `doctor_sharing_grants`: `include_allergies` and `include_family_history`, default false, plus a `mode` column (`restricted`, `full`) and `eligible_count_at_grant`. Full mode inserts one row per eligible document into `sharing_grant_documents` at creation (the existing table), so future uploads are excluded by construction. Extend `erase_patient_rows()` and the deletion tests.
**API contracts.** Patient: `GET/POST /patients/me/allergies`, `PATCH/DELETE /patients/me/allergies/:id`, same for `/family-history`. Grants: `POST /sharing/grants` gains `mode`, `include_allergies`, `include_family_history`. Doctor: `GET /doctor/clinical-context` returns allergies and family history only if the grant allows, plus a `consent` object (mode, count, flags, expires_at, state). All routes: patient or doctor audience only, `Cache-Control: no-store`, validated input, no raw database errors, audit row in the same transaction.
**Doctor visibility.** Entries carry the label "patient-reported, not verified". No automated conclusions: they are **not** passed to summaries or RAG unless a separate privacy decision allows it (default: excluded).
**Clients.** Patient web and mobile: profile sections, add, edit, delete, empty states, consent checkboxes in the share flow with plain wording. Doctor: a clinical context panel and a consent scope banner.

## 7. D3: guardian report and summary delivery, comparison

**What the code does today (evidence).**
- The C9 digest (`docs/C9_UNIFIED_DIGEST.md`, run by `production-worker.ts` and the local worker) sends a guardian **a short notice with no report content**. "Detail for guardians stays disabled until CFG-11 is approved."
- The older P7 module (`backend/src/guardian-notifications/`) composes a routine-digest email that includes the **summary text** and a **reference link** to the report, and mounts reference-based report routes (`routes.ts`). Its entry point is an owned-disposable synthetic fixture command; it is **not** imported by the production or local worker (grep of non-test source finds only `app.ts` and its own routes). `phase7:test` passes 24/24 on 2026-12-10.
- A search of `frontend/apps` for the reference-link page (`guardian-report`) found nothing, so the link in the P7 email has no client page to open in this repository (search result, 2026-12-10).

| | Option 1: attachment (report copy and summary in the email) | Option 2: secure notification plus authenticated access |
|---|---|---|
| Matches the proposal wording ("a copy ... sent through E-mail") | Closest | Satisfies the intent; the copy is viewed, not attached |
| Medical content in email at rest and in transit | Yes: in mailboxes, the provider, backups | No: notice only |
| Revoking access after sending | Impossible | Immediate |
| Guardian consent withdrawal or replacement | Cannot recall the sent copy | Access stops at once |
| Account deletion and erasure | Sent copies cannot be erased | Content stays under our erasure rules |
| Forwarding and misdelivery risk | High | Low (login or one-time step-up) |
| Audit of who saw what | Only that it was sent | Per-view audit |
| Build cost | Low | Medium to high: a new guardian actor and token audience, step-up check, time-limited read-only viewer, rate limits |
| Fit with existing security model | Weak | Strong (separate audiences, re-check on each request) |

**Recommendation:** Option 2 as the default architecture, with the email carrying no medical content. Option 1 should be built only if the privacy reviewer and supervisor approve it explicitly, with patient opt-in per document. Nothing is built for either now. Decisions needed: guardian authentication method, whether download is allowed, viewing lifetime, and the CFG-11 consent wording.

**Tracker reassessment (analysis only; no status was changed).**

| Row | Acceptance wording | Evidence for | Evidence against | Proposed status |
|---|---|---|---|---|
| M10-001 | After processing, report copy and AI summary become eligible for guardian delivery under the digest policy | P7 tests (P7-02, 05, 09, 11, 16, 18) and `phase7:test` 24/24 on 2026-12-10 | In the integrated runtime only the C9 notice path runs; P7 delivery is not scheduled by either worker; "copy" in P7 is a reference link, not an attachment | **NEEDS_REVERIFICATION** (the evidence is real but is not for the delivery path that runs) |
| M10-004 | Group report copies and summaries within the digest window (default 24 h) | Same P7 evidence; C9 groups notices on a 24 h grid | Same | **NEEDS_REVERIFICATION** |
| M10-006 | Same grouping, configurable window | Same; `digest_policy` is configurable | Same | **NEEDS_REVERIFICATION** |
| M10-005, M10-008 | Eligible only after processing; only the active verified guardian | Tests P7-02/03/11/18 | None found | Keep IMPLEMENTED (scoped) |
| M10-002, M10-007, M10-011 to M10-013 | Serious alerts and reviewed rules | Rule guard exists | CFG-06 and CFG-07 OPEN; C9 classifies nothing as serious | Keep as in tracker (M10-012 and M10-013 are PARTIAL) |

The owner decides whether to apply these status changes. This task did not change the tracker.

## 8. D4: serious-finding alerts, technical requirements only

I do not define any threshold, unit, range or wording. Those come from a qualified clinician.
**Rule-management requirements (FR-067):** a rule record holds id, version, test, unit, range or condition, reviewer name, review date and evidence reference, all entered by the reviewer; status moves draft, reviewed, active, retired; activation needs the approval record and a second administrator (dual control); a retired rule keeps its history; rollback to the last approved version; every change is audited (existing 0021 guard and `admin_serious_rule_versions` are the base); admin editing alone never marks a rule clinically approved.
**Evaluation requirements:** results are `serious`, `not_serious`, `indeterminate`; any missing unit, missing range, ambiguous value, OCR-only page or conflict gives `indeterminate`, never `not_serious`; no AI model decides severity; the alert text is generated from the rule and the quoted evidence only.
**Test requirements:** clinician-supplied test vectors (including boundary and wrong-unit cases) run as automated tests; "shadow mode" runs a rule on synthetic data without sending anything; false-negative and false-positive counts are reported per rule version; delivery tests cover revoked guardian, deleted document and retry limits.
**Blocked on:** clinician-supplied rules (CFG-06) and wording (CFG-07), guardian consent and privacy approval (CFG-11).

## 9. D6: symptom guidance

Informational guidance only. Requirements (FR-068): guidance comes from reviewed, versioned text, not free generation; every symptom-type answer carries the safety notice and a prompt to contact a qualified professional; no diagnosis, no medicine or dose advice, no treatment decision; urgent-care wording needs clinical review; refusal tests stay in the regression suite. Existing evidence: a `safety_notice` path in `backend/src/rag/service.ts` (symptom questions) and refusal tests in the large benchmark (0 of 40 must-refuse questions answered after Phase 3, synthetic data). I did not test symptom answers in this task. **Clinical reviewer approval is required** for the guidance text.

## 10. D7: AI-assisted document categorization (requirements)

- **Today:** the patient chooses the category when uploading. The database CHECK allows `lab_report`, `prescription`, `other_medical_document` (migration 0001). The benchmark documents also include radiology and discharge reports, so a wider taxonomy needs approval and a migration.
- **Suggestion record:** a separate table (proposed `document_category_suggestions`): document, suggested category, evidence quote and offsets, method and version, uncertainty label, state (pending, accepted, corrected, rejected, expired), created and decided times. It never writes to `medical_documents.category`.
- **Uncertainty:** suggestions below an approved confidence level are not shown as a suggestion; the screen says "we could not tell". The level is a CFG item set by the owner and reviewed, not chosen by me.
- **Confirmation and correction:** the patient accepts, changes or ignores. A confirmed category is never overwritten. Reprocessing may add a new suggestion, never change the confirmed one.
- **Fallback:** manual categorization always works; failures never block upload.
- **Method order:** deterministic evidence rules first (headings, report titles), model assistance only after the AI provider decision (CFG-01).
- **Tests:** confirmed value unchanged after reprocessing; low-confidence shows no suggestion; cross-patient isolation; audit; works with the model off.

## 11. D8, D9, D10: real AI integration plan (no provider approved here)

| Stage | Plan | Dependency | Evidence today |
|---|---|---|---|
| 1. Embedding decision | Re-run the large benchmark for each candidate on the same corpus; add a real-document set that is de-identified and authorized | CFG-02 approval; authorized data | Ollama `nomic-embed-text` (owner demo choice) beats the hash model: raw hit@1 109 vs 47 of 163 (Phase 3 section 11) |
| 2. Production indexing | Make indexing automatic after processing (FR-066), with queue, retry, state and re-embedding on model change | Worker capacity (Phase 3.1 findings H1 to H4) | **Gap:** the local demo script says nothing else indexes documents; it calls `/rag-index` by hand (`local-stack/demo-share.sh` comment). I did not verify the production worker. |
| 3. Patient-scoped retrieval | Keep per-patient scoping and RLS; test at larger scale; decide on an index (exact versus HNSW) with measurements | None | P5-08 exact-vs-HNSW test on synthetic vectors; 0 cross-patient exposure in 207 questions |
| 4. Real LLM inference | Evaluate candidates with the existing Gemini adapter harness plus privacy review of data handling; keep citations strict | CFG-01; privacy and security review | Adapter exists, off by default; `docs/GEMINI_RAG_EVALUATION.md` |
| 5. Patient and doctor RAG | Same engine, different scope rules | Stage 4 | Both routes exist on synthetic data |
| 6. Report and longitudinal summaries | Extend the lab-test catalogue and document types; keep "not inferred" blocks; no diagnosis | Clinical review of wording | Bounded catalogue; M07 mostly PARTIAL |
| 7. Agentic orchestration | LangGraph workflow stays; add step-level logs and failure handling | None | In use |
| 8. Safety evaluation | Fixed suites: refusal, injection, cross-patient, unsupported numbers, citation exactness; run before any model change | Clinical reviewer for the question set | Large benchmark (207 questions); all four metrics 0 on synthetic runs |
| 9. Performance and reliability | Fix validation timeout (H1), statement timeout (H2), p99 latency (H4); load tests with concurrent uploads and inference | Phase 3.1 | `docs/PRODUCTION_HARDENING_BACKLOG.md` |

## 12. Acceptance criteria (proposed, testable)

| ID | Criterion |
|---|---|
| AC-A1 | A patient can add, edit, delete and list allergies and family history; invalid or oversized input is rejected with a safe error; another patient's data is never returned (tested with two patients). |
| AC-A2 | A doctor with a grant that does not include these flags receives none of them on any route; with the flag, receives read-only entries labelled patient-reported. |
| AC-A3 | Deleting an account erases both record types (erasure test), and every change has an audit row written in the same transaction. |
| AC-S1 | Restricted grant exposes only selected records on file, API, RAG, summary and timeline paths. |
| AC-S2 | Full grant exposes exactly the records eligible at creation; a document uploaded afterwards is not visible to that doctor on any path. |
| AC-S3 | Expired or revoked grants deny every path immediately; OTP, expiry and revoke tests still pass (phase6 27/27 stays green). |
| AC-S4 | The doctor portal shows mode, record count, flags, expiry, remaining time and state, and updates after revocation. |
| AC-G1 | Guardian emails contain no medical content unless an approved architecture exists; a revoked guardian receives nothing queued. |
| AC-R1 | No rule is active without a recorded reviewer approval; admin edit alone cannot activate; ambiguous input yields `indeterminate`. |
| AC-C1 | A confirmed category never changes automatically; with the model off, manual categorization works. |
| AC-W1 | The patient web app completes registration, upload, records, timeline, summaries, ask, sharing, profile on Chrome, Safari and Firefox at 360, 768 and 1440 px, with the approved session design. |
| AC-I1 | A processed document becomes searchable without a manual call; failure shows a state and can be retried. |
| AC-AI1 | Safety suite: 0 cross-patient exposure, 0 injection text shown, 0 unsupported numbers, 0 must-refuse answered, on the approved model, before any model is enabled. |
| AC-X1 | Each new feature has regression tests, an audit check, a privacy check and an accessibility check before its row is marked complete. |

## 13. Proposal-to-SRS-to-PRD-to-implementation traceability matrix

Status words are the tracker's meanings; "Gap" means no approved requirement or no code. State is from tracker rows and the checks named in this document; I did not re-test every row.

| Proposal item | SRS | PRD | Implementation and evidence | Gap or action |
|---|---|---|---|---|
| P-1 Registration, authentication | FR-001, FR-002 | M01 | Implemented; auth tests pass (phase suites) | Real email provider (CFG-04, C8) |
| P-2 Allergies, family history | **none** | **none** | **none** (repo-wide search) | New FR-056 to FR-060 |
| P-3 Upload scanned PDF and images to S3 | FR-004, FR-005, FR-010 | M03 | Backend qualified; validation worker timeout open (H1) | Phase 3.1 |
| P-4 OCR | FR-011 | M05 | Implemented; no real-document quality data | Authorized data set |
| P-5 Extraction and categorization | FR-007, FR-012 | M04, M05 | Patient-chosen categories; limited extraction catalogue | FR-064 suggestions |
| P-6 Hospital and date search | FR-006, FR-009 | M04 | Exact hospital filter; upload-date range; document date (`documents/repository.ts`) | Optional fuzzy hospital search |
| P-7 Timeline | FR-013 | M06 | Implemented | None |
| P-8 Report summaries | FR-015 | M07 | PARTIAL, bounded synthetic | Stage 6 |
| P-9 Longitudinal summaries | FR-016 | M07 | PARTIAL | Stage 6 |
| P-10 RAG for patient and doctor | FR-017 to FR-024 | M08, M12 | Implemented on synthetic evidence; Phase 3 closure | Real model (CFG-01) |
| P-11 Embeddings and vector search | NFR, FR on retrieval | M08 | pgvector, 32-number hash default, Ollama candidate | CFG-02 |
| P-12 Agentic orchestration | FR on orchestration | M08 | LangGraph in use | Step logging |
| P-13 Full and restricted sharing | DEC-10 (restricted only) | M09 | Restricted only (max 20 per grant) | FR-061 to FR-063 |
| P-14 QR and unique link | FR-025 to FR-030 | M09 | Implemented, tested | None |
| P-15 Doctor email OTP | FR-027 and related | M09 | Implemented; provider open | CFG-04 |
| P-16 Doctor sees allergies, family history, status | none | none | Partial status card only | FR-060, FR-063 |
| P-17 Guardian report and summary | FR-031, FR-042 | M10 | Notice only in runtime; P7 summary plus link is synthetic only | Section 7; rows M10-001, -004, -006 to NEEDS_REVERIFICATION (proposed) |
| P-18 Serious-finding alerts | FR-032, DEC-11 | M10 | Demo rule only | Clinical rules; FR-067 |
| P-19 Symptom-based opinion, visit guidance | DEC (symptom guidance) | M08 | Safety notice path | FR-068, clinical review |
| P-20 Mobile and web patient app | FR-034 (mobile only) | M11, no web | Mobile app and web adapter | FR-065, M19 |
| P-21 AWS S3 and deployment | FR-005, NFR | M16 | Owner states AWS live in November 2026; tracker not updated; **not verified** | Reconcile tracker with `R10_AWS_LIVE_VERIFICATION_AND_HANDOVER.md` |
| P-22 Database options | DEC-01 | M14 | PostgreSQL with pgvector | None (D11) |
| P-23 Test or de-identified data | SRS data rule | M15, M18 | Fictional data only | None (D13) |
| P-24 Pakistan healthcare focus | SRS context | context | Not implemented as a feature | Confirm it is context only |
| P-25 Admin panel | SRS v4.0 section 20 | M13 | Implemented, 9 sections | Improve (D12) |
| P-26 No diagnosis or prescribing | DEC, FR | M08 | Safety paths; tested synthetic | Keep |

## 14. Affected modules and dependencies

M02 (profile data), M09 (grant mode and flags), M12 (doctor views), M11 (mobile), new M19 (patient web), M04 and M05 (suggestions), M08 (indexing, symptom guidance, real AI), M10 (guardian), M13 (rule console), M15 (privacy, erasure), M16 (hosting for web), M17 (acceptance).
Dependencies: privacy review (D1, D2, D3), clinical review (D4, D6, D7 taxonomy), security review (web sessions, guardian access), design approval (all clients), Phase 3.1 reliability fixes (before heavy indexing and uploads), CFG-01 and CFG-02 decisions (real AI).

## 15. Remaining implementation tasks (not started)

1. Phase 3.1 reliability hardening (H1 to H5).
2. Backend: migrations 0028+ for allergies, family history, grant mode and flags; routes; audit; erasure; tests.
3. Doctor clinical-context and consent routes; tests for every access path.
4. Automatic indexing worker step.
5. Category suggestion table, routes, tests.
6. Rule-management console and approval flow (backend first).
7. Guardian secure-access design and build, only after approval.
8. Patient web production work: session design, responsive layouts, accessibility, cross-browser tests, hosting.
9. Patient mobile, doctor and admin updates; design system.
10. Real AI qualification: embedding, LLM, safety suite, reliability.
11. Tracker and document reconciliation, AWS evidence reconciliation, end-to-end acceptance.

## 16. Updated prioritized development sequence

| Order | Work | Why first | Blocked on |
|---|---|---|---|
| 1 | **Phase 3.1 reliability hardening** (next task, per owner) | Wrong error on valid uploads and benchmark timeouts affect every later feature | Nothing |
| 2 | Approval round: D0, D1, D2, D5 scope text; privacy questions for D1, D2, D3 | Unblocks building without rework | Supervisor, privacy reviewer |
| 3 | D1 and D2 backend (sharing and profile data) | Core proposal gap, no clinical dependency | Item 2 |
| 4 | Automatic indexing (FR-066) | Real RAG needs it; independent of approvals | Item 1 |
| 5 | Real embedding evaluation | Measurable now with fictional data | CFG-02 sign-off for production |
| 6 | D7 categorization (deterministic first) | Optional AI, safe as suggestions | Taxonomy approval |
| 7 | D4 rule-management tooling | Technical only; rules wait for a clinician | Clinician for content |
| 8 | Frontends: design system, patient web, mobile, doctor, admin, including D1 and D2 screens | Needs backend contracts and design approval | Design approval, web session approval |
| 9 | Guardian secure access | Needs privacy decision | CFG-11 |
| 10 | Real LLM qualification, safety suite, AWS and end-to-end acceptance | Needs provider approvals and real-environment checks | CFG-01, privacy and security review |

**Timeline honesty.** Items 3, 4, 7 and the first part of 1 can be done without outside approvals. Items 8 to 10 depend on approvals and design that I cannot give. I cannot promise the 20 December and 2 January dates for all items; I can only mark which ones do not depend on approvals. Native device testing still has no device or emulator on this machine.

## 17. What this task did not do

No requirement text in the SRS, PRD, CFG register or tracker was edited. No migration, route, screen or test was written. No provider, model, threshold or consent wording was approved. No supervisor approval was claimed.
