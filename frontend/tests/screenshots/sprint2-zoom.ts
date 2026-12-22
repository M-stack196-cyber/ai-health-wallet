// Zoom and text-spacing checks on the LOCAL synthetic stack. Playwright cannot press Ctrl-plus, so browser zoom is reproduced the way
// the browser does it: a smaller CSS width with a larger device pixel ratio (200% of a 1280px window = 640 CSS px at ratio 2; 400% = 320 at ratio 4).
// Text spacing follows WCAG 1.4.12 (line height 1.5, letter spacing 0.12em, word spacing 0.16em) injected as an override.
// Usage (from frontend/): HW_ACCOUNT=<json> HW_OUT=<dir> node --import tsx tests/screenshots/sprint2-zoom.ts
import { chromium, type Page } from "@playwright/test";
import { browserPath } from "../browser.ts";
import { mkdir, readFile, writeFile } from "node:fs/promises";

const WEB = process.env.HW_PATIENT_WEB ?? "http://localhost:8081";
const out = process.env.HW_OUT ?? "/tmp/sprint2-zoom/";
const { email, password } = JSON.parse(await readFile(process.env.HW_ACCOUNT!, "utf8"));
const screens = ["Home", "Records", "Upload", "Timeline", "Summaries", "Updates", "Ask records", "Sharing", "Profile"];
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-");
const cases = [
  { name: "zoom-200", width: 640, height: 800, ratio: 2, spacing: false },
  { name: "zoom-400", width: 320, height: 512, ratio: 4, spacing: false },
  { name: "text-spacing", width: 1280, height: 800, ratio: 1, spacing: true },
  { name: "text-spacing-phone", width: 390, height: 844, ratio: 1, spacing: true },
];
const SPACING = "*{line-height:1.5 !important;letter-spacing:0.12em !important;word-spacing:0.16em !important}p,div{margin-bottom:0}";

async function open(page: Page, name: string) {
  for (const role of ["button", "tab"] as const) {
    const el = page.getByRole(role, { name, exact: true }).first();
    if (await el.isVisible().catch(() => false)) { await el.click(); return true; }
  }
  const menu = page.getByRole("button", { name: "Open menu", exact: true }).first();
  if (await menu.isVisible().catch(() => false)) {
    await menu.click(); await page.waitForTimeout(400);
    const item = page.getByRole("button", { name, exact: true }).last();
    if (await item.isVisible().catch(() => false)) { await item.click(); return true; }
  }
  return false;
}

await mkdir(out, { recursive: true });
const browser = await chromium.launch({ executablePath: browserPath(), args: ["--no-sandbox"] });
const report: Record<string, unknown>[] = [];
for (const c of cases) {
  const context = await browser.newContext({ viewport: { width: c.width, height: c.height }, deviceScaleFactor: c.ratio });
  const page = await context.newPage();
  await page.goto(WEB, { waitUntil: "load", timeout: 120000 });
  await page.getByLabel("Email", { exact: true }).waitFor({ timeout: 90000 });
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.getByText("Recent records").first().waitFor({ timeout: 60000 }).catch(() => undefined);
  if (c.spacing) await page.addStyleTag({ content: SPACING });
  await page.waitForTimeout(2000);
  for (const name of screens) {
    const reached = name === "Home" ? true : await open(page, name);
    await page.waitForTimeout(2500);
    await page.evaluate(() => document.querySelectorAll("*").forEach((e) => { (e as HTMLElement).scrollTop = 0; }));
    const m = await page.evaluate(() => {
      const vw = window.innerWidth;
      // Text boxes that are cut off horizontally (not scrollers on purpose) and anything poking past the window edge.
      const clipped = [...document.querySelectorAll<HTMLElement>("*")].filter((e) => {
        const s = getComputedStyle(e); const r = e.getBoundingClientRect();
        if (!r.width || !e.textContent?.trim() || e.children.length) return false;
        return (s.overflow === "hidden" || s.overflowX === "hidden") && e.scrollWidth > e.clientWidth + 2 && s.textOverflow !== "ellipsis" && !s.whiteSpace.includes("nowrap");
      }).length;
      const past = [...document.querySelectorAll<HTMLElement>("button,a,[role=button],[role=tab],input,p,span")].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.right > vw + 2 && !e.closest("[style*='overflow']"); }).length;
      return { overflowX: document.documentElement.scrollWidth - vw, clippedTextBoxes: clipped, elementsPastEdge: past };
    });
    report.push({ case: c.name, screen: name, reached, ...m });
    if (["Records", "Sharing", "Ask records"].includes(name)) await page.screenshot({ path: `${out}${c.name}-${slug(name)}.png` });
    if (name !== "Home") await open(page, "Home").catch(() => undefined);
  }
  await context.close();
}
await browser.close();
await writeFile(out + "checks.json", JSON.stringify(report, null, 1));
const bad = report.filter((r) => (r.overflowX as number) > 0 || (r.clippedTextBoxes as number) > 0 || (r.elementsPastEdge as number) > 0 || !r.reached);
console.log(`${report.length} checks, ${bad.length} with findings`);
for (const b of bad) console.log(JSON.stringify(b));
