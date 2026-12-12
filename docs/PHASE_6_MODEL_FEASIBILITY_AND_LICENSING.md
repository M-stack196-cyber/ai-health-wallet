# Phase 6: hardware feasibility, exact model configuration and licensing (2026-12-11)

Development machine only. **It is not production hardware.** Nothing here approves any model (CFG-01, CFG-02, CFG-06, CFG-10 stay open).

## 1. Hardware found
| Item | Value |
|---|---|
| CPU | Intel Core i5-4300U (2013 laptop chip), 2 cores / 4 threads, 1.9 GHz, AVX2 |
| RAM | 7.6 GB total; about 3 to 4 GB available while the desktop and editor run |
| Swap | 8 GB file, 0.5 to 1.9 GB in use during work |
| GPU | None usable. Intel integrated graphics only. Ollama reports `100% CPU` |
| Disk | 457 GB, about 290 GB free |
| Ollama | 0.31.2, local daemon on 127.0.0.1:11434 |
| Other load | The editor and desktop pushed load average above 20 at times, which made model loads very slow |

## 2. Exact local models
| Role | Tag | Digest (sha256) | Params / quant | Size | Licence (as printed by `ollama show --license`) |
|---|---|---|---|---|---|
| Embedding | `nomic-embed-text:latest` | `0a109f422b47e3a30ba2b10eca18548e944e8a23073ee3f3e947efcf3c45e59f` | 137M, F16, 768 dims | 274 MB | Apache-2.0 |
| LLM candidate 1 | `qwen2.5:3b-instruct` | `357c53fb659c5076de1d65ccb0b397446227b71a42be9d1603d46168015c9e4b` | 3.1B, Q4_K_M | 1.9 GB | **Qwen Research License** (non-commercial) |
| LLM candidate 2 | `qwen3:4b` | `359d7dd4bcdab3d86b87d73ac27966f4dbb9f5efdfcc75d34a8764a09474fae7` | 4.0B, Q4_K_M | 2.5 GB | Apache-2.0 |
| (not used) | `deepseek-r1:1.5b` | `e0979632db5a88d1a53884cb2a941772d10ff5d055aabaa6801c4e36f3a6c2d7` | 1.8B, Q4_K_M | 1.1 GB | MIT |

Generation settings used by the adapter (`ai-service/rag_service/ollama_generation.py`): temperature 0, seed 0, context 4096 tokens, at most 450 output tokens, JSON-schema output, thinking switched off, model kept loaded 15 minutes, 110 s request limit, prompt revision 2.

## 3. Feasibility
- A 3 to 4 billion parameter 4-bit model fits in memory next to the embedding model. A larger one would not.
- Warm speed: about 7 tokens per second (qwen2.5:3b, measured with a direct call). Typical answer: about 7 to 15 seconds once the model is loaded.
- **Cold load is the problem on this machine:** 60 s, 161 s and about 300 s were seen when the machine was busy. While a model loads, other Ollama work (the embedding call) can time out and return 503. This is a hardware and contention limit (H1), not a model-quality result.
- The embedding model on this machine indexed 17 fictional documents in 4 to 37 seconds.
- Do not run two LLMs at once on this machine. The evaluation ran one model at a time.
- Production would need a machine sized for the model (RAM, and for acceptable speed a GPU) or a different hosting decision. That sizing is not done and is part of CFG-01.

## 4. Licensing considerations (read the licence text before any decision)
- **qwen2.5:3b-instruct is under the Qwen Research License.** It defines "non-commercial" as research or evaluation only and says commercial users must request a licence from Alibaba Cloud. It also asks for attribution notices and "Built with Qwen" in some cases. It is acceptable for this evaluation. It is **not suitable for a commercial product** without a licence. Whether a final-year project counts as commercial is a question for the owner and supervisor.
- **qwen3:4b is Apache-2.0**: commercial use is allowed with the usual notice and licence-copy duties. This makes it the better production candidate on licence grounds. (I read the licence header printed by Ollama; I did not do a full legal review.)
- nomic-embed-text is Apache-2.0.
- Model licences are one part of the review; training-data questions, medical-use disclaimers and the provider/host terms are separate and not reviewed here.
