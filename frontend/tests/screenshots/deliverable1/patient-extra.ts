// Proposal-coverage screenshots added after the first 118: filters, hospital search, upload validation, allergies, family history,
// guardian, QR and link sharing, full and restricted consent. Same synthetic fixture as patient.ts. Not live backend evidence.
// Prerequisite: Expo web preview on HW_PATIENT_WEB (default http://localhost:8081). Run from frontend/: node --import tsx tests/screenshots/deliverable1/patient-extra.ts
import type { Page } from "@playwright/test";
import { DESKTOP, MOBILE, context, launch, shot, type Viewport } from "./common.ts";
import { handle, patient } from "./patient-fixture.ts";

const WEB = process.env.HW_PATIENT_WEB ?? "http://localhost:8081";
const browser = await launch();
const notes: string[] = [];
const note = (s: string) => { notes.push(s); console.log("note:", s); };

async function open(viewport: Viewport): Promise<Page> {
  const page = await (await context(browser, viewport)).newPage();
  page.on("pageerror", (e) => note("pageerror: " + e.message.slice(0, 160)));
  page.on("dialog", (d) => { note("dialog shown: " + d.message().slice(0, 120)); void d.accept(); });
  await page.route("**/api/v1/**", handle);
  await page.goto(WEB, { waitUntil: "load", timeout: 120000 });
  await page.getByLabel("Email", { exact: true }).waitFor({ timeout: 120000 });
  await page.getByLabel("Email", { exact: true }).fill(patient.email);
  await page.getByLabel("Password", { exact: true }).fill("Synthetic passphrase 4471!");
  await page.getByRole("button", { name: "Sign in", exact: true }).first().click();
  await page.getByRole("heading", { name: /^Good (morning|afternoon|evening)/ }).waitFor({ timeout: 60000 });
  await page.waitForTimeout(2000);
  return page;
}
async function go(page: Page, viewport: Viewport, name: string) {
  const direct = page.getByRole("button", { name, exact: true });
  if (viewport === MOBILE && !(await direct.first().isVisible().catch(() => false))) { await page.getByRole("button", { name: "Open menu" }).first().click(); await page.waitForTimeout(400); }
  await direct.first().click(); await page.waitForTimeout(1500);
}
const click = async (page: Page, name: string | RegExp, role: "button" | "radio" | "checkbox" | "tab" = "button") => {
  const el = page.getByRole(role, { name, exact: typeof name === "string" }).first();
  if (!(await el.isVisible().catch(() => false))) { note(`not visible: ${role} ${String(name)}`); return false; }
  await el.scrollIntoViewIfNeeded(); await el.click(); await page.waitForTimeout(700); return true;
};
const toView = (page: Page, text: string | RegExp) => page.getByText(text).first().scrollIntoViewIfNeeded().catch(() => note("text not found: " + String(text)));

for (const viewport of [DESKTOP, MOBILE]) {
  const D = viewport === DESKTOP;
  const S = (page: Page, name: string, caption: string, keepScroll = false) => shot(page, "patient", viewport, name, caption, { keepScroll });

  // Records: hospital-name search (client side over loaded records) and server-side hospital, category and date filters.
  let page = await open(viewport);
  await go(page, viewport, "Records");
  await page.getByRole("textbox", { name: "Search loaded records" }).fill("Riverside");
  await page.waitForTimeout(800);
  await S(page, "21-records-search-hospital", "Patient web: records searched by hospital name (\"Riverside\")");
  await page.getByRole("textbox", { name: "Search loaded records" }).fill("");
  await click(page, /^Filters/);
  await page.getByRole("textbox", { name: "Hospital filter" }).fill("Synthetic General Hospital");
  await page.getByRole("textbox", { name: "Uploaded from (e.g. 2026-11-09)" }).fill("2026-09-01");
  await page.getByRole("textbox", { name: "Uploaded to (e.g. 2026-11-09)" }).fill("2026-11-30");
  if (D) await S(page, "22-records-filter-panel", "Patient web: record filter panel with hospital and upload-date range entered", true);
  await click(page, "Apply filters / refresh");
  await click(page, "Done");
  await page.waitForTimeout(1200);
  const lab = page.getByRole("button", { name: /Lab report/ }).first();
  if (await lab.isVisible().catch(() => false)) await lab.click(); else await page.getByText(/^Lab report \d/).first().click().catch(() => note("lab chip not clickable"));
  await page.waitForTimeout(1200);
  await S(page, "23-records-filters-active", "Patient web: records filtered by hospital, upload-date range and Lab report category, with removable filter chips");
  await page.context().close();

  // Upload: scanned file selected, then the post-upload checks (text extraction status, rules-based category suggestion, suggested date awaiting confirmation).
  page = await open(viewport);
  await go(page, viewport, "Upload");
  const chooser = page.waitForEvent("filechooser", { timeout: 10000 }).catch(() => null);
  await page.getByRole("button", { name: "Choose PDF, JPG, JPEG or PNG" }).first().click();
  const fc = await chooser;
  if (fc) await fc.setFiles({ name: "Synthetic-CBC-scan.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n% synthetic scanned report placeholder\n%%EOF\n") });
  else note("no file chooser opened");
  await page.waitForTimeout(1000);
  await S(page, "24-upload-file-selected", "Patient web: scanned PDF selected for upload; the server-side checks to follow are listed beside the form");
  await click(page, /^Upload original/);
  await page.getByText("Enter the hospital or lab name.").first().scrollIntoViewIfNeeded().catch(() => note("no client validation message"));
  await S(page, "24b-upload-input-validation", "Patient web: upload blocked by input validation until the hospital or lab is entered", true);
  await page.getByPlaceholder("Where the report is from").first().fill("Synthetic General Hospital").catch(() => note("no hospital field"));
  await click(page, /^Upload original/);
  await page.getByText("Original uploaded.").waitFor({ timeout: 20000 }).catch(() => note("upload completion not shown"));
  await page.waitForTimeout(3000);
  await S(page, "25-upload-ocr-validation", "Patient web: after upload, server-confirmed storage, text-extraction (OCR) status and a rules-based category suggestion awaiting the patient's decision");
  await toView(page, /suggest/i);
  await toView(page, /Text extraction/);
  await S(page, "26-upload-date-confirmation", "Patient web: extraction status and the document date suggested from extracted text, shown as unconfirmed until the patient checks it", true);
  await page.context().close();

  // Profile: allergies, family medical history, guardian.
  page = await open(viewport);
  await go(page, viewport, "Profile");
  for (const [tab, name, caption] of [
    ["Allergies", "27-profile-allergies", "Patient web: patient-reported allergies with category, reaction, severity and status (not clinically verified)"],
    ["Family medical history", "28-profile-family-history", "Patient web: patient-reported family medical history by relative, condition and age at onset"],
    ["Guardian", "29-profile-guardian", "Patient web: guardian management showing an active guardian and invitation controls"],
  ] as const) {
    if (!(await click(page, tab, "tab"))) await click(page, tab);
    await page.waitForTimeout(800);
    await S(page, name, caption);
  }
  await page.context().close();

  // Sharing: restricted consent (selected records) with QR code, then full-access consent with a unique link.
  page = await open(viewport);
  await go(page, viewport, "Sharing");
  for (const f of ["CBC-and-metabolic-panel-Nov-2026.pdf", "Lipid-profile-Oct-2026.pdf"]) await page.getByText(f).first().click().catch(() => note("record not selectable: " + f));
  await click(page, "Include my allergies", "checkbox") || await click(page, /Include my allergies/);
  await click(page, "QR code", "radio") || await click(page, "QR code");
  await toView(page, "Review and create");
  await S(page, "30-share-restricted-setup", "Patient web: restricted-access consent with two selected records, allergies included, QR code method", true);
  await click(page, /^Create selected-record share/);
  await page.waitForTimeout(1500);
  await page.getByLabel(/share QR c/).first().scrollIntoViewIfNeeded().catch(() => note("QR image not found"));
  await S(page, "31-share-qr-created", "Patient web: QR code generated for in-person doctor access to the selected records (synthetic share reference)", true);
  await page.context().close();

  page = await open(viewport);
  await go(page, viewport, "Sharing");
  await click(page, "All records now", "radio") || await click(page, "All records now");
  await click(page, "Link", "radio") || await click(page, "Link");
  await toView(page, /choose Selected records instead/);
  await S(page, "32-share-full-access-setup", "Patient web: full-access consent option, with the warning that every current record will be shared", true);
  await click(page, /^Create full-access share/);
  await page.waitForTimeout(1500);
  const created = await page.getByRole("button", { name: "Copy link for the share you just created" }).first().isVisible().catch(() => false);
  if (created) { await page.getByRole("button", { name: "Copy link for the share you just created" }).first().scrollIntoViewIfNeeded(); await S(page, "33-share-link-created", "Patient web: unique sharing link created for remote consultation, with copy and revoke controls", true); }
  else note(`${D ? "desktop" : "mobile"}: full-access share creation did not complete in the web preview (confirmation dialog)`);
  await page.context().close();
}
await browser.close();
console.log("NOTES:\n" + notes.join("\n"));
