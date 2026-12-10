# Local embeddings for document search (Phase C5, step 1)

Date: 2026-12-05. Rows: M08-004, M08-010 (search part). Config: CFG-02. Step 2 (the summary and Q&A model, CFG-01) is **not started**.

**This is not an approved selection.** The owner chose a local Ollama model for the demo. CFG-02 stays open, and CFG-10 (numeric quality targets) stays open.

## Values the owner chose (2026-12-05)

| Question | Choice |
| --- | --- |
| Embedding approach | A local open model, run by Ollama on the same computer: `nomic-embed-text` (768 numbers per vector) |
| Default | The old fake 32-number embedding stays the default. The real one must be asked for by name. |
| Data | Synthetic only. Nothing leaves the computer. |

## What was built

- **Python adapter** `ai-service/rag_service/ollama_embeddings.py`. It talks only to `127.0.0.1:11434`, only to `/api/embed`. No proxy, no redirect, no key, no SDK. It reads Ollama's chunked replies with size limits. Every reply is checked (model name, count, 768 numbers, finite, not all zero) and scaled to length 1. A failure carries no server text.
- **Service wiring** (`rag_service/app.py`, `components.py`, `entry.py`). The chunk splitter was separated from the embedding step. With no setting, the service behaves exactly as before.
- **Backend** (`backend/src/rag/client.ts`, `repository.ts`, `service.ts`). The model is now a named setting (`RAG_EMBEDDING_MODEL`), not a hard-coded `32`. The vector size, the stored model name and the checks on replies all come from that model. Unknown names (including `__proto__`) are refused.
- **Migration 0027** registers `ollama-nomic-embed-text-768-v1` as a `candidate`. The database allows no other approval state. No table was changed, and nothing is re-indexed: a document is re-embedded under the active model the next time it is asked about, and keeps one model at a time.
- **Longer wait only for the real model.** The real model really computes, so the Python service waits up to 70 seconds and the backend up to 75 seconds. The fake one keeps 5 and 10 seconds.

## How the owner turns it on

Names only, no values. Ollama must be running with `nomic-embed-text` pulled.

- AI service: `RAG_EMBEDDING_MODEL=ollama-nomic-embed-text-768-v1`
- Backend: the same `RAG_EMBEDDING_MODEL=ollama-nomic-embed-text-768-v1`. Both sides must match, or the backend refuses the reply.

Leave it unset to keep the fake embedding.

## Evidence

- `ai-service/tests_rag/test_ollama_embeddings.py`: 8 new tests against a fake daemon on loopback (prefixes, path, normalising, redirects, errors, wrong size, zero vector, huge reply, silence, proxy, service wiring, default stays synthetic).
- `backend/src/rag/embedding-model.test.ts` (`npm run c5:test`): C5-01 to C5-06 (registry row, model by name, 768-number storage and a cited answer, patient isolation, switching models, refusals).
- Benchmark: `ai-service/tools/embedding_benchmark.py`.

### Synthetic benchmark (2026-12-05, this computer, Ollama 0.31.2)

12 invented documents, 24 invented questions (12 reuse a word from the document, 12 are paraphrases). A document's score is its best chunk. The two columns use the same questions.

| | synthetic-hash-32-v1 | ollama nomic-embed-text 768 |
| --- | --- | --- |
| Right document ranked first (hit@1), all 24 | 0.292 | 1.000 |
| Right document in top 3 (hit@3), all 24 | 0.625 | 1.000 |
| Mean reciprocal rank, all 24 | 0.486 | 1.000 |
| hit@1, shared-word questions (12) | 0.333 | 1.000 |
| hit@1, paraphrase questions (12) | 0.250 | 1.000 |
| Embedding all 12 chunks | 0.001 s | 3.2 s (model warm-up 0.64 s first) |
| One question, median / max | under 1 ms | 125 ms / 150 ms |

A real run of the Python service with the real model returned 5 chunks of 768 numbers for a long synthetic text in 2.4 s, and a question vector in 0.13 s.

**How to read this honestly:**
- The set is tiny and easy: each document is one chunk and the 12 documents are about different things. A score of 1.000 here means the real model does not fail this easy test. It does **not** show it will find the right passage in real records with many similar reports.
- With 24 questions, one question moves hit@1 by 0.04. Do not read small differences.
- The fake embedding scores low because it only counts words in 32 buckets, so common words like "what" and "my" dominate.
- No numeric target exists (CFG-10), so none of this is called pass or fail.

## What is not done

- **Not tested with real documents.** Real-document retrieval quality is for phase C11.
- **Not tested with many similar documents,** long reports, other languages, or scanned (OCR) text.
- **No approval.** CFG-02 needs an owner or reviewer decision on the model and a benchmark on representative data. The model licence and its exact revision were not reviewed here.
- **No approximate index.** Search is an exact scan per patient, as before. Its speed with 768 numbers on a large collection was not measured.
- **The backend test uses a stand-in.** `embedding-model.test.ts` repeats the fake 32-number vector 24 times to make a 768-number vector, so it proves the plumbing (registry, sizes, switching, refusals), not retrieval quality. Retrieval quality comes only from the benchmark above. A full end-to-end run of backend + Python service + real Ollama together was **not** run.
- **Step 2 (summary and Q&A model, CFG-01)** is not started.
