# Real AI and automatic indexing: assessment (2026-12-11)

## 1. What exists today (status words: implemented adapter, local path, benchmark, experiment, approved)
| Component | Where | What it really is | Status |
|---|---|---|---|
| Synthetic embeddings (32 numbers, hash based) | `ai-service/rag_service/components.py` | Not semantic. Default. | Implemented, default |
| Ollama embeddings `nomic-embed-text` (768) | `rag_service/ollama_embeddings.py`, backend `embeddingModels` | Real semantic model, loopback only. Chosen by `RAG_EMBEDDING_MODEL` | Implemented adapter, local path. **CFG-02 OWNER_DECIDED only** |
| Gemini answer **selector** | `rag_service/gemini_answers.py`, `RAG_PROVIDER=gemini` + `RAG_GEMINI_APPROVED=true` | Proposes citation ids only. Reply text is never shown. Off by default | Implemented adapter. **Not approved (CFG-01 OPEN).** No real call tested |
| LangChain / LangGraph | `rag_service/workflow.py`, `components.py` | Used for splitting, retrieval and a fixed graph. No LLM is called inside it | Implemented, in production path |
| Answer text | Node builds it from facts | No model writes it | Implemented (deterministic) |
| Summary provider | `summary_service/provider.py` `DeterministicFakeProvider` | Echoes extracted facts | Synthetic by design |
| Local summary model path | `summary_benchmark/ollama_local.py` | Offline benchmark for a local model, synthetic only | Benchmark tooling. No quality claim |
| Offline summary evaluator | `summary_evaluation/` | 42 scenarios, pinned | Valid receipt produced today: 42/42, synthetic only, not clinical validation |
| Retrieval benchmarks | `rag/retrieval-eval.test.ts`, Gemini eval | 207 questions, 1,551 fictional docs | Benchmarks |
| Model activation limits | `entry.py`, `client.ts` | Fail closed without explicit env flags; Gemini needs approval flag, key and model name | In force |
| Grounding verifier (new) | `backend/src/summaries/grounding.ts` | Checks model-written text against cited quotes | New, tested (8/8), **not wired in** |

No real generative model writes any patient-facing text anywhere. Real generation is therefore not "switched off by config"; the adapter for free text does not exist yet and must not be added before CFG-01.

## 2. Automatic indexing: path analysis
| Stage | Automatic? | Evidence |
|---|---|---|
| Upload, validation, private storage | Yes | documents routes, validation worker |
| OCR / text extraction, normalisation | Yes (worker claims jobs) | `production-worker.ts` loop, `processing/worker.ts` |
| Snapshot of extracted text | Yes (taken when needed) | `captureSnapshot` |
| **Chunking, embeddings, vector storage** | **Was manual or lazy.** Only (a) `POST /documents/:id/rag-index` or (b) the first question of a patient, which indexed up to 20 unindexed documents inside the question request and **swallowed errors silently** | `rag/service.ts` `query()`, `routes.ts` |
| Retrieval | Yes, but only sees what was indexed | `repository.retrieve` |
| Stale vectors after re-extraction | Invalidated by `summary_source_current`; re-created only by the lazy path | P5-06 |
| Deleted documents | Excluded from candidates; vectors denied; erased by the erasure functions | P5-05 |
| Indexing status | **None** (no failure visibility) | |

## 3. Independently completed (no approval needed)
- `backend/src/rag/indexer.ts`: bounded automatic indexer. Reuses the existing index path (same authorization, exact-byte checks, replace-in-place so no duplicate vectors, same model key and dimensions as the running AI service). Round-robin across patients, at most N documents per pass, per-document exponential backoff (30 s up to 1 h, in memory), active accounts only. Reports counts only.
- Wired into `production-worker.ts` **behind `RAG_AUTO_INDEX=true`** and a configured `RAG_SERVICE_URL`. Off by default. It calls only the `chunks` operation (local embeddings), never an answer provider.
- Tests IDX-01..IDX-04 in `phase5.test.ts` (run results in the closure report).
- No migration, no change to embedding dimensions or model defaults.
- Safe backfill: the same indexer, run with the flag on, indexes existing documents 3 per pass without touching other data.

## 4. Remaining gaps
**Indexing:** backoff is in memory (lost on restart); no persisted status to show patients ("indexing / ready / failed"). A status table or columns need a new migration (next number 0028) and owner agreement. Not started.

**Real generation (needs CFG-01 first):** a free-text provider adapter; wiring `verifyGrounding` between model and user; refusing to the fixed insufficient text on any verifier failure; real-model evaluation on fictional data; doctor-scope tests for the new path.

**Summaries, documented Phase 4 limits and a safe design for each (no contract change started):**
| Limit | Safe design | Needs |
|---|---|---|
| More than 32 facts | Split the report into parts of at most 32 facts (by byte ranges), summarise each part under the current v1 contract, keep a coverage ledger (every fact id appears in exactly one part), then show parts in order. No model "summary of summaries" without the verifier | A table (or columns) for parts and a new fingerprint; new tests. **Not v1-breaking if parts reuse v1 inputs, but v1 requires source text = whole snapshot, so it needs a contract decision** |
| Histories over 20 reports | Process in pages of 20, chronologically, each page deterministic; timeline merges pages | Manifest storing more than 20 children (schema) |
| Page-level citations | Pages exist in processing results (RAG already verifies pages: P5-09). Summary schema v1 forces `page=null` | **Breaking contract v2**: re-pin schema, evaluator, fixtures, Python and TS validators; migration of stored outputs; owner approval |
| Generic labels read as measurements (e.g. "Report 0") | Require a unit, a reference range, a flag, or a known lab name for a measurement; otherwise skip the line as non-medical | Catalogue change plus pinned-fixture re-check. Not done here to avoid changing evaluated behaviour without sign-off |
