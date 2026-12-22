// Screenshots of the patient dashboard at many sizes, light and dark, on the LOCAL synthetic stack (fictional patient from seed-patient.ts).
// Also records horizontal-overflow and small-touch-target checks per width. Usage (from frontend/):
//   HW_SHOT_LABEL=before node --import tsx tests/screenshots/capture.ts
import { chromium } from "@playwright/test";
import { browserPath } from "../browser.ts";
import { mkdir, readFile, writeFile } from "node:fs/promises";

const WEB = process.env.HW_PATIENT_WEB ?? "http://localhost:8081";
const label = process.env.HW_SHOT_LABEL ?? "after";
const outDir = process.env.HW_SHOT_DIR ?? new URL("../../../docs/evidence/ui/sprint1/" + label + "/", import.meta.url).pathname;
const accountFile = process.env.HW_SEED_OUT ?? process.env.HOME + "/.local/share/hw-local-stack/run/screenshot-patient.json";
const { email, password } = JSON.parse(await readFile(accountFile, "utf8"));
const shots: [string, number, number][] = [
  ["mobile-small-320", 320, 640], ["mobile-360", 360, 740], ["mobile-390", 390, 844], ["mobile-large-430", 430, 932],
  ["tablet-portrait-768", 768, 1024], ["tablet-landscape-1024", 1024, 768], ["laptop-1366", 1366, 768], ["desktop-1440", 1440, 900],
  ["desktop-1920", 1920, 1080], ["desktop-large-2560", 2560, 1440],
];
const sweep = [320, 360, 375, 390, 414, 430, 600, 768, 820, 1024, 1280, 1366, 1440, 1920, 2560];
await mkdir(outDir, { recursive: true });
const browser = await chromium.launch({ executablePath: browserPath(), args: ["--no-sandbox"] });
const report: Record<string, unknown> = { label, when: new Date().toISOString(), widths: [] as unknown[] };
for (const scheme of ["light", "dark"] as const) {
  const context = await browser.newContext({ colorScheme: scheme, viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message.slice(0, 160)));
  await page.goto(WEB, { waitUntil: "load", timeout: 120000 });
  await page.getByLabel("Email", { exact: true }).waitFor({ timeout: 90000 });
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.waitForTimeout(6000); // let the lists and the processing/indexing status load
  for (const [name, width, height] of shots) {
    await page.setViewportSize({ width, height }); await page.waitForTimeout(700);
    await page.screenshot({ path: outDir + scheme + "-" + name + "-viewport.png" });
    // The app scrolls inside one content region, so a browser full-page shot would only show the viewport. Grow the window to the content height instead.
    const full = await page.evaluate(() => Math.max(...[...document.querySelectorAll("*")].map((e) => (e as HTMLElement).scrollHeight)));
    await page.setViewportSize({ width, height: Math.min(Math.max(full, height), 7000) }); await page.waitForTimeout(500);
    await page.screenshot({ path: outDir + scheme + "-" + name + "-full.png" });
  }
  if (scheme === "light") for (const width of sweep) {
    await page.setViewportSize({ width, height: 900 }); await page.waitForTimeout(400);
    const m = await page.evaluate(() => {
      const small = [...document.querySelectorAll<HTMLElement>("button,a,[role=button],input,select")].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && (r.height < 24 || r.width < 24); }).length;
      return { overflowX: document.documentElement.scrollWidth - window.innerWidth, bodyOverflowX: document.body.scrollWidth - window.innerWidth, controlsUnder24px: small };
    });
    (report.widths as unknown[]).push({ width, ...m });
  }
  (report as any)["pageErrors_" + scheme] = errors;
  await context.close();
}
await browser.close();
await writeFile(outDir + "checks.json", JSON.stringify(report, null, 1));
console.log(JSON.stringify(report.widths));
