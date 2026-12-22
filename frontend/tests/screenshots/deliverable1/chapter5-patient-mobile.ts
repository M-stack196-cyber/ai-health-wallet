// Chapter 5 extra mobile states (390x844 responsive web preview, same synthetic fixture as patient.ts): the assistant answer and the
// history summary scrolled into view. The app scrolls inside its own container, so the earlier full-page captures could not show them.
// Saves to HW_C5_OUT only; it does not touch docs/evidence/deliverable-1-ui/ or its manifest.
// Run from frontend/: HW_C5_OUT=<dir> node --import tsx tests/screenshots/deliverable1/chapter5-patient-mobile.ts
import type { Page } from "@playwright/test";
import { MOBILE, context, launch } from "./common.ts";
import { handle, patient } from "./patient-fixture.ts";

const WEB = process.env.HW_PATIENT_WEB ?? "http://localhost:8081";
const OUT = process.env.HW_C5_OUT;
if (!OUT) throw new Error("HW_C5_OUT is required");
const browser = await launch();
const page = await (await context(browser, MOBILE)).newPage();
page.on("pageerror", (e) => console.log("pageerror:", e.message.slice(0, 160)));
await page.route("**/api/v1/**", handle);
await page.goto(WEB, { waitUntil: "load", timeout: 120000 });
await page.getByLabel("Email", { exact: true }).fill(patient.email);
await page.getByLabel("Password", { exact: true }).fill("Synthetic passphrase 4471!");
await page.getByRole("button", { name: "Sign in", exact: true }).first().click();
await page.getByRole("heading", { name: /^Good (morning|afternoon|evening)/ }).waitFor({ timeout: 60000 });
await page.waitForTimeout(2000);

async function go(name: string) {
  const direct = page.getByRole("button", { name, exact: true });
  if (!(await direct.first().isVisible().catch(() => false))) await page.getByRole("button", { name: "Open menu" }).first().click();
  await direct.first().click();
  await page.waitForTimeout(1800);
}
async function save(p: Page, name: string) {
  await p.evaluate(() => document.fonts?.ready).catch(() => {});
  await p.waitForTimeout(500);
  await p.screenshot({ path: `${OUT}/${name}.png`, animations: "disabled", caret: "hide" });
  console.log("saved", name);
}

await go("Ask records");
const box = page.getByRole("textbox").last();
await box.fill("What fasting glucose values are in my reports?");
await box.press("Enter");
await page.getByText("GROUNDED RESPONSE", { exact: false }).first().waitFor({ timeout: 20000 });
await page.waitForTimeout(1500);
await page.getByText(/GROUNDED RESPONSE/i).first().evaluate((e) => e.scrollIntoView({ block: "start" }));
await page.evaluate(() => document.querySelectorAll("*").forEach((e) => { if (e.scrollTop) e.scrollTop = Math.max(0, e.scrollTop - 90); }));
await save(page, "ask-answer-scrolled");
await page.getByText(/^Sources?\b|cited|Citations?/i).last().evaluate((e) => e.scrollIntoView({ block: "center" })).catch(() => console.log("skip: sources not found"));
await save(page, "ask-sources-scrolled");

await go("Summaries");
await page.getByRole("button", { name: /^(Request|Refresh) history summary/ }).first().click().catch(() => console.log("skip: request button"));
await page.waitForTimeout(2500);
await page.getByText("Sections from each report").first().evaluate((e) => e.scrollIntoView({ block: "start" })).catch(() => console.log("skip: sections"));
await save(page, "history-summary-sections");
await browser.close();
