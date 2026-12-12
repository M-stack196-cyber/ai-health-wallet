# Phase 8, Tasks 1 and 3: decisions, amendment text for review, consent wording, frontend contract notes

Written 2026-12-12. Everything here is **PROPOSED**. Nothing in this file is an approval. The SRS v4.0 and PRD v2.0 files were not edited.

## 1. Development planning decisions recorded (Task 1)

The owner has accepted the **product direction** for D1 (allergies and family history), D2 (full and restricted doctor sharing) and D7 (intelligent document categorization). This is a **development planning decision only**. It is **not** supervisor approval and **not** privacy-reviewer approval. Consequences in the repository:

| Item | What the owner decided | What it does NOT mean | Status in the tracker |
|---|---|---|---|
| D1 FR-056 to FR-060 | Build it | Privacy review of the new sensitive data class has not happened | PROPOSED (implemented, tested) |
| D2 FR-059, FR-061 to FR-063 | Build it | Supervisor has not approved the "full" mode wording or scope | PROPOSED (implemented, tested) |
| D7 FR-064 | Build it | Taxonomy (3 categories) not approved by supervisor | PROPOSED (implemented, tested) |
| FR-066 (automatic indexing with state) | Build it | Still needs supervisor sign-off as a new FR | PROPOSED (implemented behind a flag) |

No existing approved requirement was changed. The only "approved" documents are still the SRS and PRD files.

## 2. Exact amendment text for review: FR-064 and FR-066

The text below has two parts for each requirement: **(A)** the wording already proposed on 2026-12-10 in `PROPOSAL_TRACEABILITY_AND_RECONCILIATION.md`, and **(B)** a **revised proposal** that matches what Phase 7 and 8 actually built. The reviewer should approve (B), because (A) does not describe the stale-suggestion protection, the fixed rule method or the extra indexing states.

### FR-064 Document category suggestion

**(A) Proposed 2026-12-10, unchanged:**
"The system may suggest a document category from extracted evidence. A suggestion is shown with its evidence and an uncertainty label. It becomes the document's category only after the patient confirms it. A confirmed value is never changed by the system. Manual categorization always works."

**(B) Revised proposal, for review:**
"FR-064. The system may suggest a category for a processed document, using only the document's own extracted text and a fixed, versioned rule set. A suggestion shall show (a) the suggested category, (b) the exact quoted text that supports it, and (c) an uncertainty label of 'strong' or 'moderate'. When the evidence is missing or conflicting, the system shall say so and shall not suggest. A suggestion shall change the document's category only after the patient accepts it or chooses a different category. A category the patient has confirmed shall never be changed by the system. A decision made on a suggestion that is out of date because the document changed shall be refused. Manual categorization shall always remain available. Suggested categories are limited to the existing taxonomy (lab report, prescription, other medical document). The suggestion shall not use any external service."

Implementation evidence: migration 0031, `backend/src/categorization/`, tests C7-11 (core7). Open for the supervisor: the taxonomy. Not measured: accuracy on real documents.

### FR-066 Automatic indexing with visible state

**(A) Proposed 2026-12-10, unchanged:**
"After a document is processed successfully, the system shall index it for patient questions automatically, with a visible state (pending, indexed, failed) and a retry path."

**(B) Revised proposal, for review:**
"FR-066. After a document has been processed successfully, the system shall index it for patient questions automatically, in the background, without a patient request. The patient shall be able to see the document's indexing state: pending, processing, indexed, retry scheduled, failed, or stale (the index no longer matches the current text). A failed attempt shall be retried automatically with increasing delays, and after repeated failures at a slower fixed interval, without a limit on the number of documents or patients that wait. The state shall survive a restart of the service. Two workers shall never index the same document at the same time, and indexing the same document twice shall not create duplicate search data. A document shall be shown as indexed only when current search data exists for it. Indexing shall use only the patient's own document and shall stop when the document is deleted or the account is restricted. The indexing state shall expose no document text and no error detail to the patient or to an administrator."

Implementation evidence: migration 0030, `rag/index-status.ts`, tests C7-10 and P8-06 (corpus of 60 documents, synthetic and real nomic embeddings). The feature flag `RAG_INDEX_STATUS` is **off** by default.

### Companion proposal: NFR (resource safeguard for full sharing)
"NFR-09 (proposed). A request that would create a grant covering more records than the configured safeguard shall be refused completely with a clear message. The system shall never silently share fewer records than the patient was told would be shared." Current safeguard: 500 records (configurable, ceiling 1000). See `PHASE_8_FULL_SHARING_SCALABILITY.md`.

## 3. Patient-facing consent wording (Task 3)

**Status: PROPOSED. Awaiting privacy review. Not approved. Not final legal text.** Plain English, reading level about grade 8. All screens must show the grant mode, count and expiry again after creation.

### 3.1 Screen: choose how much to share

> **Choose what your doctor can see**
>
> ( ) **Selected records only.** Your doctor can see only the records you pick on the next screen.
>
> ( ) **All my records that exist today.** Your doctor can see every record you have uploaded **up to this moment** (*N* records). Records you upload **later** stay private. They are **not** shared unless you create a new share.

### 3.2 Screen: extra personal information (each is a separate choice, both off by default)

> **Allergies.** Include the allergies you have entered yourself. These are what **you** told us. They have not been checked by a doctor. ( ) Share my allergies
>
> **Family medical history.** Include the family history you have entered yourself. These are what **you** told us. They have not been checked by a doctor. ( ) Share my family history
>
> Your choice here applies to this share only. To change it, make a new share.

### 3.3 Screen: confirm

> **Please check before you share**
> - Who: *doctor email* (the doctor must also enter a one-time code sent to this email)
> - What: *Selected records (N)* **or** *All records that exist today (N)*
> - Allergies: *Included / Not included*   Family history: *Included / Not included*
> - Until: *date and time* (access stops automatically)
>
> You can stop sharing at any time. After you stop, the doctor can no longer open your records in this app.
>
> **Please know:** if the doctor has already downloaded or saved a copy, stopping the share **cannot take that copy back**.
>
> [ Share ]  [ Cancel ]

### 3.4 Shown to the doctor (read-only banner on every record page)

> Shared by the patient. Scope: *Selected records* / *All records that existed on [date]*. *N* records. Allergies: *included/not included*. Family history: *included/not included*. Access ends *[time]* (*H:MM remaining*). Allergies and family history are **patient-reported and not verified**.

### 3.5 Revoke screen

> **Stop sharing with *doctor email*?** The doctor will lose access right away. This cannot undo copies already downloaded. [ Stop sharing ]

### 3.6 Principles the wording must keep (check list for the reviewer)
1. Full covers eligible existing records at the time of consent only. 2. Restricted covers explicitly selected records. 3. Future uploads stay private. 4. Allergies and family history each need their own explicit choice. 5. Access is time-limited and revocable. 6. Revocation cannot retrieve copies already downloaded. 7. The one-time code (OTP) still applies.

Open questions for the privacy reviewer: the default expiry options; whether copies downloaded by the doctor need a stronger notice; whether the patient should be reminded before expiry.

## 4. Frontend integration contracts (no visual redesign)

The complete request and response shapes are in `PHASE_7_API_CONTRACTS.md`. Phase 8 adds or changes:

| Contract | Detail |
|---|---|
| `GET /sharing/grants/:id/documents?limit=1..100&after=<uuid>` (patient token) | Lists the document ids a grant covers. Response: `{success, mode, total, document_ids[], next_after}`. Keyset paging: call again with `after=next_after` until `next_after` is `null`. Other patient's grant: 404. Bad query: 400 `INVALID_SHARE_INPUT`. |
| `POST /sharing/grants` full mode | New cap is the safeguard (default 500). Over it: 400 `FULL_SHARE_TOO_LARGE`; nothing is stored. `grant.document_count` is the exact number shared. |
| `GET /api/v1/health/ready` (no token) | `{success, database, schema, ai}`. 200 when ready, 503 when not. For load balancers only. |

Display rules the frontend must follow: show "patient-reported, not verified" on allergies and family history; never show a category suggestion as final until accepted; show indexing state names in plain words ("Waiting", "Working", "Ready", "Will retry", "Could not index", "Needs refresh"); never show error codes from `indexing-status` (none are returned).
