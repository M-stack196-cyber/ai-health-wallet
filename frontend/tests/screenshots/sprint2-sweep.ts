// Layout sweep on the LOCAL synthetic stack: 25 widths, every patient screen, light and dark. Measures only (no screenshots): page overflow sideways,
// controls under 24px (WCAG 2.2 target size minimum), controls under 44px (the project's touch goal, informational) and script errors.
// Usage (from frontend/): HW_ACCOUNT=<json> HW_OUT=<file.json> HW_THEMES=light,dark node --import tsx tests/screenshots/sprint2-sweep.ts
import { chromium, type Page } from "@playwright/test";
import { browserPath } from "../browser.ts";
import { readFile, writeFile } from "node:fs/promises";

const WEB = process.env.HW_PATIENT_WEB ?? "http://localhost:8081";
const widths = [320, 340, 360, 375, 390, 414, 430, 480, 540, 600, 680, 768, 820, 900, 1024, 1100, 1200, 1280, 1366, 1440, 1600, 1680, 1920, 2200, 2560];
const themes = (process.env.HW_THEMES ?? "light,dark").split(",") as ("light" | "dark")[];
const screens = ["Home", "Records", "Upload", "Timeline", "Summaries", "Updates", "Ask records", "Sharing", "Profile"];
const { email, password } = JSON.parse(await readFile(process.env.HW_ACCOUNT!, "utf8"));

async function open(page: Page, name: string) {
  for (const role of ["button", "tab"] as const) {
    const el = page.getByRole(role, { name, exact: true }).first();
    if (await el.isVisible().catch(() => false)) { await el.click(); return true; }
  }
  const menu = page.getByRole("button", { name: "Open menu", exact: true }).first();
  if (await menu.isVisible().catch(() => false)) {
    await menu.click(); await page.waitForTimeout(350);
    const item = page.getByRole("button", { name, exact: true }).last();
    if (await item.isVisible().catch(() => false)) { await item.click(); return true; }
  }
  return false;
}
const browser = await chromium.launch({ executablePath: browserPath(), args: ["--no-sandbox"] });
const rows: Record<string, unknown>[] = [];
for (const scheme of themes) {
  const context = await browser.newContext({ colorScheme: scheme, viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message.slice(0, 120)));
  await page.goto(WEB, { waitUntil: "load", timeout: 120000 });
  await page.getByLabel("Email", { exact: true }).fill(email); await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.getByText("Recent records").first().waitFor({ timeout: 60000 });
  for (const width of widths) {
    await page.setViewportSize({ width, height: width < 600 ? 800 : 900 }); await page.waitForTimeout(500);
    for (const name of screens) {
      const reached = name === "Home" ? (await open(page, "Home"), true) : await open(page, name);
      await page.waitForTimeout(1300);
      const m = await page.evaluate(() => {
        const all = [...document.querySelectorAll<HTMLElement>("button,a,[role=button],[role=tab],[role=radio],[role=checkbox],input,select")].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== "hidden"; });
        return { overflowX: document.documentElement.scrollWidth - window.innerWidth, under24: all.filter((e) => { const r = e.getBoundingClientRect(); return r.height < 24 || r.width < 24; }).length, under44: all.filter((e) => { const r = e.getBoundingClientRect(); return r.height < 44; }).length, controls: all.length };
      });
      rows.push({ scheme, width, screen: name, reached, ...m });
    }
  }
  if (errors.length) rows.push({ scheme, pageErrors: errors });
  await context.close();
}
await browser.close();
await writeFile(process.env.HW_OUT!, JSON.stringify(rows, null, 1));
const bad = rows.filter((r) => (r.overflowX as number) > 0 || (r.under24 as number) > 0 || r.reached === false || r.pageErrors);
console.log(`${rows.length} measurements, ${bad.length} with findings; controls under 44px (informational) in ${rows.filter((r) => (r.under44 as number) > 0).length} of them`);
for (const b of bad.slice(0, 30)) console.log(JSON.stringify(b));
