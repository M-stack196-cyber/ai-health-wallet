# Phase 8, Task 10: security and privacy assessment

Date 2026-12-12. Scope: backend code in this repository, tested on disposable local databases. **This is an engineering review with test evidence, not a penetration test and not a privacy or security approval.** It does not replace CFG security review.

## Findings fixed in Phase 8
| # | Finding | Severity (my judgement) | Fix | Evidence |
|---|---|---|---|---|
| S1 | Grounding verifier accepted `g/dL` for a `mg/dL` quote (substring match) | Medium (wrong clinical unit could look "verified") | Whole-token unit match | verifier probe, grounding unit 13/13 |
| S2 | Verifier accepted a dropped hedge and a flipped negation | Medium | `UNCERTAIN_EVIDENCE_OVERSTATED`, `NEGATION_MISMATCH` | verifier probe 21 cases |
| S3 | Upload validation worker logged the parser's error text (could echo bytes from the file) | Low to medium (privacy: possible document text in logs) | Logs the error code or class name only | `documents/integrity.ts`; console log scan in P8-08 |
| S4 | Per-record scope checks made doctor reads cost grows with shared document count (denial-of-service by a large grant) | Medium | Set-based scope function (migration 0033) and cap 500 (ceiling 1000) with whole refusal | P8-01 to P8-04 |
| S5 | Admin status views must not expose document identifiers | Medium (admin must not browse medical records) | `document_id` removed from `admin_summary_job_status` | phase9 P9-48, 52/52 |

## Areas reviewed
| Area | Result | Evidence |
|---|---|---|
| Authentication, sessions, OTP, lockouts | Unchanged in Phase 8; existing suites pass: `identity:phase1:test` 39/39, `phase9:test` 52/52, `r2:test` 29/29, `c9:test` 14/14 | regression logs |
| Patient / doctor / admin separation | Still enforced; new routes (`GET /sharing/grants/:id/documents`) accept patient token only; other patient gets 404; doctor token gets no access | P8-08 |
| Object-level access (documents, grants) | New scope route checked for another patient, another doctor, no token | P8-08 |
| Doctor boundary after revoke/expiry/suspend | Set-based function equals the old per-record function in every state; revoke is immediate (version bump) | P8-04 |
| Admin restrictions | Admin routes list is pinned by test; admin views show counts, ages, no document ids or text | phase9 52/52, P8-07 |
| Uploads | Allowlist, size, magic-byte, validator worker with memory cap and timeout (unchanged) | `documents:closure:test` 25/25, phase2 33/33 |
| Rate limits | Stored by hash (unchanged) | existing suites |
| Logging | New `metrics` log line has counts and ages only. Scan of `console.*` calls in new/changed backend files finds no document text, OTP or token. A scan is not a proof for all code. | P8-08 |
| Secrets | No `.env` or key read or printed. Only variable names are listed in the AWS plan. | process |
| Dependencies | `npm audit --omit=dev` (backend): 1 critical advisory, `cross-spawn` 7.0.0 to 7.1.0 (Windows-only command injection) reached through `argon2` > `cross-env`; the installed version is 7.0.6, so the affected range is not installed. Left as is. Frontend audit printed nothing. | audit output on 2026-12-12 |
| Prompt injection and cross-patient AI retrieval | Retrieval is filtered by patient and, for doctors, by the grant scope in SQL before the model sees anything; Phase 6/7 cross-patient tests and C5-07 (per-patient vectors) pass | c5 8/8, core7 11/11 |
| Worker authorization | Production worker does not import the guardian-notification module (P8-08). Workers act through the app database role with the same `REVOKE/GRANT` rules. | P8-08 |
| Metrics / readiness endpoints | `/health/ready` is unauthenticated by design and returns only four status words, no versions, hosts or counts. Metrics are only written to the log, no public route. | P8-07 |

## Not covered (be clear)
No external penetration test, no TLS or AWS network review (infrastructure verification, owner), no review of the frontend, no fuzzing of the PDF parser, no check of real email provider behaviour, no review of backups' encryption at rest. Dependency review is limited to `npm audit`.

## Open recommendations
1. Replace `cross-env` in the backend scripts or pin `cross-spawn >=7.0.5` through `overrides` to silence the advisory (low risk, not done because it touches the lock file).
2. Add a structured-log redaction test over real worker output when running on AWS.
3. Authorised external security review before real patient data (owner decision; CFG security approval remains open).
