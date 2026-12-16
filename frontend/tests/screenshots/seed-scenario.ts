// Sprint 1.1: creates ONE fictional patient on the LOCAL synthetic stack in a chosen state, using only the real backend workflows
// (register, verify by mailbox, upload, wait for extraction, index, request summaries, share, revoke). Nothing is written to the database directly.
// Never point this at a real or shared backend. Credentials go to HW_SEED_OUT (default: outside the repository), never to the screen.
// Run from frontend/:  HW_SCENARIO=indexed node --import tsx tests/screenshots/seed-scenario.ts
//   new        a new patient, no records
//   extracting records uploaded; the caller stops the OCR service first, so extraction stays queued (real "in progress" state)
//   indexed    records extracted and indexed for AI search
//   summary    indexed, plus a per-record summary for each lab report (values the reports printed)
//   shared     indexed, plus one active link share and one active QR share
//   revoked    indexed, plus a link share that was created and then revoked
//   failed     one readable report, and an attempt to upload an unreadable PDF (the backend refuses it with HTTP 422)
import { randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { syntheticDigitalPdf } from "../../../backend/src/processing/fixtures/pdf-fixtures.ts";

const API = process.env.HW_API ?? "http://127.0.0.1:5000/api/v1";
const MAIL = process.env.HW_MAILBOX ?? "http://127.0.0.1:8026/messages";
if (!/127\.0\.0\.1|localhost/.test(API)) throw new Error("Refusing to seed a non-local backend.");
const scenario = process.env.HW_SCENARIO ?? "indexed";
if (!["new", "extracting", "indexed", "summary", "shared", "revoked", "failed"].includes(scenario)) throw new Error("Unknown HW_SCENARIO");
const OUT = process.env.HW_SEED_OUT ?? process.env.HOME + "/.local/share/hw-local-stack-ui/run/scenario-" + scenario + ".json";
const email = "scenario-" + scenario + "-" + randomUUID().slice(0, 6) + "@example.invalid";
const password = "Synthetic Scenario passphrase 5521!";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
// A person would simply try again after a "temporarily unavailable" (503) or "slow down" (429) answer, so the seeder waits and retries too.
const again = (status: number) => status === 503 || status === 429;
const call = async (path: string, method = "GET", body?: unknown, token?: string) => {
  for (let attempt = 0; ; attempt++) {
    const r = await fetch(API + path, { method, headers: { "content-type": "application/json", ...(token ? { authorization: "Bearer " + token } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
    if (again(r.status) && attempt < 6) { await sleep(8000); continue; }
    let json: any = null; try { json = await r.json(); } catch { /* empty body */ }
    return { status: r.status, json: json?.data ?? json };
  }
};
const must = (label: string, r: { status: number; json: any }) => { if (r.status >= 300) throw new Error(label + " failed: HTTP " + r.status); return r.json; };

must("register", await call("/auth/register", "POST", { email, full_name: "Scenario Synthetic", date_of_birth: "1988-03-21", password }));
let code = "";
for (let i = 0; i < 30 && !code; i++) {
  const msgs = (await (await fetch(MAIL)).json()) as { to: string; text: string }[];
  code = [...msgs].reverse().find((m) => m.to === email)?.text.match(/[a-f0-9-]{36}\.[a-f0-9]{64}/)?.[0] ?? "";
  if (!code) await sleep(1000);
}
must("verify", await call("/auth/verify-email", "POST", { token: code }));
const token = must("login", await call("/auth/login", "POST", { email, password })).access_token as string;

const reports: [string, string, string, string[]][] = [
  ["lab_report", "Synthetic City Hospital", "2026-09-14", ["COMPLETE BLOOD COUNT", "Hemoglobin: 13.1 g/dL (12.0 - 15.5)", "White cells: 6.4 x10^9/L (4.0 - 11.0)"]],
  ["lab_report", "Example Diagnostics Lab", "2026-12-01", ["FASTING GLUCOSE", "Glucose: 92 mg/dL (70 - 99)"]],
  ["prescription", "Example Family Clinic", "2026-10-20", ["PRESCRIPTION", "Vitamin D3 1000 IU once daily for 8 weeks"]],
];
const ids: { id: string; category: string }[] = [];
const upload = async (category: string, hospital: string, date: string, bytes: Uint8Array, name: string) => {
  const form = new FormData();
  form.append("file", new Blob([bytes], { type: "application/pdf" }), name);
  form.append("category", category); form.append("hospital_name", hospital); form.append("document_date", date);
  let r = await fetch(API + "/documents", { method: "POST", headers: { authorization: "Bearer " + token }, body: form });
  for (let attempt = 0; again(r.status) && attempt < 6; attempt++) { await sleep(10000); r = await fetch(API + "/documents", { method: "POST", headers: { authorization: "Bearer " + token }, body: form }); }
  const j: any = await r.json().catch(() => ({}));
  if (r.status >= 300) throw new Error("upload failed: HTTP " + r.status);
  const id = (j.data ?? j).document?.id ?? (j.data ?? j).id;
  ids.push({ id, category });
  return id as string;
};
if (scenario !== "new") for (const [c, h, d, lines] of reports) await upload(c, h, d, syntheticDigitalPdf([lines]), c + "-" + d + ".pdf");
if (scenario === "failed")
  // Expected to be refused: the backend validates uploads and rejects a file that is not a real PDF (HTTP 422). No failed record can be made this way.
  await upload("lab_report", "Synthetic City Hospital", "2026-11-11", new TextEncoder().encode("%PDF-1.4\nthis is not a readable report\n%%EOF\n"), "unreadable-scan.pdf")
    .catch((e) => console.log("unreadable PDF:", String(e.message)));

const waitExtraction = async () => {
  for (let i = 0; i < 60; i++) {
    const states = await Promise.all(ids.map(async (d) => (await call(`/documents/${d.id}/processing`, "GET", undefined, token)).json?.processing?.status ?? "unknown"));
    if (states.every((s) => s === "completed" || s === "failed")) return states;
    await sleep(2000);
  }
  throw new Error("extraction did not finish in time");
};
if (["indexed", "summary", "shared", "revoked", "failed"].includes(scenario)) {
  console.log("extraction:", (await waitExtraction()).join(","));
}
if (["indexed", "summary", "shared", "revoked"].includes(scenario))
  for (const d of ids) console.log("index", d.category, (await call(`/documents/${d.id}/rag-index`, "POST", {}, token)).status);
if (scenario === "summary")
  for (const d of ids.filter((x) => x.category === "lab_report")) console.log("summary job", (await call(`/documents/${d.id}/summary-jobs`, "POST", {}, token)).status);
const labs = ids.filter((d) => d.category === "lab_report").map((d) => d.id);
if (scenario === "shared") {
  console.log("link share", (await call("/sharing/grants", "POST", { document_ids: labs, share_type: "unique_link", label: "Synthetic share" }, token)).status);
  console.log("qr share", (await call("/sharing/grants", "POST", { document_ids: [labs[0]], share_type: "qr_code" }, token)).status);
}
if (scenario === "revoked") {
  const made = must("share", await call("/sharing/grants", "POST", { document_ids: labs, share_type: "unique_link" }, token));
  console.log("revoke", (await call(`/sharing/grants/${made.grant.id}/revoke`, "POST", {}, token)).status);
}
await sleep(scenario === "summary" ? 6000 : 500);
await writeFile(OUT, JSON.stringify({ email, password }), { mode: 0o600 });
console.log("seeded scenario '" + scenario + "'; credentials written to " + OUT);
