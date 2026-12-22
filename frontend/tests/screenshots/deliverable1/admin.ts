// Admin portal screenshots on the synthetic fixture backend from tests/admin.browser.ts (Playwright route mocks). Not live backend evidence.
// The fixture code is extracted from that test at run time so there is one source of truth; the generated file is removed afterwards.
// Prerequisite: admin Vite dev server on HW_ADMIN_WEB (default http://127.0.0.1:5174). Run from frontend/: node --import tsx tests/screenshots/deliverable1/admin.ts
import { readFile, writeFile, rm } from "node:fs/promises";
import type { Page } from "@playwright/test";
import { DESKTOP, MOBILE, context, launch, shot, type Viewport } from "./common.ts";

const WEB = process.env.HW_ADMIN_WEB ?? "http://127.0.0.1:5174";
const src = (await readFile(new URL("../../admin.browser.ts", import.meta.url), "utf8")).split("\n");
const start = src.findIndex((l) => l.startsWith("const ADMIN = "));
const hooksFrom = src.findIndex((l) => l.startsWith("before(async"));
const hooksTo = src.findIndex((l) => l.startsWith("interface Options"));
const end = src.findIndex((l) => l.startsWith("const noStorage"));
if ([start, hooksFrom, hooksTo, end].some((n) => n < 0)) throw new Error("tests/admin.browser.ts layout changed; update the extractor.");
const gen = new URL("./_admin-fixture.gen.ts", import.meta.url);
await writeFile(gen, [
  "// GENERATED from tests/admin.browser.ts by admin.ts. Do not edit or commit.",
  'import { expect, type Page } from "@playwright/test";',
  "let browser: any, origin = \"\";",
  "export function init(b: any, o: string) { browser = b; origin = o; }",
  ...src.slice(start, hooksFrom), ...src.slice(hooksTo, end),
  "export { setup, login, signIn, ADMIN };",
].join("\n"));
const fx = await import(gen.href);
const browser = await launch();

try {
  for (const viewport of [DESKTOP, MOBILE]) {
    // The fixture's setup() creates its own context; give it a wrapper browser that applies our viewport and scale.
    fx.init({ newContext: () => context(browser, viewport) }, WEB);
    const { page } = (await fx.setup()) as { page: Page };
    await page.getByLabel("Email").waitFor({ timeout: 30000 });
    const S = (name: string, caption: string, full = false) => shot(page, "admin", viewport, name, caption, { full });
    await S("01-sign-in", "Admin portal: administrator sign-in");
    await page.getByLabel("Email").fill(fx.ADMIN.email);
    await page.getByLabel("Password", { exact: true }).fill(fx.ADMIN.password);
    await S("02-sign-in-filled", "Admin portal: sign-in with synthetic administrator credentials (password masked)");
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.getByRole("heading", { name: "Patient accounts" }).waitFor({ timeout: 20000 });
    await page.waitForTimeout(800);
    await S("03-patient-accounts", "Admin portal: patient account management (account metadata only, no medical content)", viewport === MOBILE);
    await page.getByRole("button", { name: "Open Amara Okafor" }).click(); await page.waitForTimeout(800);
    await S("04-patient-detail", "Admin portal: patient account detail showing account metadata only, with the suspend control", viewport === MOBILE);
    const go = async (name: string) => {
      const nav = page.getByRole("navigation", { name: "Sections" });
      const b = nav.getByRole("button", { name, exact: true });
      if (!(await b.isVisible().catch(() => false))) {
        const toggle = page.getByRole("button", { name: /menu|sections/i }).first();
        if (await toggle.isVisible().catch(() => false)) { await toggle.click(); await page.waitForTimeout(300); }
      }
      await b.click(); await page.waitForTimeout(1200);
    };
    const screens: [string, string, string][] = [
      ["Processing", "05-processing", "Admin portal: document processing job monitoring with state and failure summaries"],
      ["Guardians", "07-guardians", "Admin portal: guardian invitation status overview"],
      ["Share grants", "08-share-grants", "Admin portal: share grant status overview (no record contents)"],
      ["Deliveries", "09-deliveries", "Admin portal: email and in-app delivery status"],
      ["Settings", "10-settings", "Admin portal: governed settings with CFG approval gates"],
      ["Serious rules", "12-serious-rules", "Admin portal: serious-finding rule registry (pending clinical approval)"],
      ["System health", "13-system-health", "Admin portal: system health checks"],
      ["Audit log", "14-audit-log", "Admin portal: read-only audit log with its chain integrity check result"],
    ];
    for (const [nav, name, caption] of screens) {
      await go(nav);
      await S(name, caption, viewport === MOBILE);
      if (nav === "Processing") {
        const job = page.getByRole("button", { name: /^Open job / }).first();
        if (await job.isVisible().catch(() => false)) { await job.click(); await page.waitForTimeout(800); await S("06-processing-job-detail", "Admin portal: processing job detail with guarded retry action", viewport === MOBILE); }
      }
      if (nav === "Settings") {
        const setting = page.getByRole("button", { name: /^Open setting / }).first();
        if (await setting.isVisible().catch(() => false)) { await setting.click(); await page.waitForTimeout(800); await S("11-setting-detail", "Admin portal: setting version history and approval decision record", viewport === MOBILE); }
      }
    }
    await page.context().close();
  }
} finally {
  await browser.close();
  await rm(gen, { force: true });
}
