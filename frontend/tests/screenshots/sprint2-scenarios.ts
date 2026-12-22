// Sprint 2 scenario screenshots on the LOCAL synthetic stack: populated record detail, answered question with evidence, upload with a chosen file,
// empty, loading and error states, and the authentication screens. No credential, code or token is typed into a screenshot, and no share is created.
// Usage (from frontend/): HW_RUN=<dir with scenario-*.json> HW_OUT=<dir> node --import tsx tests/screenshots/sprint2-scenarios.ts
import { chromium, type Browser, type Page } from "@playwright/test";
import { browserPath } from "../browser.ts";
import { mkdir, readFile } from "node:fs/promises";

const WEB = process.env.HW_PATIENT_WEB ?? "http://localhost:8081";
const run = process.env.HW_RUN ?? process.env.HOME + "/.local/share/hw-local-stack-ui/run";
const out = process.env.HW_OUT ?? "/tmp/sprint2-scenarios/";
const sizes: [string, number, number][] = [["mobile", 390, 844], ["tablet", 768, 1024], ["desktop", 1440, 900]];
const themes = ["light", "dark"] as const;
const account = async (n: string) => JSON.parse(await readFile(`${run}/scenario-${n}.json`, "utf8")) as { email: string; password: string };
const pdf = Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n");

async function signIn(page: Page, who: { email: string; password: string }) {
  await page.goto(WEB, { waitUntil: "load", timeout: 120000 });
  await page.getByLabel("Email", { exact: true }).waitFor({ timeout: 90000 });
  await page.getByLabel("Email", { exact: true }).fill(who.email);
  await page.getByLabel("Password", { exact: true }).fill(who.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.getByText("Recent records").first().waitFor({ timeout: 60000 }).catch(() => undefined);
  await page.waitForTimeout(2000);
}
async function go(page: Page, name: string) {
  for (const role of ["button", "tab"] as const) {
    const el = page.getByRole(role, { name, exact: true }).first();
    if (await el.isVisible().catch(() => false)) { await el.click(); await page.waitForTimeout(2200); return; }
  }
  await page.getByRole("button", { name: "Open menu", exact: true }).first().click(); await page.waitForTimeout(400);
  await page.getByRole("button", { name, exact: true }).last().click(); await page.waitForTimeout(2200);
}
const shot = (page: Page, dir: string, name: string) => page.screenshot({ path: `${dir}${name}.png` });

async function each(browser: Browser, body: (page: Page, ctx: { dir: string; size: string; theme: string; w: number }) => Promise<void>, only?: string[]) {
  for (const theme of themes) for (const [size, w, h] of sizes) {
    if (only && !only.includes(size)) continue;
    const dir = `${out}${size}/${theme}/`; await mkdir(dir, { recursive: true });
    const context = await browser.newContext({ colorScheme: theme, viewport: { width: w, height: h } });
    const page = await context.newPage();
    try { await body(page, { dir, size, theme, w }); } catch (e) { console.log("FAILED", size, theme, String(e).slice(0, 160)); }
    await context.close();
  }
}

const browser = await chromium.launch({ executablePath: browserPath(), args: ["--no-sandbox"] });
const flagship = await account("flagship"), fresh = await account("new");

// 1. Populated record detail with the report summary and its quoted values.
await each(browser, async (page, { dir }) => {
  await signIn(page, flagship); await go(page, "Records");
  await page.getByRole("button", { name: /^(Open|Preview) lab_report-2026-12-01\.pdf/ }).first().click(); await page.waitForTimeout(800);
  const full = page.getByRole("button", { name: "Open full record" }); if (await full.isVisible().catch(() => false)) await full.click();
  await page.waitForTimeout(1500);
  const load = page.getByRole("button", { name: "Load report summary" }); if (await load.isVisible().catch(() => false)) { await load.click(); await page.waitForTimeout(2500); }
  await shot(page, dir, "record-detail-populated");
});

// 2. A question answered with its evidence (the question is plain text; the answer is whatever the local service returns).
await each(browser, async (page, { dir, w }) => {
  await signIn(page, flagship); await go(page, "Ask records");
  await page.getByLabel("Question about your records").fill("What glucose result is reported?");
  await page.getByRole("button", { name: "Ask my records" }).click();
  await page.waitForTimeout(9000);
  await shot(page, dir, "ask-answered");
  const evidence = page.getByRole("button", { name: /^Show evidence C1/ }).first();
  if (await evidence.isVisible().catch(() => false)) { await evidence.click(); await page.waitForTimeout(900); await shot(page, dir, "ask-evidence-open"); }
  if (w) void 0;
});

// 3. Upload with a chosen file (nothing is sent).
await each(browser, async (page, { dir }) => {
  await signIn(page, flagship); await go(page, "Upload");
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByRole("button", { name: "Choose PDF, JPG, JPEG or PNG" }).click()]);
  await chooser.setFiles({ name: "synthetic-report.pdf", mimeType: "application/pdf", buffer: pdf });
  await page.getByLabel("Hospital name").fill("Synthetic Hospital"); await page.waitForTimeout(600);
  await shot(page, dir, "upload-file-chosen");
});

// 4. Sharing with a selection and the clinical-profile choice (no share is created).
await each(browser, async (page, { dir }) => {
  await signIn(page, flagship); await go(page, "Sharing");
  const boxes = page.getByRole("checkbox"); if (await boxes.count()) await boxes.first().check().catch(() => undefined);
  await page.waitForTimeout(500); await shot(page, dir, "sharing-selection");
});

// 5. Empty states (a patient with no records).
await each(browser, async (page, { dir }) => {
  await signIn(page, fresh).catch(() => undefined);
  await page.waitForTimeout(1500); await shot(page, dir, "empty-home");
  for (const n of ["Records", "Timeline", "Summaries", "Ask records", "Sharing", "Updates"]) { await go(page, n); await shot(page, dir, "empty-" + n.toLowerCase().replace(/ /g, "-")); }
});

// 6. Loading (slow list) and error (list refused, question unavailable).
await each(browser, async (page, { dir }) => {
  await page.route("**/documents?*", async (route) => { await new Promise((r) => setTimeout(r, 6000)); await route.continue(); });
  await page.goto(WEB, { waitUntil: "load", timeout: 120000 });
  await page.getByLabel("Email", { exact: true }).fill(flagship.email); await page.getByLabel("Password", { exact: true }).fill(flagship.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click(); await page.waitForTimeout(2500);
  await go(page, "Records").catch(() => undefined); await page.waitForTimeout(300); await shot(page, dir, "loading-records");
}, ["mobile", "desktop"]);
await each(browser, async (page, { dir }) => {
  await signIn(page, flagship);
  await page.route("**/documents?*", (route) => route.abort());
  await go(page, "Records"); await page.waitForTimeout(1500); await shot(page, dir, "error-records");
  await page.unroute("**/documents?*");
  await page.route("**/rag/queries", (route) => route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ success: false, error: { code: "RAG_UNAVAILABLE", message: "Record questions are temporarily unavailable." } }) }));
  await go(page, "Ask records");
  await page.getByLabel("Question about your records").fill("What glucose result is reported?");
  await page.getByRole("button", { name: "Ask my records" }).click(); await page.waitForTimeout(1500); await shot(page, dir, "error-ask-unavailable");
}, ["mobile", "desktop"]);

// 7. Authentication screens. Empty-form validation only; nothing typed.
await each(browser, async (page, { dir }) => {
  await page.goto(WEB, { waitUntil: "load", timeout: 120000 });
  await page.getByLabel("Email", { exact: true }).waitFor({ timeout: 90000 }); await page.waitForTimeout(800);
  await shot(page, dir, "auth-sign-in");
  await page.getByRole("button", { name: "Sign in", exact: true }).click(); await page.waitForTimeout(600); await shot(page, dir, "auth-sign-in-validation");
  for (const [label, file] of [["Register", "auth-register"], ["Recover password", "auth-recover"]] as const) {
    const b = page.getByRole("button", { name: label, exact: true }).first();
    if (await b.isVisible().catch(() => false)) { await b.click(); await page.waitForTimeout(700); await shot(page, dir, file); }
    const back = page.getByRole("button", { name: /Sign in|Back/ }).first(); if (await back.isVisible().catch(() => false)) await back.click();
    await page.waitForTimeout(400);
  }
});
await browser.close();
console.log("scenario capture finished");
