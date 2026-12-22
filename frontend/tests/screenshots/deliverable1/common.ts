// Deliverable 1 UI screenshots: shared helpers. Synthetic fixtures only (Playwright route mocks); no backend, database or real data.
// Output: docs/evidence/deliverable-1-ui/<app>/<viewport>/NN-name.png, plus a manifest line per shot for SCREENSHOT_INDEX.md.
import { chromium, type Browser, type BrowserContext, type Page, type Route } from "@playwright/test";
import { appendFile, mkdir } from "node:fs/promises";
import { browserPath } from "../../browser.ts";

export const OUT = new URL("../../../../docs/evidence/deliverable-1-ui/", import.meta.url).pathname;
export const DESKTOP = { width: 1440, height: 1000 };
export const MOBILE = { width: 390, height: 844 };
export type Viewport = typeof DESKTOP;

export async function launch(): Promise<Browser> {
  // Shared resolver (tests/browser.ts): HW_CHROME, then an installed Chrome, then Playwright's managed Chromium.
  return chromium.launch({ headless: true, executablePath: browserPath() });
}
export async function context(browser: Browser, viewport: Viewport, scheme: "light" | "dark" = "light"): Promise<BrowserContext> {
  return browser.newContext({ viewport, deviceScaleFactor: 2, colorScheme: scheme, reducedMotion: "reduce", acceptDownloads: true,
    ...(viewport.width < 600 ? { isMobile: true, hasTouch: true } : {}) });
}
export const json = (route: Route, status: number, value: unknown, origin = "*") =>
  route.fulfill({ status, contentType: "application/json", body: JSON.stringify(value),
    headers: { "cache-control": "no-store", "access-control-allow-origin": origin, "access-control-allow-headers": "*", "access-control-allow-methods": "*" } });

/** Saves one screenshot and records it in manifest.jsonl (app, viewport, file, caption). */
export async function shot(page: Page, app: string, viewport: Viewport, name: string, caption: string, opts: { full?: boolean; fullOnly?: boolean; keepScroll?: boolean } = {}) {
  const kind = viewport.width < 600 ? "mobile-390x844" : "desktop-1440x1000";
  const dir = OUT + app + "/" + kind + "/";
  await mkdir(dir, { recursive: true });
  await page.evaluate(() => document.fonts?.ready).catch(() => {});
  if (!opts.keepScroll) await page.evaluate(() => { window.scrollTo(0, 0); document.querySelectorAll("*").forEach((e) => { if (e.scrollTop) e.scrollTop = 0; }); });
  await page.waitForTimeout(400);
  // Always a viewport-sized shot; with full, also a full-page scroll capture saved as <name>-fullpage.png.
  for (const [file, fullPage] of [...(opts.fullOnly ? [] : [[name, false]]), ...(opts.full || opts.fullOnly ? [[name + "-fullpage", true]] : [])] as [string, boolean][]) {
    await page.screenshot({ path: dir + file + ".png", fullPage, animations: "disabled", caret: "hide" });
    await appendFile(OUT + "manifest.jsonl", JSON.stringify({ app, viewport: kind, file: app + "/" + kind + "/" + file + ".png", caption: caption + (fullPage ? " (full-page scroll capture)" : ""), fullPage }) + "\n");
    console.log("saved", app + "/" + kind + "/" + file + ".png");
  }
}
