# Phase 8, Task 2: full-sharing scalability (the 100-document limit)

Date 2026-12-12. All numbers are **measured** on one slow laptop (Intel i5-4300U, 2 cores / 4 threads, 7.6 GB RAM, year 2013) with a disposable local PostgreSQL 16 and the synthetic AI service. They are good for **comparing before and after** and for finding the shape of the cost. They are **not** AWS production numbers. Test: `prod8:test` P8-01 to P8-04. Logs: `docs/evidence/PHASE8_prod8_scale_run1_20261212.txt` (before the fix), `PHASE8_prod8_scale_run2_after_0033_20261212.txt` (after), `PHASE8_prod8_run14_20261212.txt` (final, 8/8).

## What the 100-document limit was
Phase 7 refused full sharing above 100 eligible documents, as a guess at a safe size. No one had measured it.

## What was investigated
Patients with 100, 250 and 500 documents (and 1000 and 2000 for headroom), consistency, paging, grant creation time, the access checks, RAG and summaries, revoke, and uploads that happen at the same moment.

## Findings
1. **Creating the grant is cheap.** 80 to 190 ms for 100, 250 and 500 documents. It was 100 separate INSERTs; it is now one bulk INSERT (`sharing/repository.ts`). The grant is created inside one database transaction that holds a lock on the patient row, so the list of documents is a clean snapshot: either all eligible documents are in the grant or the grant does not exist.
2. **The cost was on the doctor side, and it was a real problem.** Every doctor request first works out which documents the doctor may see. That step ran the full security check **once per document** (a database function called 500 times). Measured before the fix, for a 500-record grant: the doctor records list 542 ms, timeline 827 ms, clinical context 886 ms. Even a tiny call such as "clinical context" paid for all 500 records. This was fixed with migration **0033** (`doctor_current_documents`): one statement with exactly the same conditions. Test P8-04 proves the new function returns exactly the same set as the old per-record check after a record is deleted, a patient is suspended and a grant is revoked.
3. **The remaining cost is linear.** After the fix, 500 records: records 125 ms, timeline 171 ms, clinical context 213 ms. Headroom (grants built directly in SQL only to measure): 1000 records 338 / 474 / 536 ms; 2000 records 1144 / 1729 / 1866 ms.
4. **Two paths are still slower and are known limits, not defects:** the doctor *history summary* does two queries for each record (500 records = 1.2 s; 1000 = 2.4 s; 2000 = 5.6 s). A doctor *RAG question* takes 0.35 s at 500, 1.0 s at 1000, 3.5 s at 2000 with the synthetic embedder (a real embedder adds its own time). Fixing the history summary needs a batched query (planned, not done in Phase 8; no safety effect).
5. **Revoke is instant** (about 11 ms at every size): it flips one flag and a version number, and every later request is re-checked against the database.
6. **Nothing is silently omitted.** The test compares three counts for every size: the number of eligible documents, the number recorded on the grant (`eligible_count_at_grant`), and the number of rows stored. All equal. The bulk insert fails the whole request if its row count is not equal to the document count.
7. **Concurrent uploads.** The grant sees every document that was committed before its snapshot statement and none that were committed after. Test P8-02 adds 5 documents at the same moment as a full grant over 40: the grant holds between 40 and 45 documents, it always contains the 40 that existed before, and its stored count equals its recorded count. A second grant made right after covers all 45. A document that arrives after the snapshot is private (P8-01 checks a document added after consent returns 403).
8. **Paging.** A patient (or the app) can list exactly which documents a grant covers with `GET /sharing/grants/:id/documents?limit=&after=` (keyset paging, at most 100 per page, no gaps, no duplicates; tested for 100, 250 and 500). Other patients get 404; doctor tokens get 401; bad queries get 400.
9. **Authorization.** The doctor-side checks are unchanged in meaning: session live, grant live and not revoked, versions equal, patient active and verified, document active and owned by the patient. The same list drives records, view, download, timeline, summaries, history summary and RAG (C7-07 already tests every path; P8-01 repeats the later-upload check at 100, 250, 500).

## Decision (engineering safeguard, not policy)
* **Snapshot-based consent is kept.** Future uploads stay private.
* The safeguard is now **500 documents by default** (`FULL_SHARE_MAX_DOCUMENTS`, hard ceiling 1000), chosen because 500 was tested end to end with every doctor path under a second on a very slow machine, and 1000 was only measured for read paths. Above the limit the request is **refused completely** with `FULL_SHARE_TOO_LARGE`; the patient can choose restricted sharing. There is no unlimited mode.
* **Why not raise it further now:** the history-summary path is N+1, the RAG path with a real embedder is untested above 500, and the privacy reviewer has not confirmed any number. The cap is still a proposal.
* **What would allow more:** (1) batch the history-summary queries; (2) a production-sized test on the real production database host with 1000 and 5000 documents; (3) the privacy reviewer's decision whether "everything" should ever mean more than a few hundred records at once.

## Remaining
Production-size test on the real database host (not possible locally); batched history-summary query; real-embedder RAG timing above 500 records.
