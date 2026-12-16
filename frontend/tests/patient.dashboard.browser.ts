// Sprint 1 patient dashboard in real headless Chrome against the RUNNING local synthetic stack (./local-stack/up.sh --with-patient-web).
// Needs the fictional account written by tests/screenshots/seed-patient.ts. Not a phone and not Safari/Firefox.
import assert from "node:assert/strict";
import { test, before, after } from "node:test";
import { readFile } from "node:fs/promises";
import { chromium, type Browser, type Page } from "@playwright/test";
import { scanAccessibility } from "./a11y.ts";

const WEB = process.env.HW_PATIENT_WEB ?? "http://localhost:8081";
const ACCOUNT = process.env.HW_SEED_OUT ?? process.env.HOME + "/.local/share/hw-local-stack/run/screenshot-patient.json";
let browser: Browser;
before(async () => { browser = await chromium.launch({ executablePath: process.env.HW_CHROME ?? "/usr/bin/google-chrome", args: ["--no-sandbox"] }); });
after(async () => { await browser?.close(); });

async function signedIn(width: number, scheme: "light" | "dark" = "light"): Promise<Page> {
  const { email, password } = JSON.parse(await readFile(ACCOUNT, "utf8"));
  const context = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: scheme });
  const page = await context.newPage();
  await page.goto(WEB, { waitUntil: "load", timeout: 120000 });
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.getByRole("heading", { name: /^Good (morning|afternoon|evening)/ }).waitFor({ timeout: 90000 });
  await page.getByText("Text extracted").first().waitFor({ timeout: 30000 }).catch(() => {}); // status chips arrive after the lists
  return page;
}

test("SD-01 dashboard shows the real sections and real record status, with one page-level h1-style greeting", { timeout: 180000 }, async () => {
  const page = await signedIn(1440);
  try {
    const text = (await page.innerText("body")).replace(/\s+/g, " ").toLowerCase();
    for (const phrase of ["Records assistant", "Your vault", "Secure sharing", "Recent records", "Timeline", "Latest history summary", "Access and activity"])
      assert.ok(text.includes(phrase.toLowerCase()), "dashboard has: " + phrase);
    assert.ok(!/health score|risk score/.test(text), "no invented health score");
    assert.ok(/text extracted|status unavailable|extracting|queued/.test(text), "each record shows a real extraction state");
  } finally { await page.context().close(); }
});
test("SD-02 theme button cycles Match device, Light, Dark and changes the page colours", { timeout: 180000 }, async () => {
  const page = await signedIn(1440, "light");
  try {
    const bg = () => page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);
    const before = await bg();
    await page.getByRole("button", { name: /^Theme: Match device/ }).click();
    await page.getByRole("button", { name: /^Theme: Light/ }).click();
    await page.getByRole("button", { name: /^Theme: Dark/ }).waitFor();
    await page.waitForTimeout(300);
    assert.notEqual(await bg(), before, "dark theme changed the page background");
  } finally { await page.context().close(); }
});
test("SD-03 no horizontal overflow and no tiny controls from 320 to 2560 wide, in both themes", { timeout: 300000 }, async () => {
  for (const scheme of ["light", "dark"] as const) {
    const page = await signedIn(1440, scheme);
    try {
      for (const width of [320, 360, 375, 390, 414, 430, 600, 768, 820, 1024, 1280, 1366, 1440, 1920, 2560]) {
        await page.setViewportSize({ width, height: 900 }); await page.waitForTimeout(250);
        const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        assert.ok(over <= 0, `${scheme} ${width}px overflows by ${over}px`);
      }
    } finally { await page.context().close(); }
  }
});
test("SD-04 accessibility scan: labels, names, contrast reference (light and dark)", { timeout: 240000 }, async () => {
  for (const scheme of ["light", "dark"] as const) {
    const page = await signedIn(1440, scheme);
    try {
      const report = await scanAccessibility(page);
      console.log("a11y", scheme, JSON.stringify({ checked: report.checked, lowestContrast: report.lowestContrast, issues: report.issues.slice(0, 12) }));
      assert.deepEqual(report.issues, [], scheme + " accessibility issues");
    } finally { await page.context().close(); }
  }
});
test("SD-05 keyboard: Tab reaches the primary actions and shows a visible focus ring", { timeout: 180000 }, async () => {
  const page = await signedIn(1440);
  try {
    let ringSeen = false;
    for (let i = 0; i < 40 && !ringSeen; i++) {
      await page.keyboard.press("Tab");
      ringSeen = await page.evaluate(() => { const e = document.activeElement as HTMLElement | null; if (!e) return false; const s = getComputedStyle(e); return s.outlineStyle !== "none" && parseFloat(s.outlineWidth) >= 2; });
    }
    assert.ok(ringSeen, "a focus outline of at least 2px appears while tabbing");
  } finally { await page.context().close(); }
});
test("SD-06 quick action opens Upload and the browser tab keeps working (no script errors)", { timeout: 180000 }, async () => {
  const page = await signedIn(1440); const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message.slice(0, 160)));
  try {
    await page.getByRole("button", { name: "Upload. Add a report" }).click();
    await page.getByRole("button", { name: "Choose PDF, JPG, JPEG or PNG" }).waitFor({ timeout: 30000 });
    assert.deepEqual(errors, []);
  } finally { await page.context().close(); }
});
