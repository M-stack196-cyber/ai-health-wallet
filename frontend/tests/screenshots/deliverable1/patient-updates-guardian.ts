// One proposal-coverage screen: the guardian notification setting on the Updates screen. Same synthetic fixture as patient.ts.
// Run from frontend/: node --import tsx tests/screenshots/deliverable1/patient-updates-guardian.ts
import { DESKTOP, MOBILE, context, launch, shot } from "./common.ts";
import { handle, patient } from "./patient-fixture.ts";

const WEB = process.env.HW_PATIENT_WEB ?? "http://localhost:8081";
const browser = await launch();
for (const viewport of [DESKTOP, MOBILE]) {
  const page = await (await context(browser, viewport)).newPage();
  await page.route("**/api/v1/**", handle);
  await page.goto(WEB, { waitUntil: "load", timeout: 120000 });
  await page.getByLabel("Email", { exact: true }).fill(patient.email);
  await page.getByLabel("Password", { exact: true }).fill("Synthetic passphrase 4471!");
  await page.getByRole("button", { name: "Sign in", exact: true }).first().click();
  await page.getByRole("heading", { name: /^Good (morning|afternoon|evening)/ }).waitFor({ timeout: 60000 });
  if (viewport === MOBILE) await page.getByRole("button", { name: "Open menu" }).first().click();
  await page.getByRole("button", { name: "Updates", exact: true }).first().click();
  await page.getByText("Tell my guardian that an update is waiting").first().scrollIntoViewIfNeeded({ timeout: 20000 });
  await page.waitForTimeout(800);
  await shot(page, "patient", viewport, "34-updates-guardian-setting", "Patient web: health-update settings, including the choice to tell the guardian that an update is waiting (notice only)", { keepScroll: true });
  await page.context().close();
}
await browser.close();
