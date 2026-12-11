# AI provider decision preparation (2026-12-11)

Status: **preparation only. CFG-01, CFG-02 and CFG-10 are NOT approved by this document.** No hosted provider was enabled and no patient data was sent anywhere. Statements about outside products are general and must be checked against the provider's current written terms before any decision (I did not browse the web for this document).

## 1. Facts about this repository and machine
- Machine: 4 CPU cores, 7.6 GB RAM (about 3 GB free while other work runs), no GPU. Models installed in Ollama: `deepseek-r1:1.5b`, `nomic-embed-text`.
- Embeddings today: default synthetic hash (32 numbers, not semantic); owner-decided local `nomic-embed-text` (768 numbers), registered as `candidate`. Benchmarked on 207 questions over 1,551 fictional documents.
- Answers today: wording is **built from retrieved facts, not written by a model**. Gemini (if the owner turns it on) only proposes which citation ids to show, and any difference from the expected list is refused. Summaries: same idea (fake provider echoes extracted facts).
- AWS deployment: the owner reports it is live (project memory). Not touched in this work.

## 2. Options
| | Local open-source (Ollama on own server) | Hosted API (Gemini or similar) | Hybrid (recommended shape) |
|---|---|---|---|
| Patient data privacy | Text never leaves our machine | Text goes to a third party. Needs data-processing terms, retention and region reviewed | Embeddings and extraction local; only evidence-sized snippets, and only if approved, go to a model |
| Retention | Ours | Provider's policy; must be zero or short and in writing | Same as the chosen model host |
| Grounding quality | Small models (about 1-4B) follow strict "quote only" rules less reliably | Larger models follow instructions better, but can still add claims | Quality comes from our verifier, not from trusting the model |
| Hallucination risk | Higher for small models | Lower, not zero | Contained: every sentence must pass `verifyGrounding` (exact numbers, units, dates, citations; no advice) or it is replaced by the fixed insufficient-evidence text |
| Context window | Small models: short; 7.6 GB RAM limits it further | Large | Use short, per-fact evidence either way |
| Hardware | CPU only here: slow. A real service needs more RAM and ideally a GPU | None on our side | Local small servers for embeddings; model host elsewhere |
| Latency | Not measured for text generation on this CPU; expect it to be slow without a GPU | Usually seconds, network dependent | Depends on host |
| Scale | One machine, one request at a time (the AI service already returns BUSY when busy) | Provider scales; cost grows with use | Embeddings local; generation scales with the host |
| Cost | Hardware and operation. No per-call fee. I have no price figures to quote | Per-use fees. I did not look up current prices | Mixed |
| Deployment difficulty | Medium: model files, memory, health checks | Low technically, high on paperwork | Medium |
| Fits existing code | Embeddings: already integrated. Generation adapter: not yet | Gemini selector adapter exists (off by default); free-text generation adapter does not | Verifier is now in place (`summaries/grounding.ts`) |

## 3. Recommended candidates for evaluation (not approvals)
1. **Embedding:** keep `nomic-embed-text` (768) as the candidate. It is local, already integrated and benchmarked. Optionally compare one stronger local embedder later (for example a larger general embedding model available through Ollama) on the same 207-question set. Changing the model or dimensions needs a new `rag_embedding_models` row, full re-indexing and CFG-02 approval. Nothing was changed.
2. **Local LLM to test for quality, fictional data only:** a 3-4 billion parameter instruction-tuned model (for example one of the small instruct models available through Ollama) that fits in about 3-4 GB of memory. `deepseek-r1:1.5b` is a small reasoning-style model that prints its thinking; it is a poor fit for strict quote-only output. Choosing the exact model is an owner decision.
3. **Hosted LLM to assess on paper (no calls):** prefer a host inside the same cloud account and region as the product (for example a managed model service on AWS), because patient text would not need to cross to a new third party. This is a hypothesis to check against that service's terms, not a fact established here.

## 4. Decisions the owner must make (nothing below is done)
| ID | Decision needed | Current state | Needed from owner |
|---|---|---|---|
| CFG-01 | Hosted or local LLM provider, exact model, data handling, region | OPEN. Gemini adapter exists, off unless `RAG_GEMINI_APPROVED=true` | Choose provider and model; sign off the data-handling terms; privacy/security review |
| CFG-02 | Embedding model, size, index | OWNER_DECIDED (nomic-embed-text 768, `candidate`) | Approve it for real data, or choose another; approve re-indexing plan |
| CFG-10 | Quality targets for RAG and summaries | OWNER_DECIDED demo targets only | Approve targets for a real model: factual consistency, numeric accuracy, citation accuracy, refusals, latency, and who reviews gold answers |
| CFG-06 (related) | Clinical approval of wording and severity rules | not given | Qualified clinical approver |
| Privacy | Whether any record text may leave the server | no | Written decision |

## 5. What would prove a candidate is good enough (evaluation plan)
Run `docs/REAL_AI_EVALUATION_PLAN.md` on fictional data only, in an isolated environment, with `verifyGrounding` between the model and the user.
