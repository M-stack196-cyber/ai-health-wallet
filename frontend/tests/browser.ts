// One place that decides which Chrome/Chromium the browser tests and screenshot scripts launch.
// Order: 1) HW_CHROME (must exist, otherwise a clear error, never a silent fallback)
//        2) a Chrome/Chromium installed in the usual place for this operating system
//        3) the browser Playwright manages (installed with `npx playwright install chromium`)
// If none is found, it throws an error that says what was checked and how to fix it.
import { existsSync } from "node:fs";
import { chromium } from "@playwright/test";

const KNOWN: Record<string, string[]> = {
  darwin: [
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
  ],
  linux: [
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/snap/bin/chromium",
  ],
};

export interface ResolveInput {
  env?: Record<string, string | undefined>;
  platform?: string;
  exists?: (path: string) => boolean;
  /** Path of Playwright's managed Chromium, or undefined when it is unavailable. */
  managed?: () => string | undefined;
}

export function resolveBrowser(input: ResolveInput = {}): string {
  const env = input.env ?? process.env;
  const platform = input.platform ?? process.platform;
  const exists = input.exists ?? existsSync;
  const managed = input.managed ?? (() => { try { return chromium.executablePath(); } catch { return undefined; } });

  const explicit = env.HW_CHROME?.trim();
  if (explicit) {
    if (exists(explicit)) return explicit;
    throw new Error(`HW_CHROME is set but no file exists at that path (${explicit}). Fix the path or unset HW_CHROME.`);
  }
  const candidates = KNOWN[platform] ?? [];
  const found = candidates.find((path) => exists(path));
  if (found) return found;
  const bundled = managed();
  if (bundled && exists(bundled)) return bundled;
  throw new Error(
    "No Chrome or Chromium browser was found. " +
      `Checked HW_CHROME (not set), ${candidates.length ? candidates.join(", ") : `no known paths for platform "${platform}"`}, ` +
      "and Playwright's managed Chromium. Fix: install Google Chrome, set HW_CHROME to the browser file, " +
      "or run `npx playwright install chromium` from frontend/.",
  );
}

let cached: string | undefined;
/** Browser file to pass to chromium.launch({ executablePath }). Resolved once per process. */
export function browserPath(): string {
  return (cached ??= resolveBrowser());
}
