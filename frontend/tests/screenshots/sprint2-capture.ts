// Sprint 2 screen capture on the LOCAL synthetic stack. One fictional account, every patient screen, chosen sizes and themes.
// Never writes credentials. Usage (from frontend/):
//   HW_ACCOUNT=<account json> HW_OUT=<dir> HW_SIZES=390x844,768x1024,1440x900 HW_THEMES=light,dark HW_SCREENS=Home,Records node --import tsx tests/screenshots/sprint2-capture.ts
import { chromium, firefox, type Page } from "@playwright/test";
import { browserPath } from "../browser.ts";
import { mkdir, readFile, writeFile } from "node:fs/promises";

const WEB = process.env.HW_PATIENT_WEB ?? "http://localhost:8081";
const out = process.env.HW_OUT ?? "/tmp/sprint2-shots/";
const sizes = (process.env.HW_SIZES ?? "390x844,768x1024,1440x900").split(",").map((s) => s.split("x").map(Number) as [number, number]);
const themes = (process.env.HW_THEMES ?? "light,dark").split(",") as ("light" | "dark")[];
const screens = (process.env.HW_SCREENS ?? "Home,Records,Upload,Timeline,Summaries,Updates,Ask records,Sharing,Profile").split(",");
const { email, password } = JSON.parse(await readFile(process.env.HW_ACCOUNT!, "utf8"));
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-");

async function open(page: Page, name: string, width: number) {
  if (name === "Home" && width >= 1) {
    // Home is the default after sign-in, but go back to it when already elsewhere.
  }
  const direct = page.getByRole("button", { name, exact: true }).first();
  if (await direct.isVisible().catch(() => false)) { await direct.click(); return true; }
  const tab = page.getByRole("tab", { name, exact: true }).first();
  if (await tab.isVisible().catch(() => false)) { await tab.click(); return true; }
  const menu = page.getByRole("button", { name: "Open menu", exact: true }).first();
  if (await menu.isVisible().catch(() => false)) {
    await menu.click(); await page.waitForTimeout(400);
    const inMenu = page.getByRole("button", { name, exact: true }).last();
    if (await inMenu.isVisible().catch(() => false)) { await inMenu.click(); return true; }
  }
  return false;
}

await mkdir(out, { recursive: true });
const engine = process.env.HW_BROWSER === "firefox" ? firefox : chromium;
const browser = await engine.launch(engine === chromium ? { executablePath: browserPath(), args: ["--no-sandbox"] } : {});
const report: Record<string, unknown>[] = [];
for (const scheme of themes) for (const [width, height] of sizes) {
  const context = await browser.newContext({ colorScheme: scheme, viewport: { width, height }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message.slice(0, 160)));
  await page.goto(WEB, { waitUntil: "load", timeout: 120000 });
  await page.getByLabel("Email", { exact: true }).waitFor({ timeout: 90000 });
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.getByText("Recent records").first().waitFor({ timeout: 60000 }).catch(() => undefined);
  await page.waitForTimeout(2500);
  for (const name of screens) {
    const reached = name === "Home" ? true : await open(page, name, width);
    await page.waitForTimeout(2800);
    // The full-height shot of the previous screen can leave inner scroll positions behind; start each shot at the top.
    await page.evaluate(() => document.querySelectorAll("*").forEach((e) => { (e as HTMLElement).scrollTop = 0; }));
    const base = `${out}${slug(name)}-${width}x${height}-${scheme}`;
    await page.screenshot({ path: base + "-view.png" });
    const full = await page.evaluate(() => Math.max(...[...document.querySelectorAll("*")].map((e) => (e as HTMLElement).scrollHeight)));
    if (full > height + 40) {
      await page.setViewportSize({ width, height: Math.min(full, 6000) }); await page.waitForTimeout(500);
      await page.screenshot({ path: base + "-full.png" });
      await page.setViewportSize({ width, height });
    }
    const m = await page.evaluate(() => ({
      overflowX: document.documentElement.scrollWidth - window.innerWidth,
      controlsUnder24px: [...document.querySelectorAll<HTMLElement>("button,a,[role=button],[role=tab],input,select")].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && (r.height < 24 || r.width < 24); }).length,
    }));
    report.push({ screen: name, width, height, scheme, reached, ...m });
    if (name !== "Home") await open(page, "Home", width).catch(() => undefined);
  }
  if (errors.length) report.push({ width, scheme, pageErrors: errors });
  await context.close();
}
await browser.close();
await writeFile(out + "checks.json", JSON.stringify(report, null, 1));
const bad = report.filter((r) => (r.overflowX as number) > 0 || (r.controlsUnder24px as number) > 0 || r.reached === false || r.pageErrors);
console.log(`${report.length} captures, ${bad.length} with findings`);
for (const b of bad) console.log(JSON.stringify(b));
