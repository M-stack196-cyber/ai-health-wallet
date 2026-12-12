import { Worker } from "node:worker_threads";
import type { DocumentConfig } from "../config/documents.js";
import type { ParsedDocument } from "./multipart.js";
import { ApiError } from "../http/errors.js";

function debugCause(cause: string): void {
  console.warn(`document-validation-failed cause=${cause}`);
}

// The validator could not give a verdict (timeout, worker crash). This says nothing about the file,
// so it is a retryable 503 and never the "malformed content" 422.
export class ValidationUnavailableError extends ApiError {
  constructor(readonly cause_tag: string) {
    super(503, "DOCUMENT_VALIDATION_UNAVAILABLE", "Document checking is temporarily unavailable. Your file was not rejected. Try again shortly.");
  }
}

export async function verifyIntegrity(upload: Pick<ParsedDocument, "path" | "type">, config: DocumentConfig, signal: AbortSignal, options: { timeoutMs?: number } = {}): Promise<void> {
  if (signal.aborted) throw new ApiError(400, "UPLOAD_INTERRUPTED", "Document upload was interrupted.");
  const started = performance.now();
  const url = new URL(import.meta.url.endsWith(".ts") ? "./validation-worker.ts" : "./validation-worker.js", import.meta.url);
  const worker = new Worker(url, {
    execArgv: [],
    workerData: {
      path: upload.path,
      type: upload.type,
      maxImagePixels: config.maxImagePixels,
      maxPdfPages: config.maxPdfPages,
    },
    resourceLimits: { maxOldGenerationSizeMb: 512, maxYoungGenerationSizeMb: 64 },
    stdout: true,
    stderr: true,
  });
  worker.stdout.resume();
  worker.stderr.on("data", (chunk) => {
    const line = String(chunk).trim();
    if (line.startsWith("[validation-worker]")) console.warn(line);
  });
  let timer: ReturnType<typeof setTimeout> | undefined;
  let abort: (() => void) | undefined;
  try {
    let cause = "worker_rejected";
    let settled = false;
    const fail = (why: string, resolve: (v: boolean) => void) => {
      if (!settled) { settled = true; cause = why; }
      resolve(false);
    };
    const timeoutMs = options.timeoutMs ?? Math.max(config.validationTimeoutMs, 15000); // options is for tests only
    const valid = await new Promise<boolean>((resolve) => {
      timer = setTimeout(() => fail("timeout", resolve), timeoutMs);
      abort = () => fail("aborted", resolve);
      signal.addEventListener("abort", abort, { once: true });
      worker.once("message", (value) => { settled = true; resolve(value === true); });
      worker.once("error", (err) => { console.warn("[validation-worker-error]", (err as {code?: string})?.code ?? (err instanceof Error ? err.name : "unknown"));/* code or class name only: a parser message can quote file content */ fail((err as {code?: string})?.code === "ERR_WORKER_OUT_OF_MEMORY" ? "worker_oom" : "worker_error", resolve); });
      worker.once("exit", (code) => fail(`worker_exit_${code}`, resolve));
    });
    // Duration and outcome only: no file name, path or content.
    console.info(`document-validation duration_ms=${Math.round(performance.now() - started)} outcome=${valid && !signal.aborted ? "valid" : cause}`);
    if (!valid || signal.aborted) {
      debugCause(cause);
      if (signal.aborted) throw new ApiError(400, "UPLOAD_INTERRUPTED", "Document upload was interrupted.");
      if (cause === "timeout" || cause === "worker_error" || /^worker_exit_/.test(cause)) throw new ValidationUnavailableError(cause);
      throw new ApiError(422, "INVALID_DOCUMENT_CONTENT", "Document content is malformed, unsupported or exceeds validation limits.");
    }
  } finally {
    if (timer) clearTimeout(timer);
    if (abort) signal.removeEventListener("abort", abort);
    await worker.terminate();
  }
}
