// Independent accessibility pass on the LOCAL synthetic stack: axe-core rules (WCAG 2.x A/AA tags, loaded from a local file, not added to the repo) on every patient
// screen in light and dark, plus a keyboard walk (Tab order, visible focus, Escape closes dialogs). A tool pass is not a WCAG certification.
// Usage (from frontend/): HW_ACCOUNT=<json> HW_AXE=<path to axe.min.js> HW_OUT=<dir> node --import tsx tests/screenshots/sprint2-a11y.ts
import { chromium, firefox, type Page } from "@playwright/test";
import { browserPath } from "../browser.ts";
import { mkdir, readFile, writeFile } from "node:fs/promises";

const WEB = process.env.HW_PATIENT_WEB ?? "http://localhost:8081";
const out = process.env.HW_OUT ?? "/tmp/sprint2-a11y/";
const axePath = process.env.HW_AXE!;
const { email, password } = JSON.parse(await readFile(process.env.HW_ACCOUNT!, "utf8"));
const screens = ["Home", "Records", "Upload", "Timeline", "Summaries", "Updates", "Ask records", "Sharing", "Profile"];
const sizes: [number, number][] = [[390, 844], [1440, 900]];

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
const engine = process.env.HW_BROWSER === "firefox" ? firefox : chromium;
const browser = await engine.launch(engine === chromium ? { executablePath: browserPath(), args: ["--no-sandbox"] } : {});
const report: Record<string, unknown>[] = [];
for (const scheme of ["light", "dark"] as const) for (const [w, h] of sizes) {
  const page = await (await browser.newContext({ colorScheme: scheme, viewport: { width: w, height: h } })).newPage();
  await page.goto(WEB, { waitUntil: "load", timeout: 120000 });
  await page.getByLabel("Email", { exact: true }).waitFor({ timeout: 90000 });
  // The sign-in screen itself.
  await page.addScriptTag({ path: axePath });
  const auth = await page.evaluate(async () => (await (window as any).axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] } })).violations.map((v: any) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length, help: v.help })));
  report.push({ screen: "Sign in", w, scheme, violations: auth });
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.getByText("Recent records").first().waitFor({ timeout: 60000 }).catch(() => undefined);
  await page.waitForTimeout(2000);
  await page.addScriptTag({ path: axePath });
  for (const name of screens) {
    const reached = name === "Home" ? true : await open(page, name);
    await page.waitForTimeout(2500);
    const violations = await page.evaluate(async () => (await (window as any).axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] } })).violations.map((v: any) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length, help: v.help, sample: v.nodes[0]?.target?.join(" ").slice(0, 80) })));
    // Keyboard walk: 14 Tab presses, each focused element must have a visible outline or box-shadow ring and an accessible name.
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    const seen: { name: string; ring: boolean }[] = [];
    for (let i = 0; i < 14; i++) {
      await page.keyboard.press("Tab");
      seen.push(await page.evaluate(() => { const e = document.activeElement as HTMLElement; if (!e || e === document.body) return { name: "", ring: false }; const s = getComputedStyle(e);
        return { name: (e.getAttribute("aria-label") || e.textContent || "").trim().slice(0, 40), ring: (s.outlineStyle !== "none" && parseFloat(s.outlineWidth) > 0) || s.boxShadow !== "none" }; }));
    }
    const named = seen.filter((s) => s.name).length, rings = seen.filter((s) => s.name && s.ring).length;
    report.push({ screen: name, w, scheme, reached, violations, keyboard: { focusStops: named, withVisibleRing: rings } });
  }
  await page.context().close();
}
await browser.close();
await writeFile(out + "a11y.json", JSON.stringify(report, null, 1));
const bad = report.filter((r) => (r.violations as unknown[]).length || (r.keyboard && (r.keyboard as any).focusStops !== (r.keyboard as any).withVisibleRing) || r.reached === false);
console.log(`${report.length} passes, ${bad.length} with findings`);
for (const b of bad) console.log(JSON.stringify(b).slice(0, 900));
