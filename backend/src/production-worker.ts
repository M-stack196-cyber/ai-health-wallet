import pg from "pg";
import "./config/env.js";
import { getDatabaseConfig } from "./config/env.js";
import { getDocumentConfig } from "./config/documents.js";
import { getProcessingConfig, getRetrievalConfig } from "./processing/config.js";
import { createS3Storage } from "./documents/storage.js";
import { createProcessingRepository } from "./processing/repository.js";
import { createProcessingService } from "./processing/service.js";
import { createProcessingWorker } from "./processing/worker.js";
import { createOriginalAccess } from "./processing/retrieval.js";
import { createPythonOcrProcessor } from "./processing/python-processor.js";
import { createOfflineSummaryRuntime } from "./summaries/offline-runtime.js";
import { configuredSecurityEmail, securityEmailConfig, securityEmailProvider } from "./auth/security-email.js";
import { createDigestService } from "./digests/service.js";
import { createErasureService } from "./deletion/erasure.js";
import { ragClientFromEnvironment } from "./rag/client.js";
import { createRagIndexer } from "./rag/indexer.js";
import { collectQueueMetrics, metricsAlerts } from "./ops/metrics.js";

const documents = getDocumentConfig();
if (!documents.storage) throw new Error("S3 document storage configuration is required for production worker.");
const storage = createS3Storage(documents.storage);
const pool = new pg.Pool({ ...getDatabaseConfig(), max: 4, connectionTimeoutMillis: 3000 });
const lifecycle = getProcessingConfig();
const service = createProcessingService(createProcessingRepository(pool, lifecycle));
const originals = createOriginalAccess(
  service,
  { bucket: storage.bucket, prefix: storage.prefix, readOriginal: storage.readOriginal },
  documents,
  getRetrievalConfig(),
);
const worker = createProcessingWorker(service, lifecycle, createPythonOcrProcessor(), originals);
const mail = configuredSecurityEmail(pool);
const mailConfig = securityEmailConfig(process.env);
const digests = createDigestService(pool as never, mailConfig ? { provider: securityEmailProvider(mailConfig), from: mailConfig.from } : undefined);
// Does nothing until the database owner switches the owner-decided demo erasure policy on (migration 0024).
const erasure = createErasureService(pool as never, storage);

// Automatic indexing after extraction. Off unless the AI service is configured, so the worker never starts a model by itself.
const ragClient = ragClientFromEnvironment();
const indexer = ragClient && process.env.RAG_AUTO_INDEX === "true" ? createRagIndexer(pool as never, ragClient, { persistStatus: process.env.RAG_INDEX_STATUS === "true" }) : null;
let lastIndexAt = 0;

const stop = new AbortController();
for (const signal of ["SIGINT", "SIGTERM"] as const) process.once(signal, () => stop.abort());
const event = (name: string, extra: Record<string, unknown> = {}) =>
  console.log(JSON.stringify({ service: "hw-prod-worker", event: name, ...extra }));
event("started", { bucket: storage.bucket, region: documents.storage.region });

async function summaries(): Promise<void> {
  const patients = (
    await pool.query<{ patient_id: string }>(
      "SELECT DISTINCT patient_id FROM public.medical_summary_jobs WHERE state IN ('pending','retry_wait')",
    )
  ).rows;
  for (const { patient_id } of patients) {
    const runtime = createOfflineSummaryRuntime(pool as never, patient_id, process.env);
    for (let i = 0; i < 5; i++) {
      if ((await runtime.executor.runOnce()) !== "completed") break;
      event("summary-completed", { patient_id });
    }
  }
}

async function erase(): Promise<void> {
  const report = await erasure.runOnce(10);
  if (report.accounts || report.documents || report.failed) {
    event("erasure", { accounts: report.accounts, documents: report.documents, failed: report.failed });
  }
}

let lastMetricsAt = 0;
while (!stop.signal.aborted) {
  try {
    if (mail) await mail.drain(10);
    await digests.runDue(10);
    await digests.drain(10);
    for (let i = 0; i < 5; i++) {
      const result = await worker.runOnce(stop.signal);
      if (result === "idle" || result === "unavailable" || result === "disabled") break;
      event("document-" + result);
    }
    await summaries();
    if (indexer && Date.now() - lastIndexAt >= 10_000) {
      lastIndexAt = Date.now();
      const r = await indexer.runOnce(stop.signal);
      if (r.indexed || r.failed) event("rag-indexing", { ...r });
    }
    await erase();
    if (Date.now() - lastMetricsAt >= 60_000) {
      lastMetricsAt = Date.now();
      const m = await collectQueueMetrics(pool as never);
      event("metrics", { queues: m, alerts: metricsAlerts(m) });
    }
  } catch (err) {
    event("loop-error", { message: err instanceof Error ? err.message : "unknown" });
  }
  await new Promise((resolve) => setTimeout(resolve, 2000));
}

await pool.end();
event("stopped");
