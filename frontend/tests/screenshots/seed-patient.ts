// Creates ONE fictional patient on the LOCAL synthetic stack (./local-stack/up.sh) and uploads fictional reports, so the dashboard can be photographed.
// Never point this at a real or shared backend. Writes the account to the path in HW_SEED_OUT (default: outside the repository).
// Run from frontend/: node --import tsx tests/screenshots/seed-patient.ts
import { randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { syntheticDigitalPdf } from "../../../backend/src/processing/fixtures/pdf-fixtures.ts";

const API = process.env.HW_API ?? "http://127.0.0.1:5000/api/v1";
const MAIL = process.env.HW_MAILBOX ?? "http://127.0.0.1:8026/messages";
if (!/127\.0\.0\.1|localhost/.test(API)) throw new Error("Refusing to seed a non-local backend.");
const OUT = process.env.HW_SEED_OUT ?? (process.env.HOME + "/.local/share/hw-local-stack/run/screenshot-patient.json");
const email = "dashboard-" + randomUUID().slice(0, 8) + "@example.invalid";
const password = "Synthetic Dashboard passphrase 4417!";
const post = async (path: string, body: unknown, token?: string) => {
  const r = await fetch(API + path, { method: "POST", headers: { "content-type": "application/json", ...(token ? { authorization: "Bearer " + token } : {}) }, body: JSON.stringify(body) });
  return { status: r.status, json: (await r.json().catch(() => ({}))) as any };
};
const reg = await post("/auth/register", { email, full_name: "Amina Synthetic", date_of_birth: "1990-04-12", password });
if (reg.status >= 300) throw new Error("register " + reg.status + " " + JSON.stringify(reg.json).slice(0, 200));
let code = "";
for (let i = 0; i < 40 && !code; i++) {
  const msgs = (await (await fetch(MAIL)).json()) as { to: string; text: string }[];
  code = [...msgs].reverse().find((m) => m.to === email)?.text.match(/[a-f0-9-]{36}\.[a-f0-9]{64}/)?.[0] ?? "";
  if (!code) await new Promise((r) => setTimeout(r, 1000));
}
if ((await post("/auth/verify-email", { token: code })).status >= 300) throw new Error("verify failed");
const login = await post("/auth/login", { email, password });
const token = (login.json.data ?? login.json).access_token as string;
if (!token) throw new Error("login failed " + login.status);
const reports: [string, string, string, string[]][] = [
  ["lab_report", "Synthetic City Hospital", "2026-09-14", ["COMPLETE BLOOD COUNT", "Hemoglobin: 13.1 g/dL (12.0 - 15.5)", "White cells: 6.4 x10^9/L (4.0 - 11.0)"]],
  ["lab_report", "Synthetic City Hospital", "2026-11-02", ["LIPID PANEL", "LDL: 138 mg/dL (0 - 100)", "HDL: 52 mg/dL (40 - 90)"]],
  ["lab_report", "Example Diagnostics Lab", "2026-12-01", ["FASTING GLUCOSE", "Glucose: 92 mg/dL (70 - 99)"]],
  ["prescription", "Example Family Clinic", "2026-10-20", ["PRESCRIPTION", "Vitamin D3 1000 IU once daily for 8 weeks"]],
];
for (const [category, hospital, date, lines] of reports) {
  const form = new FormData();
  form.append("file", new Blob([syntheticDigitalPdf([lines])], { type: "application/pdf" }), category + "-" + date + ".pdf");
  form.append("category", category); form.append("hospital_name", hospital); form.append("document_date", date);
  const r = await fetch(API + "/documents", { method: "POST", headers: { authorization: "Bearer " + token }, body: form });
  console.log("upload", category, date, r.status, r.status>=300?(await r.text()).slice(0,160):"");
}
await writeFile(OUT, JSON.stringify({ email, password }), { mode: 0o600 });
console.log("seeded fictional patient; credentials in " + OUT);
