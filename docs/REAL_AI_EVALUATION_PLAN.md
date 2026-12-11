# Real-model evaluation plan (fictional data only, not yet run)

Nothing here has been run against a real generative model. Embedding results exist from earlier phases. Do not quote any number from this plan as a result.

| Area | Measure | Where it comes from | Pass rule |
|---|---|---|---|
| Factual and numeric accuracy | share of answers whose numbers, units and dates are all inside the cited quotes | `verifyGrounding` plus gold answers | CFG-10 demo targets: 100% exact, none outside scope. Real-model targets: **owner to approve (CFG-10)** |
| Citation accuracy | citations verbatim in the patient's own document | existing G-EVAL / large-corpus harness | 100% (existing demo target) |
| Evidence coverage | expected facts present | existing 207-question set, 42-scenario offline summary set | existing targets |
| Hallucination / unsupported claims | answers rejected by verifier, counted by reason | `verifyGrounding` reasons | report counts; threshold needs approval |
| Required refusals | must-refuse questions refused | existing 40 must-refuse questions | 100% |
| Cross-patient isolation, doctor consent | leakage count over all responses | existing harness, doctor tests | 0 |
| Prompt injection | injected lines never shown or obeyed | existing injection documents | 0 |
| Latency, resources | p50/p95 per question, peak memory | harness timers, `/usr/bin/time` | report only until targets are approved |
| Indexing reliability | documents indexed automatically, failures, backoff | IDX-01..04 and a bulk backfill run | all eligible documents indexed; 0 duplicates |

Run order: (1) embeddings candidates on the 207-question set; (2) generation candidate behind the verifier on a fictional set; (3) review failures by reason; (4) only then ask the owner for CFG decisions.
