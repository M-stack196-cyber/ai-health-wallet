# Cross-service contract catalogue (Node backend to Python services)

Phase C3, 2026-12-04. Rows: M14-004, M14-005, M14-007, M14-008.
This lists what the code does today. It was read from the code, not from a design wish. `backend/src/r9/traceability.test.ts` (test C3-01) checks that each path and version below still appears in both the Node client and the Python service, so this page cannot quietly drift.

Rules that hold for all three services (checked in the code named below):
- Only the Node backend calls them. Each service listens on a loopback address only (`127.0.0.1` or `[::1]`). The Node client refuses any other host, query string, user name or fragment.
- Every call carries `Authorization: Bearer <service token>`. The service compares the hash of it in constant time and answers 401 if it is wrong. A patient, doctor or admin token is never sent to a service.
- Every reply sets `Cache-Control: no-store`. Every request has a size limit, a time limit and a "busy" answer when the service is already working.
- The services hold no database and no patient credentials. They get only the data needed for one call.
- Today all three run in synthetic or deterministic mode. No real AI provider is called (CFG-01, CFG-02 are open).

## The three contracts

| Service | Endpoint | Node caller | Python handler | Version | Who owns the data in the call |
| --- | --- | --- | --- | --- | --- |
| OCR / document extraction | `POST /v1/extractions` (also `GET /health`, `GET /ready`) | `backend/src/processing/python-processor.ts` | `ai-service/ocr_service/app.py` | `schema_version: 2` | `patient_id`, `document_id`, `job_id` (equal to `document_id`), `attempt` (1 to 5), `fence_token` |
| Report summary | `POST /internal/v1/report-summaries:generate` | `backend/src/summaries/client.ts`, `http-transport.ts` | `ai-service/summary_service/app.py`, `protocol.py` | header `x-summary-protocol-version: 2`, body `schema_version: 1` | headers `x-summary-request-id`, `x-summary-source-ref`, `x-summary-scope-token`, `x-summary-input-sha256`, `x-summary-attempt-id` |
| RAG (chunks, embedding, answers) | `POST /internal/v1/rag/chunks`, `/embedding`, `/answers` (also `GET /health`) | `backend/src/rag/client.ts`, `backend/src/rag/service.ts` | `ai-service/rag_service/app.py`, `workflow.py` | `schema_version: 1` | `request_id`, `allowed_document_ids` (at most 20), `context_sha256` |

## What each request and reply must carry

**OCR.** Request keys are exactly: `schema_version, request_id, patient_id, document_id, job_id, attempt, fence_token, media_type, source_sha256, content_base64, mode`. Media type is PDF, JPEG or PNG. The service re-computes the SHA-256 of the file and refuses a mismatch. The Node side then checks that the reply repeats `request_id`, `patient_id`, `document_id`, `job_id`, `attempt` and `fence_token` unchanged, and rejects anything else. So a reply for the wrong patient, document or attempt cannot be saved.

**Summary.** The Node client signs the call with the input hash and a scope token. The service answers with a recipe (`input_sha256`, pipeline, prompt hash, provider, model id and revision). Node rejects a reply whose protocol version or recipe does not match.

**RAG.** The `answers` call sends the context as one string plus its SHA-256. The service recomputes the hash and refuses a mismatch. It answers `403 OUT_OF_SCOPE` if a cited source is not in `allowed_document_ids`. Node checks that the reply repeats `request_id` and that the embedding model key is the expected one.

## How each requirement is met today

| Row | Requirement in short | What the code does | Evidence | Gap |
| --- | --- | --- | --- | --- |
| M14-004 | Python exposes OCR and AI contracts to the app layer | The three contracts above, versioned and strict (unknown keys are refused) | `phase3:test`, `phase4:test` (Python/TypeScript schema agreement), `phase5:test`; C3-01 | Real AI provider contract does not exist yet (CFG-01) |
| M14-005 | Every record, derived result and event resolves to one patient owner | Owner ids travel in every OCR call and are checked on the way back; RAG is limited to the allowed document list; C2-02 proves a doctor with a valid session for patient A gets nothing of patient B | `phase3:test`, `phase5:test`, `phase6:test` (C2-02) | Deletion, guardian and admin entities are not all covered; deletion is still planned (C6) |
| M14-007 | Contracts carry stable ownership and source ids | Ids, hashes and fence tokens in the table above | C3-01 and the suites above | Citations to the original page and line exist for lab values only; broader report types are C4 |
| M14-008 | State changes are truthful and safe under concurrency | Processing and summary jobs use leases and fence tokens (a stale worker's reply is refused); sharing sessions are rechecked on every request | `phase3:test`, `phase4:test`, `phase6:test` | Guardian delivery and deletion state changes are not fully proven (guardian is C9, deletion is C6) |

None of these rows changes status in C3. They stay PARTIAL because the gaps in the last column are real.
