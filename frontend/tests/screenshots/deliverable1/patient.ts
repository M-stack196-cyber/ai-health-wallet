// Patient web preview screenshots on synthetic fixtures (Playwright route mocks of /api/v1). Not live backend evidence, not a native device build.
// Prerequisite: Expo web preview on HW_PATIENT_WEB (default http://localhost:8081), started with EXPO_PUBLIC_API_URL=http://127.0.0.1:5000.
// Run from frontend/: node --import tsx tests/screenshots/deliverable1/patient.ts
import type { Page } from "@playwright/test";
import { DESKTOP, MOBILE, context, launch, shot, type Viewport } from "./common.ts";
import { documents } from "./data.ts";
import { handle, patient } from "./patient-fixture.ts";

const WEB = process.env.HW_PATIENT_WEB ?? "http://localhost:8081";
const ONLY = process.env.HW_ONLY; // optional: "desktop" or "mobile"
const browser = await launch();
async function open(viewport: Viewport, scheme: "light" | "dark" = "light"): Promise<Page> {
  const ctx = await context(browser, viewport, scheme);
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.log("pageerror:", e.message.slice(0, 160)));
  await page.route("**/api/v1/**", handle);
  await page.goto(WEB, { waitUntil: "load", timeout: 120000 });
  await page.getByText("Welcome back.", { exact: true }).waitFor({ timeout: 120000 });
  await page.waitForTimeout(800);
  return page;
}
const btn = (page: Page, name: string | RegExp) => page.getByRole("button", { name, exact: typeof name === "string" }).first();
async function signIn(page: Page) {
  await page.getByLabel("Email", { exact: true }).fill(patient.email);
  await page.getByLabel("Password", { exact: true }).fill("Synthetic passphrase 4471!");
  await btn(page, "Sign in").click();
  await page.getByRole("heading", { name: /^Good (morning|afternoon|evening)/ }).waitFor({ timeout: 60000 });
  await page.waitForTimeout(2500);
}
async function go(page: Page, viewport: Viewport, name: string) {
  const direct = page.getByRole("button", { name, exact: true });
  if (viewport === MOBILE && !(await direct.first().isVisible().catch(() => false))) {
    await page.getByRole("button", { name: "Open menu" }).first().click();
    await page.waitForTimeout(400);
  }
  await direct.first().click();
  await page.waitForTimeout(1800);
}
async function tryClick(page: Page, name: string | RegExp) {
  const b = btn(page, name);
  if (await b.isVisible().catch(() => false)) { await b.click(); await page.waitForTimeout(1500); return true; }
  console.log("skip: button not visible:", String(name)); return false;
}

for (const viewport of [DESKTOP, MOBILE]) {
  if (ONLY && (ONLY === "mobile") !== (viewport === MOBILE)) continue;
  const S = (page: Page, name: string, caption: string, full = false) => shot(page, "patient", viewport, name, caption, { full });
  // Authentication: sign in, register, six-digit OTP verification, password recovery code.
  let page = await open(viewport);
  await S(page, "01-sign-in", "Patient web: sign-in screen");
  await page.getByLabel("Email", { exact: true }).fill(patient.email);
  await page.getByLabel("Password", { exact: true }).fill("Synthetic passphrase 4471!");
  await S(page, "02-sign-in-filled", "Patient web: sign-in with synthetic credentials entered (password masked)");
  await btn(page, "Register").click(); await page.waitForTimeout(600);
  await page.getByLabel("Email", { exact: true }).fill("new.patient@example.invalid");
  await page.getByLabel("Full name", { exact: true }).fill("Synthetic New Patient");
  await page.getByLabel("Date of birth (e.g. 2026-11-09 or 9/11/2026)", { exact: true }).fill("1990-05-14");
  await page.getByLabel("Password", { exact: true }).fill("Synthetic passphrase 4471!");
  await page.getByLabel("Confirm password", { exact: true }).fill("Synthetic passphrase 4471!");
  await S(page, "03-register", "Patient web: registration form with live password requirement checks", viewport === MOBILE);
  await page.getByRole("button", { name: "Register", exact: true }).last().click();
  await page.getByLabel("Six-digit code, six digits").first().waitFor({ timeout: 15000 }).catch(() => console.log("skip: no OTP field after register"));
  await page.waitForTimeout(600);
  await S(page, "04-verify-email-otp", "Patient web: six-digit email verification (OTP) after registration");
  await page.getByLabel("Six-digit code, six digits").first().fill("305718").catch((e) => console.log("otp fill:", String(e).slice(0, 120)));
  await S(page, "05-verify-email-otp-filled", "Patient web: six-digit email OTP entered, with resend countdown");
  await page.context().close();
  page = await open(viewport);
  await btn(page, "Recover password").click(); await page.waitForTimeout(500);
  await page.getByLabel("Email", { exact: true }).fill(patient.email);
  await btn(page, "Send recovery email").click();
  await page.getByLabel("Six-digit code, six digits").first().waitFor({ timeout: 15000 }).catch(() => console.log("skip: no recovery OTP"));
  await S(page, "06-recovery-otp", "Patient web: password-recovery six-digit code verification");
  await page.context().close();

  // Signed-in workspace.
  page = await open(viewport);
  await signIn(page);
  await S(page, "07-dashboard", "Patient web: dashboard with records, AI-search status, sharing and timeline overview");
  if (viewport === DESKTOP) await shot(page, "patient", viewport, "07b-dashboard", "Patient web: full dashboard (all sections)", { fullOnly: true });
  await go(page, viewport, "Records");
  await S(page, "08-records", "Patient web: medical records list with category, hospital, date and processing status");
  await page.getByText(documents[0].original_filename).first().click(); await page.waitForTimeout(1500);
  if (viewport === DESKTOP) await S(page, "08b-record-preview", "Patient web: record preview panel beside the records table");
  await tryClick(page, "Open full record");
  await S(page, "09-record-detail", "Patient web: full record detail with metadata, processing state and actions");
  await tryClick(page, "Load report summary");
  await page.waitForTimeout(1500);
  await page.getByText(/^Haemoglobin/).last().scrollIntoViewIfNeeded().catch(() => console.log("skip: summary values not found"));
  await page.evaluate(() => window.scrollBy(0, 0));
  await shot(page, "patient", viewport, "10-record-summary", "Patient web: per-record AI summary with exact reported values and limitations", { keepScroll: true });
  await S(page, "10b-record-detail-all", "Patient web: complete record detail including summary block", true);
  await page.keyboard.press("Escape").catch(() => {});
  await go(page, viewport, "Upload");
  await S(page, "11-upload", "Patient web: upload screen (PDF, JPG, JPEG, PNG) with category selection", viewport === MOBILE);
  await go(page, viewport, "Timeline");
  await S(page, "12-timeline", "Patient web: medical timeline ordered by document date", viewport === MOBILE);
  await go(page, viewport, "Summaries");
  await S(page, "13-summaries", "Patient web: AI history summaries screen");
  await tryClick(page, /^(Create|Generate|Build|Summarise|Summarize|Request)/);
  await page.waitForTimeout(2500);
  await S(page, "14-history-summary", "Patient web: history summary built from selected records, with limitations", true);
  await go(page, viewport, "Ask records");
  await S(page, "15-ask-empty", "Patient web: RAG records assistant before a question is asked");
  const box = page.getByRole("textbox").last();
  await box.fill("What fasting glucose values are in my reports?");
  await box.press("Enter");
  await page.waitForTimeout(2500);
  await S(page, "16-ask-answer", "Patient web: RAG assistant answer grounded in cited record excerpts", true);
  await go(page, viewport, "Updates");
  await S(page, "17-updates", "Patient web: unified health updates (digest) list and settings");
  await go(page, viewport, "Sharing");
  await S(page, "18-sharing", "Patient web: consent-based sharing with active, expired and revoked grants", viewport === MOBILE);
  await go(page, viewport, "Profile");
  await S(page, "19-profile", "Patient web: profile, guardian and account controls", true);
  await page.context().close();
}
// Dark theme reference shots.
if (ONLY !== "mobile") {
  const page = await open(DESKTOP, "dark");
  await signIn(page);
  await shot(page, "patient", DESKTOP, "20-dashboard-dark", "Patient web: dashboard in the dark theme");
  await page.context().close();
}
if (ONLY !== "desktop") {
  const page = await open(MOBILE, "dark");
  await signIn(page);
  await shot(page, "patient", MOBILE, "20-dashboard-dark", "Patient web: dashboard in the dark theme (responsive mobile web preview)");
  await page.context().close();
}
await browser.close();
