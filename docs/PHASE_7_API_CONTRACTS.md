# Phase 7 API contracts (for the frontend team)

All paths start with `/api/v1`. All responses are JSON with `Cache-Control: no-store`. Errors use the existing `{success:false, error:{code,message}}` shape; messages never contain driver text. These are backend contracts only: **no frontend was built or changed in Phase 7.**

Provenance label: every clinical-profile response and the doctor clinical-context response carry `"provenance":"patient_reported_not_verified"`. The UI must show it. Nothing here is a diagnosis.

## 1. Patient clinical profile (patient token only)

Doctor and admin tokens get 401 on these routes.

| Method and path | Body | Success | Errors |
|---|---|---|---|
| `GET /patients/me/allergies` | none | 200 `{allergies:[...]}` | 401 |
| `POST /patients/me/allergies` | allergen, category, reaction?, severity?, status?, onset_date?, notes? | 201 `{allergy}` | 400 `INVALID_CLINICAL_INPUT`, 409 `CLINICAL_DUPLICATE`, 409 `CLINICAL_LIMIT` (100 per patient) |
| `PATCH /patients/me/allergies/:id` | any of the same fields | 200 `{allergy}` | 400, 404, 409 |
| `DELETE /patients/me/allergies/:id` | none | 200 `{success:true,deleted:true}` | 404 |
| `GET/POST /patients/me/family-history`, `PATCH/DELETE /patients/me/family-history/:id` | relative, condition, age_at_onset?, notes? | `{family_history}` / `{family_history_entry}` | same codes |

Allowed values (explicit lists): allergy category `medication|food|environmental|other`; severity `mild|moderate|severe|unknown`; status `active|inactive|unknown`; relative `mother|father|sister|brother|maternal_grandmother|maternal_grandfather|paternal_grandmother|paternal_grandfather|aunt|uncle|child|other`; age at onset 0 to 120. No family-member names or contact details are accepted. Unknown fields are rejected.

## 2. Create a doctor share (patient token)

`POST /sharing/grants` (existing route; new optional fields)

```json
{ "share_type": "unique_link", "doctor_email": "doctor@example.invalid",
  "mode": "restricted",              // or "full"; default "restricted"
  "document_ids": ["<uuid>"],        // required for restricted; NOT allowed for full
  "include_allergies": false,        // default false
  "include_family_history": false }  // default false
```

- Restricted: only the listed documents. Full: every eligible document **at the moment of creation**, stored as a fixed list. Later uploads are not shared.
- Full with more than 100 eligible documents: 400 `FULL_SHARE_TOO_LARGE` (engineering safety cap; policy not approved).
- The scope (mode, list, flags) cannot be changed after creation; the database refuses it (`GRANT_SCOPE_IMMUTABLE`). To change scope: revoke and create a new grant.
- `GET /sharing/grants` returns for each grant: `mode`, `include_allergies`, `include_family_history`, and the existing fields.
- The doctor still needs the one-time code (OTP) as before.

## 3. Doctor clinical context (doctor share session)

`GET /doctor/clinical-context` (doctor session token; no query, no body)

```json
{ "success": true, "provenance": "patient_reported_not_verified",
  "consent": { "mode": "full", "record_count": 7, "include_allergies": true, "include_family_history": false,
               "expires_at": "…", "seconds_remaining": 1234, "state": "active" },
  "allergies": { "shared": true, "items": [ … ] },
  "family_history": { "shared": false } }
```

Revoked, expired, deleted or suspended: 401/403 like the other doctor routes, with no data. When a flag is false the entries are not returned at all. Each successful call writes a `clinical_context` event to the share audit. Records, summaries, timeline, history summary, RAG and original-file routes are unchanged and use the same per-grant document list.

## 4. Indexing status (patient token)

`GET /documents/:id/indexing-status` → `{success:true, indexing:{state, indexed_at}}`
`state` is one of `pending`, `processing`, `indexed`, `retry_scheduled`, `failed`, `stale`. No error text, no counters. If the database has no ledger table (migration 0030 absent) the route answers from real embeddings only.

## 5. Category suggestion (patient token)

| Call | Meaning |
|---|---|
| `GET /documents/:id/category-suggestion` | Latest suggestion or `null` |
| `POST /documents/:id/category-suggestion` (empty `{}` body) | Make a suggestion from the extracted text. Returns `{suggestion, reason}`. `suggestion` is `null` with `reason` `not_enough_evidence` or `conflicting_evidence` when the rules are not sure. |
| `POST /documents/:id/category-suggestion/decision` | `{suggestion_id, decision:"accept"}` or `{…, decision:"reject"}` or `{…, decision:"correct", category:"lab_report"|"prescription"|"other_medical_document"}` → `{suggestion, category}` |

A suggestion shows `suggested_category`, `uncertainty` (`strong` or `moderate`), and an exact `evidence` quote with offsets. The document category changes **only** on accept or correct. If the document changed after the suggestion, the decision gets 409 `SUGGESTION_STALE`. The manual category choice always remains available and an existing confirmed category is never overwritten by a suggestion.

## 6. Admin status views (admin token, read-only, metadata only)

Permissions: `admin.indexing.read`, `admin.summary_jobs.read`.

`GET /admin/status/indexing`, `/indexing/:id`, `/indexing/summary`; `GET /admin/status/summary-jobs`, `/summary-jobs/:id`, `/summary-jobs/summary`. They show ids, state, counters, fixed error codes and times. They never show document names, text, summaries, or inputs. Reads are written to the admin audit log. Patient and doctor tokens get 401; any non-GET method gets 404.
