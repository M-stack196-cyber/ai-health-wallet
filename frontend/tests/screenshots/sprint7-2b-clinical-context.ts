// Sprint 7.2B evidence: doctor Clinical Context panel on SYNTHETIC FIXTURES (Playwright route mocks that follow the real
// GET /api/v1/doctor/clinical-context contract). NOT live backend responses. Output: docs/evidence/sprint-7-2b-clinical-context/.
// Run from frontend/: HW_DOCTOR_WEB=http://127.0.0.1:5199 node --import tsx tests/screenshots/sprint7-2b-clinical-context.ts
import { chromium, type Page } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import { browserPath } from "../browser.ts";
import { documents } from "./deliverable1/data.ts";

const WEB = process.env.HW_DOCTOR_WEB ?? "http://127.0.0.1:5199";
const OUT = new URL("../../../docs/evidence/sprint-7-2b-clinical-context/", import.meta.url).pathname;
const reference = "sh1." + "c".repeat(64);
const DESKTOP = { width: 1440, height: 1000 }, MOBILE = { width: 390, height: 844 };
type Cat = "items" | "empty" | "hidden";
const iso = "2026-11-20T09:00:00Z";
const body = (allergies: Cat, family: Cat, mode: "restricted" | "full") => ({
  success: true, provenance: "patient_reported_not_verified",
  consent: { mode, record_count: documents.length, include_allergies: allergies !== "hidden", include_family_history: family !== "hidden", expires_at: new Date(Date.now() + 14 * 60_000).toISOString(), seconds_remaining: 840, state: "active" },
  allergies: allergies === "hidden" ? { shared: false } : { shared: true, items: allergies === "empty" ? [] : [
    { id: "a1", allergen: "Penicillin", category: "medication", reaction: "Skin rash", severity: "moderate", status: "active", onset_date: "2019-04-01", notes: "Reported at registration.", recorded_at: iso, updated_at: iso },
    { id: "a2", allergen: "Peanuts", category: "food", reaction: "Hives", severity: "unknown", status: "active", onset_date: null, notes: null, recorded_at: iso, updated_at: iso }] },
  family_history: family === "hidden" ? { shared: false } : { shared: true, items: family === "empty" ? [] : [
    { id: "f1", relative: "Father", condition: "Type 2 diabetes", age_at_onset: 52, notes: null, recorded_at: iso, updated_at: iso },
    { id: "f2", relative: "Mother", condition: "Hypertension", age_at_onset: null, notes: "Managed with diet.", recorded_at: iso, updated_at: iso }] },
});

const browser = await chromium.launch({ headless: true, executablePath: browserPath() });
await mkdir(OUT, { recursive: true });
const index: { file: string; caption: string }[] = [];

async function capture(file: string, caption: string, viewport: typeof DESKTOP, a: Cat, f: Cat, mode: "restricted" | "full", scheme: "light" | "dark" = "light") {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2, colorScheme: scheme, reducedMotion: "reduce", ...(viewport.width < 600 ? { isMobile: true, hasTouch: true } : {}) });
  const page: Page = await ctx.newPage();
  const json = (route: any, status: number, value: unknown) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(value), headers: { "cache-control": "no-store" } });
  await page.route("**/api/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    const expires = new Date(Date.now() + 14 * 60_000).toISOString();
    if (path === "/api/v1/sharing/open") return json(route, 200, { requires_email_otp: true, expires_at: expires });
    if (path === "/api/v1/sharing/otp") return json(route, 202, { challenge_id: "challenge", expires_in: 600, resend_after: 60 });
    if (path === "/api/v1/sharing/otp/verify") return json(route, 200, { access_token: "ds1.synthetic-only", expires_at: expires });
    if (path === "/api/v1/doctor/clinical-context") return json(route, 200, body(a, f, mode));
    if (path === "/api/v1/doctor/records") return json(route, 200, { documents, pagination: { has_more: false } });
    return json(route, 404, { error: { code: "NOT_FOUND" } });
  });
  await page.goto(WEB + "/#/share/" + reference);
  await page.getByRole("button", { name: /Continue securely/ }).click();
  await page.getByLabel("Doctor name").fill("Dr. Synthetic Reviewer");
  await page.getByLabel("Email", { exact: true }).fill("doctor@example.invalid");
  await page.getByRole("button", { name: /Send verification code/ }).click();
  await page.getByLabel("Six-digit email verification code").fill("482913");
  await page.getByRole("button", { name: /Verify & open/ }).click();
  await page.getByTestId("clinical-context").getByRole("heading", { name: /Patient allergies/ }).or(page.getByTestId("clinical-context").getByText(/Not shared|None recorded/).first()).first().waitFor();
  await page.waitForTimeout(500);
  await page.evaluate(() => document.fonts?.ready);
  await page.screenshot({ path: OUT + file, animations: "disabled", caret: "hide" });
  index.push({ file, caption });
  console.log("saved", file);
  await ctx.close();
}

await capture("01-desktop-both-categories.png", "Desktop, light: allergies and family history both shared (restricted access, synthetic fixture).", DESKTOP, "items", "items", "restricted");
await capture("02-desktop-both-categories-dark.png", "Desktop, dark theme: same state as 01 (synthetic fixture).", DESKTOP, "items", "items", "restricted", "dark");
await capture("03-mobile-both-categories.png", "Mobile 390x844: both categories shared; the two sections stack (synthetic fixture).", MOBILE, "items", "items", "restricted");
await capture("04-desktop-restricted-consent-not-shared.png", "Desktop: patient shared neither category; the panel says 'Not shared by the patient', not 'none' (synthetic fixture).", DESKTOP, "hidden", "hidden", "restricted");
await capture("05-desktop-full-access-no-clinical-consent.png", "Desktop: full document access WITHOUT clinical consent; allergies and family history stay hidden (synthetic fixture).", DESKTOP, "hidden", "hidden", "full");
await capture("06-desktop-shared-but-empty.png", "Desktop: both categories shared but nothing recorded; the panel says 'None recorded', which differs from 'Not shared' (synthetic fixture).", DESKTOP, "empty", "empty", "restricted");
await capture("07-mobile-restricted-consent-not-shared.png", "Mobile: neither category shared (synthetic fixture).", MOBILE, "hidden", "hidden", "restricted");
await capture("08-mobile-shared-but-empty.png", "Mobile: shared but nothing recorded (synthetic fixture).", MOBILE, "empty", "empty", "restricted");
await capture("09-desktop-partial-allergies-only.png", "Desktop: allergies shared, family history not shared (synthetic fixture).", DESKTOP, "items", "hidden", "restricted");

await writeFile(OUT + "README.md", `# Sprint 7.2B evidence: doctor Clinical Context panel

**Source: synthetic fixtures.** Every image was taken from the real doctor web app, but the API answers were Playwright route mocks that
follow the real \`GET /api/v1/doctor/clinical-context\` contract (see \`backend/src/sharing/routes.ts\`). They are **not** live backend
responses. No real patient data was used. Names, emails and reports are invented (\`@example.invalid\`).

These images show how the screen looks. They are not proof that the real backend enforces consent. That proof is in the backend
tests \`backend/src/core7/core7.test.ts\` (C7-05/06), which need a disposable database and were not run in this sprint.

| File | What it shows |
|---|---|
${index.map((i) => `| ${i.file} | ${i.caption} |`).join("\n")}

Script: \`frontend/tests/screenshots/sprint7-2b-clinical-context.ts\`. Deliverable 1 and Chapter 5 evidence are untouched.
`);
await browser.close();
