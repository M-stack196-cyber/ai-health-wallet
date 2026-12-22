// Phase R8: client build, security-setting and measurement checks that need no database.
// Run from frontend/:  node --import tsx --test tests/r8.quality.ts
//
// What this does NOT cover: installed Android/iOS devices, TalkBack/VoiceOver, a deployed stack, load tests
// and usability sessions with people. CFG-10 has no approved numeric thresholds in the repository, so the
// measurements below are recorded, not compared with an invented target.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createServer, type Server } from "node:http";
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, extname } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import { browserPath } from "./browser.ts";

const frontend = fileURLToPath(new URL("..", import.meta.url));
const work = mkdtempSync(join(tmpdir(), "hw-r8-"));
after(() => rmSync(work, { recursive: true, force: true }));

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? files(join(dir, e.name)) : [join(dir, e.name)]);
}
const kb = (n: number) => Math.round(n / 102.4) / 10;
// Patterns that must never appear in a shipped client bundle.
const SECRET_SHAPES: [string, RegExp][] = [
  ["private key block", /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ["AWS access key id", /AKIA[0-9A-Z]{16}/],
  ["bearer token literal", /Bearer [A-Za-z0-9._-]{30,}/],
  ["JWT literal", /eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/],
  ["argon2 hash", /\$argon2id\$/],
];
function assertCleanBundle(dir: string, label: string) {
  const all = files(dir);
  assert.ok(all.length > 0, label + " produced no files");
  assert.deepEqual(all.filter((f) => f.endsWith(".map")), [], label + " must not ship source maps");
  assert.deepEqual(all.filter((f) => /(^|\/)\.env/.test(f)), [], label + " must not ship .env files");
  for (const file of all) {
    const text = readFileSync(file).toString("latin1");
    for (const [name, pattern] of SECRET_SHAPES) assert.ok(!pattern.test(text), label + ": " + name + " found in " + file);
  }
  return all;
}

test("R8-BUILD-01 patient mobile app exports Android and iOS bundles with no source maps, .env files or secret-shaped strings", () => {
  const out = join(work, "mobile");
  const run = spawnSync("npx", ["expo", "export", "--platform", "android", "--platform", "ios", "--max-workers", "2", "--output-dir", out], {
    cwd: join(frontend, "apps/patient"),
    env: { ...process.env, CI: "1", EXPO_NO_TELEMETRY: "1", EXPO_PUBLIC_API_URL: "https://api.example.invalid" },
    encoding: "utf8", timeout: 480000,
  });
  assert.equal(run.status, 0, "expo export failed: " + (run.stderr || run.stdout).slice(-600));
  const all = assertCleanBundle(out, "mobile export");
  const sizes: Record<string, number> = {};
  for (const platform of ["android", "ios"]) {
    const bundles = all.filter((f) => f.includes("/js/" + platform + "/"));
    assert.equal(bundles.length, 1, platform + " must have exactly one JavaScript bundle");
    sizes[platform] = kb(statSync(bundles[0]).size);
  }
  console.log("R8_MOBILE_BUNDLE_KB " + JSON.stringify(sizes));
});

test("R8-BUILD-02 mobile app settings: secure storage, HTTPS-only API, screen-capture blocking, no backup, no plain storage of tokens", async () => {
  const app = join(frontend, "apps/patient");
  const config = JSON.parse(readFileSync(join(app, "app.json"), "utf8")).expo;
  assert.equal(config.android.allowBackup, false, "Android backup must stay off");
  assert.deepEqual(config.platforms.sort(), ["android", "ios", "web"]);
  assert.ok(config.plugins.includes("expo-secure-store"));
  assert.equal(config.updates.enabled, false, "over-the-air updates stay off");
  const platform = readFileSync(join(app, "src/platform.ts"), "utf8");
  assert.match(platform, /WHEN_UNLOCKED_THIS_DEVICE_ONLY/, "refresh credential uses device-only secure storage");
  assert.match(platform, /startsWith\("https:\/\/"\)/, "API address must be HTTPS");
  assert.match(platform, /__DEV__/, "plain HTTP only in development");
  const entry = readFileSync(join(app, "App.tsx"), "utf8");
  assert.match(entry, /preventScreenCaptureAsync/, "screen capture is blocked while signed in");
  assert.match(entry, /allowScreenCaptureAsync/, "and released on sign-out");
  const sources = files(join(app, "src")).concat(join(app, "App.tsx")).filter((f) => /\.(ts|tsx)$/.test(f) && !f.endsWith(".test.tsx"));
  // The ONE exception (Sprint 1.1): the web theme choice. That file may use localStorage, but only for the single key
  // "hw-theme-preference" holding the word light or dark, and nothing else in it may touch any other storage.
  const themeStore = join(app, "src/themeStore.web.ts");
  const nativeThemeStore = join(app, "src/themeStore.ts");
  // The SECOND and only other exception (Sprint 7.2A, owner decision): the web store for pending email-code challenge metadata.
  // It is not simply skipped. It is held to the stricter checks right below this loop, and every other file stays under this ban.
  const challengeWeb = join(app, "src/authChallengeStore.web.ts");
  for (const file of sources.filter((f) => f !== themeStore && f !== challengeWeb)) {
    const text = readFileSync(file, "utf8");
    assert.ok(!/AsyncStorage|localStorage|sessionStorage/.test(text), file + " must not use plain storage");
  }
  assert.ok(sources.includes(challengeWeb), "the approved challenge web store must exist where the policy expects it");
  const challengeCode = readFileSync(challengeWeb, "utf8").split("\n").filter((line) => !line.trim().startsWith("//")).join("\n");
  assert.equal(challengeCode.match(/sessionStorage/g)?.length, 1, "challenge web store touches session storage in exactly one place");
  assert.match(challengeCode, /createAuthChallengeStore\(\(\) => window\.sessionStorage\)/, "and only through the shared, validated store");
  assert.ok(!/localStorage|AsyncStorage|document\.cookie|indexedDB|SecureStore|caches\b|getItem\(|setItem\(|removeItem\(/.test(challengeCode),
    "challenge web store has no other storage and no direct reads or writes");
  assert.ok(!/token|password|email|otp|refresh|guardian|patient|medical|record|JSON\./i.test(challengeCode),
    "challenge web store names no sensitive data and does no parsing of its own");
  assert.ok(challengeCode.split("\n").length < 15, "challenge web store stays tiny");
  // The shared schema: exactly one key, exactly four non-secret fields, exactly two purposes, no other storage anywhere in it.
  const schemaPath = join(app, "src/authChallengeStore.types.ts");
  const schemaText = readFileSync(schemaPath, "utf8");
  assert.ok(!/AsyncStorage|localStorage|sessionStorage|document\.cookie|indexedDB/.test(schemaText), "the shared schema file touches no storage itself");
  const schema = (await import(schemaPath)) as typeof import("../apps/patient/src/authChallengeStore.types.ts");
  assert.equal(schema.AUTH_CHALLENGE_STORAGE_KEY, "health-wallet-auth-challenge-v1");
  assert.deepEqual([...schema.AUTH_CHALLENGE_FIELDS], ["challenge_id", "expires_at", "purpose", "resend_at"]);
  assert.deepEqual([...schema.AUTH_CHALLENGE_PURPOSES], ["verify_email", "reset_password"]);
  const sample = { purpose: "verify_email", challenge_id: "0f8fad5b-d9cb-469f-a165-70867728950e", expires_at: Date.now() + 1000, resend_at: Date.now() + 1000 };
  assert.doesNotThrow(() => schema.validateAuthChallenge(sample));
  for (const extra of ["email", "otp", "token", "password", "access_token", "refresh_token", "reset_token"])
    assert.throws(() => schema.validateAuthChallenge({ ...sample, [extra]: "x" }), /invalid/, "the schema must reject an extra " + extra + " field");
  const store = readFileSync(themeStore, "utf8");
  assert.deepEqual([...store.matchAll(/(?:getItem|setItem|removeItem)\(([^,)]*)/g)].map((m) => m[1].trim()), ["KEY", "KEY", "KEY"], "theme store touches only its one key");
  assert.match(store, /const KEY = "hw-theme-preference";/);
  assert.match(store, /value === "light" \|\| value === "dark"/, "only the words light or dark are read back");
  const code = store.split("\n").filter((line) => !line.trim().startsWith("//")).join("\n"); // comments may explain what is NOT stored
  assert.ok(!/sessionStorage|AsyncStorage|document\.cookie|indexedDB|token|password|email/i.test(code), "theme store holds nothing but the theme word");
  assert.ok(store.split("\n").length < 40, "theme store stays tiny");
  // Sprint 3: the phone theme store is one tiny private file holding only the word light or dark. Same rules as the web one.
  const native = readFileSync(nativeThemeStore, "utf8");
  const nativeCode = native.split("\n").filter((line) => !line.trim().startsWith("//")).join("\n");
  assert.match(native, /"theme-preference\.txt"/, "phone theme store uses its one file");
  assert.match(native, /value === "light" \|\| value === "dark"/, "only the words light or dark are read back");
  assert.ok(!/SecureStore|AsyncStorage|fetch\(|token|password|email|session/i.test(nativeCode), "phone theme store holds nothing but the theme word");
  assert.ok(native.split("\n").length < 40, "phone theme store stays tiny");
});

test("R8-BUILD-03 mobile colours: the palette meets the 4.5:1 WCAG AA reference for text on both backgrounds", () => {
  const source = readFileSync(join(frontend, "apps/patient/src/ui.tsx"), "utf8");
  const block = source.match(/export const palette = \{([\s\S]*?)\};/)![1];
  const palette = Object.fromEntries([...block.matchAll(/(\w+):\s*"(#[0-9a-fA-F]{3,6})"/g)].map((m) => [m[1], m[2]]));
  const lum = (hex: string) => {
    const h = hex.length === 4 ? "#" + [...hex.slice(1)].map((c) => c + c).join("") : hex;
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
      .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (a: string, b: string) => {
    const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
    return Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100;
  };
  const measured: Record<string, number> = {};
  for (const text of ["ink", "muted", "green", "amber"])
    for (const background of ["background", "paper"]) {
      measured[text + " on " + background] = ratio(palette[text], palette[background]);
      assert.ok(measured[text + " on " + background] >= 4.5, text + " on " + background + " = " + measured[text + " on " + background]);
    }
  assert.ok(ratio("#ffffff", palette.green) >= 4.5, "white text on the green button");
  console.log("R8_MOBILE_CONTRAST " + JSON.stringify(measured));
});

const staticTypes: Record<string, string> = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml" };
function serve(root: string): Promise<{ server: Server; origin: string }> {
  const server = createServer((req, res) => {
    const path = new URL(req.url ?? "/", "http://x").pathname;
    const file = join(root, path === "/" ? "index.html" : path);
    try {
      if (!file.startsWith(root)) throw new Error("outside");
      const body = readFileSync(file);
      res.writeHead(200, { "Content-Type": staticTypes[extname(file)] ?? "application/octet-stream", "Cache-Control": "no-store" });
      res.end(body);
    } catch { res.writeHead(404).end(); }
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve({ server, origin: "http://127.0.0.1:" + (server.address() as { port: number }).port })));
}

for (const app of ["doctor", "admin"] as const) {
  test(`R8-BUILD-0${app === "doctor" ? 4 : 5} ${app} web app builds, ships no source maps or secret-shaped strings, and its first screen loads in Chrome (timing recorded, no target applied)`, async () => {
    const out = join(work, app);
    const run = spawnSync("npx", ["vite", "build", "--config", `apps/${app}/vite.config.ts`, "--outDir", out, "--emptyOutDir"], { cwd: frontend, encoding: "utf8", timeout: 240000 });
    assert.equal(run.status, 0, "vite build failed: " + (run.stderr || run.stdout).slice(-600));
    const all = assertCleanBundle(out, app + " build");
    const total = all.reduce((sum, f) => sum + statSync(f).size, 0);
    const { server, origin } = await serve(out);
    const browser = await chromium.launch({ executablePath: browserPath(), headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage"] });
    try {
      const loads: number[] = [];
      for (let i = 0; i < 7; i++) {
        const context = await browser.newContext();
        const page = await context.newPage();
        const start = performance.now();
        await page.goto(origin + "/", { waitUntil: "load" });
        await page.getByRole("heading").first().waitFor();
        loads.push(performance.now() - start);
        const storage = await page.evaluate(() => localStorage.length + sessionStorage.length);
        assert.equal(storage, 0, "nothing is stored in the browser on first load");
        await context.close();
      }
      loads.shift(); // first run warms the browser; not counted
      loads.sort((a, b) => a - b);
      console.log(`R8_WEB_LOAD_${app.toUpperCase()} ` + JSON.stringify({ total_kb: kb(total), runs: loads.length, first_screen_p50_ms: Math.round(loads[Math.floor(loads.length / 2)]), max_ms: Math.round(loads.at(-1)!) }));
    } finally {
      await browser.close();
      server.close();
    }
  });
}
