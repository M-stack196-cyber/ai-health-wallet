// Real doctor hand-off on the LOCAL synthetic stack: a fictional patient creates a share bound to a fictional doctor email through the patient API,
// the fictional doctor opens it in the doctor web app and verifies the emailed code from the synthetic mailbox, and sees only the shared record.
// The link and the code stay in memory: nothing is printed, saved or screenshotted. Also checks that the patient QR share renders a QR image.
// Usage (from frontend/): HW_ACCOUNT=<patient json> node --import tsx tests/screenshots/sprint2-handoff.ts
import { chromium } from "@playwright/test";
import { browserPath } from "../browser.ts";
import { readFile } from "node:fs/promises";

const API = "http://127.0.0.1:5000/api/v1", MAIL = "http://127.0.0.1:8026/messages", WEB = process.env.HW_PATIENT_WEB ?? "http://localhost:8081";
const { email, password } = JSON.parse(await readFile(process.env.HW_ACCOUNT!, "utf8"));
const DOCTOR = "doctor-sprint2@example.invalid";
const call = async (path: string, method = "GET", body?: unknown, token?: string) => {
  const r = await fetch(API + path, { method, headers: { "content-type": "application/json", ...(token ? { authorization: "Bearer " + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const j: any = await r.json().catch(() => ({})); return { status: r.status, j: j.data ?? j };
};
const results: [string, boolean][] = [];
const check = (name: string, ok: boolean) => { results.push([name, ok]); console.log(ok ? "PASS" : "FAIL", name); };

const token = (await call("/auth/login", "POST", { email, password })).j.access_token;
const docs = ((await call("/documents?limit=20", "GET", undefined, token)).j.documents ?? []) as { id: string; original_filename: string }[];
const chosen = docs[0];
const grant = await call("/sharing/grants", "POST", { document_ids: [chosen.id], share_type: "unique_link", doctor_email: DOCTOR }, token);
check("patient creates a link share bound to a fictional doctor email", grant.status === 201 || grant.status === 200);
const url: string | undefined = grant.j.share_url;
check("the share returns a link that points at the doctor web app", !!url && url.startsWith("http://127.0.0.1:5173/"));

const browser = await chromium.launch({ executablePath: browserPath(), args: ["--no-sandbox"] });
const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
await page.goto(url!, { waitUntil: "load" });
await page.getByRole("button", { name: /Continue securely/ }).click();
await page.getByLabel("Doctor name").fill("Synthetic Doctor");
await page.getByLabel("Email", { exact: true }).fill(DOCTOR);
await page.waitForTimeout(0);
const before = ((await (await fetch(MAIL)).json()) as { to: string }[]).filter((m) => m.to === DOCTOR).length;
await page.getByRole("button", { name: /Send verification code/ }).click();
let code = "";
for (let i = 0; i < 40 && !code; i++) {
  const msgs = (await (await fetch(MAIL)).json()) as { to: string; text: string }[];
  const mine = msgs.filter((m) => m.to === DOCTOR);
  if (mine.length > before) code = mine[mine.length - 1].text.match(/\b[A-Za-z0-9._-]{6,}\b(?=\s*$|\s*\n)/m)?.[0] ?? mine[mine.length - 1].text.match(/code[^A-Za-z0-9]+([A-Za-z0-9.-]{6,})/i)?.[1] ?? "";
  if (!code) await new Promise((r) => setTimeout(r, 1000));
}
check("the doctor's email code arrives in the synthetic mailbox", !!code);
await page.getByLabel("Complete email verification code").fill(code);
await page.getByRole("button", { name: /Verify & open/ }).click();
const opened = await page.getByRole("heading", { name: /The records you can review/ }).waitFor({ timeout: 30000 }).then(() => true, () => false);
check("after the code the doctor sees the shared records screen", opened);
await page.getByText(/Shared documents\s*[1-9]/).first().waitFor({ timeout: 30000 }).catch(() => undefined);
check("the doctor sees the shared record only", opened && (await page.getByText(chosen.original_filename).count()) > 0);
const others = docs.slice(1).map((d) => d.original_filename);
let leak = 0; for (const n of others) leak += await page.getByText(n).count();
check("records that were not shared are not shown to the doctor", opened && leak === 0);
// Revoked share no longer opens.
const grants = (await call("/sharing/grants", "GET", undefined, token)).j.grants ?? [];
const mine = grants.find((g: any) => g.id === grant.j.grant?.id || g.id === grant.j.id);
if (mine) { const r = await call(`/sharing/grants/${mine.id}/revoke`, "POST", {}, token); check("the patient revokes the share", r.status === 200 || r.status === 204); }
await page.reload({ waitUntil: "load" }); await page.waitForTimeout(2500);
check("after revocation the doctor can no longer open the records", (await page.getByText(chosen.original_filename).count()) === 0);
await browser.close();

// The patient QR share: the web app draws a QR image for a QR share (decoding it is not automated here; the image is never saved).
const b2 = await chromium.launch({ executablePath: browserPath(), args: ["--no-sandbox"] });
const p2 = await (await b2.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
await p2.goto(WEB, { waitUntil: "load" });
await p2.getByLabel("Email", { exact: true }).fill(email); await p2.getByLabel("Password", { exact: true }).fill(password);
await p2.getByRole("button", { name: "Sign in", exact: true }).click(); await p2.getByText("Recent records").first().waitFor({ timeout: 60000 });
await p2.getByRole("button", { name: "Sharing", exact: true }).first().click(); await p2.waitForTimeout(2500);
await p2.getByRole("button", { name: docs[0].original_filename }).first().click(); await p2.getByRole("radio", { name: "QR code" }).click();
await p2.getByRole("button", { name: "Create selected-record share" }).click(); await p2.waitForTimeout(4000);
const qr = await p2.evaluate(() => { const s = [...document.querySelectorAll("svg")].filter((e) => e.getBoundingClientRect().width >= 120 && e.querySelectorAll("path,rect").length >= 1); return { count: s.length, w: Math.round(s[0]?.getBoundingClientRect().width ?? 0) }; });
check("a QR share draws a QR image in the patient app", qr.count > 0);
const revokeBtn = p2.getByRole("button", { name: /^Revoke share/ }).first();
p2.once("dialog", (d) => void d.accept()); await revokeBtn.click().catch(() => undefined); await p2.waitForTimeout(2500);
await b2.close();
console.log(results.filter(([, ok]) => !ok).length ? "SOME CHECKS FAILED" : "ALL CHECKS PASSED");
