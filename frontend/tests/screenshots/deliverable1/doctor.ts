// Doctor portal screenshots on synthetic fixtures (Playwright route mocks; adapted from tests/doctor.browser.ts). Not live backend evidence.
// Prerequisite: doctor Vite dev server on HW_DOCTOR_WEB (default http://127.0.0.1:5173). Run from frontend/: node --import tsx tests/screenshots/deliverable1/doctor.ts
import type { Page } from "@playwright/test";
import { DESKTOP, MOBILE, context, json, launch, shot, type Viewport } from "./common.ts";
import { citations, documents, history, ragAnswer, summary, timeline } from "./data.ts";

const WEB = process.env.HW_DOCTOR_WEB ?? "http://127.0.0.1:5173";
const reference = "sh1." + "b".repeat(64);
const browser = await launch();

async function open(viewport: Viewport, scheme: "light" | "dark" = "light"): Promise<Page> {
  const ctx = await context(browser, viewport, scheme);
  const page = await ctx.newPage();
  await page.route("**/api/v1/**", async (route) => {
    const req = route.request(), path = new URL(req.url()).pathname;
    const expires = new Date(Date.now() + 14 * 60_000 + 32_000).toISOString();
    if (path === "/api/v1/sharing/open") return json(route, 200, { requires_email_otp: true, expires_at: expires });
    if (path === "/api/v1/sharing/otp") return json(route, 202, { challenge_id: "challenge", expires_in: 600, resend_after: 60 });
    if (path === "/api/v1/sharing/otp/verify") return json(route, 200, { access_token: "ds1.synthetic-only", expires_at: expires });
    if (path.endsWith("/download") || path.endsWith("/view"))
      return route.fulfill({ status: 200, contentType: "application/pdf", body: "%PDF-1.4\nSynthetic original\n%%EOF" });
    if (path.endsWith("/summary")) return json(route, 200, { summary });
    if (path.endsWith("/history-summary")) return json(route, 200, history);
    if (path.endsWith("/timeline")) return json(route, 200, { entries: timeline, pagination: { has_more: false } });
    if (path.endsWith("/rag/queries")) return json(route, 200, { result: { id: "r1", status: "answered", answer: ragAnswer, mode: "synthetic-offline", citations } });
    if (path === "/api/v1/doctor/records") return json(route, 200, { documents, pagination: { has_more: false } });
    const one = documents.find((d) => path === "/api/v1/doctor/records/" + d.id);
    if (one) return json(route, 200, { document: one });
    return json(route, 404, { error: { code: "NOT_FOUND" } });
  });
  await page.goto(WEB + "/#/share/" + reference);
  await page.getByRole("button", { name: /Continue securely/ }).waitFor({ timeout: 30000 });
  return page;
}
async function signIn(page: Page) {
  await page.getByRole("button", { name: /Continue securely/ }).click();
  await page.getByLabel("Doctor name").fill("Dr. Synthetic Reviewer");
  await page.getByLabel("Email", { exact: true }).fill("doctor@example.invalid");
  await page.getByLabel("Organization (optional)").fill("Synthetic Teaching Hospital");
  await page.getByRole("button", { name: /Send verification code/ }).click();
  await page.getByLabel("Six-digit email verification code").waitFor();
}
const tab = (page: Page, name: string) => page.getByRole("navigation").getByRole("button", { name: new RegExp("^\\W*" + name) }).first().click();

for (const viewport of [DESKTOP, MOBILE]) {
  const page = await open(viewport);
  await shot(page, "doctor", viewport, "01-share-entry", "Doctor portal: patient share link entry before any medical data is shown");
  await page.getByRole("button", { name: /Continue securely/ }).click();
  await page.getByLabel("Doctor name").fill("Dr. Synthetic Reviewer");
  await page.getByLabel("Email", { exact: true }).fill("doctor@example.invalid");
  await page.getByLabel("Organization (optional)").fill("Synthetic Teaching Hospital");
  await shot(page, "doctor", viewport, "02-identity", "Doctor portal: doctor identity step before the email verification code is sent");
  await page.getByRole("button", { name: /Send verification code/ }).click();
  const otp = page.getByLabel("Six-digit email verification code");
  await otp.waitFor();
  await shot(page, "doctor", viewport, "03-otp-empty", "Doctor portal: six-digit email OTP verification step");
  await otp.fill("482913");
  await shot(page, "doctor", viewport, "04-otp-filled", "Doctor portal: six-digit OTP entered, ready to verify and open the share");
  await page.getByRole("button", { name: /Verify & open/ }).click();
  await page.getByRole("heading", { name: /The records you can review/ }).waitFor();
  await page.waitForTimeout(600);
  await shot(page, "doctor", viewport, "05-records", "Doctor portal: clinical workspace listing only the patient-authorised records");
  await page.getByRole("button", { name: new RegExp("^" + documents[0].original_filename) }).click();
  await page.getByRole("button", { name: "Load report summary" }).click().catch(() => {});
  await page.getByText("Exact reported values").waitFor({ timeout: 10000 }).catch(() => {});
  if (viewport === MOBILE) await page.getByText("Exact reported values").scrollIntoViewIfNeeded().catch(() => {});
  await shot(page, "doctor", viewport, "06-record-detail-summary", "Doctor portal: authorised record detail with source-linked informational summary and exact reported values", { keepScroll: viewport === MOBILE });
  if (viewport === MOBILE) await shot(page, "doctor", viewport, "06-record-detail-summary", "Doctor portal: authorised record detail with summary", { fullOnly: true });
  await page.getByText("Exact reported values").scrollIntoViewIfNeeded().catch(() => {});
  if (viewport === DESKTOP) await shot(page, "doctor", viewport, "06b-reported-values", "Doctor portal: exact laboratory values as printed in the shared report, with printed reference ranges", { keepScroll: true });
  await page.getByRole("button", { name: "Close record" }).click().catch(() => {});
  if (viewport === MOBILE) await page.evaluate(() => window.scrollTo(0, 0));
  await tab(page, "Timeline"); await page.getByRole("heading", { name: /A history, in context/ }).waitFor(); await page.waitForTimeout(500);
  await shot(page, "doctor", viewport, "07-timeline", "Doctor portal: chronological timeline of the authorised records");
  await tab(page, "Summary"); await page.getByRole("heading", { name: /Source-linked summaries/ }).waitFor(); await page.waitForTimeout(800);
  await shot(page, "doctor", viewport, "08-history-summary", "Doctor portal: history summary built only from the selected shared records");
  await tab(page, "Ask records"); await page.getByRole("heading", { name: /Ask the shared evidence/ }).waitFor();
  await page.getByRole("textbox").last().fill("What fasting glucose values are reported in these records?");
  await page.getByRole("button", { name: /Ask shared records/ }).click();
  await page.getByText("GROUNDED RESPONSE").waitFor({ timeout: 10000 });
  if (viewport === MOBILE) await page.getByText("GROUNDED RESPONSE").scrollIntoViewIfNeeded().catch(() => {});
  await shot(page, "doctor", viewport, "09-ask-records", "Doctor portal: grounded question answering over shared evidence with citations", { keepScroll: viewport === MOBILE });
  if (viewport === MOBILE) await shot(page, "doctor", viewport, "09-ask-records", "Doctor portal: grounded question answering with citations", { fullOnly: true });
  await page.context().close();
}
// Dark theme reference shot (desktop).
{
  const page = await open(DESKTOP, "dark");
  await signIn(page);
  await page.getByLabel("Six-digit email verification code").fill("482913");
  await page.getByRole("button", { name: /Verify & open/ }).click();
  await page.getByRole("heading", { name: /The records you can review/ }).waitFor();
  await shot(page, "doctor", DESKTOP, "10-records-dark", "Doctor portal: clinical workspace in the dark theme");
  await page.context().close();
}
await browser.close();
