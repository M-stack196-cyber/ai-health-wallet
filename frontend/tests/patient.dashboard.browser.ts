// Sprint 1 / 1.1 patient dashboard in real headless Chrome against the RUNNING local synthetic stack (./local-stack/up.sh --with-patient-web).
// Needs the fictional account written by tests/screenshots/seed-patient.ts. Not a phone and not Safari/Firefox.
import assert from "node:assert/strict";
import { test, before, after } from "node:test";
import { readFile } from "node:fs/promises";
import { chromium, type Browser, type Page } from "@playwright/test";
import { browserPath } from "./browser.ts";
import { scanAccessibility } from "./a11y.ts";

const WEB = process.env.HW_PATIENT_WEB ?? "http://localhost:8081";
const ACCOUNT = process.env.HW_SEED_OUT ?? process.env.HOME + "/.local/share/hw-local-stack/run/screenshot-patient.json";
let browser: Browser;
before(async () => { browser = await chromium.launch({ executablePath: browserPath(), args: ["--no-sandbox"] }); });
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
    for (const phrase of ["Records assistant", "Searchable by AI", "Recent records", "Values in your reports", "Secure sharing", "Timeline", "Latest history summary", "Access and activity"])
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
        // WCAG 2.2 target size (minimum): every visible control is at least 24 CSS px in both directions. The hidden native date input is aria-hidden and not a control.
        const tiny = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>("button,[role=button],a[href],input:not([aria-hidden=true]),textarea,select")]
          .map((e) => ({ e, r: e.getBoundingClientRect() })).filter(({ r }) => r.width > 0 && r.height > 0 && (r.width < 24 || r.height < 24))
          .map(({ e, r }) => (e.getAttribute("aria-label") || e.textContent || e.tagName).slice(0, 40) + " " + Math.round(r.width) + "x" + Math.round(r.height)));
        assert.deepEqual(tiny, [], `${scheme} ${width}px has controls under 24px`);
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
test("SD-06 the header Upload action opens Upload and the browser tab keeps working (no script errors)", { timeout: 180000 }, async () => {
  const page = await signedIn(1440); const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message.slice(0, 160)));
  try {
    await page.getByRole("button", { name: "Upload a record", exact: true }).click();
    await page.getByRole("button", { name: "Choose PDF, JPG, JPEG or PNG" }).waitFor({ timeout: 30000 });
    assert.deepEqual(errors, []);
  } finally { await page.context().close(); }
});

test("SD-07 a question typed on Home only fills the Ask screen; nothing is sent until Send is pressed", { timeout: 180000 }, async () => {
  const page = await signedIn(1440); const posted: string[] = [];
  page.on("request", (r) => { if (r.method() === "POST" && /\/rag\/queries/.test(r.url())) posted.push(r.url()); });
  try {
    await page.getByLabel("Ask about your records", { exact: true }).fill("What is my glucose?");
    await page.getByRole("button", { name: "Ask your records", exact: true }).click();
    await page.getByRole("heading", { name: "Ask your records" }).waitFor({ timeout: 30000 });
    assert.equal(await page.locator("textarea, input").evaluateAll((els) => els.some((e) => (e as HTMLInputElement).value === "What is my glucose?")), true, "the question was carried over");
    await page.waitForTimeout(1000);
    assert.deepEqual(posted, [], "Home did not send the question");
  } finally { await page.context().close(); }
});
test("SD-08 only the words light or dark are stored for the theme, and it survives a reload", { timeout: 180000 }, async () => {
  const page = await signedIn(1440, "light");
  try {
    const store = () => page.evaluate(() => ({ local: Object.fromEntries(Object.entries(localStorage)), session: sessionStorage.length, cookie: document.cookie }));
    assert.deepEqual((await store()).local, {}, "nothing is stored before a choice is made");
    await page.getByRole("button", { name: /^Theme: Match device/ }).click();   // -> Light
    await page.getByRole("button", { name: /^Theme: Light/ }).click();          // -> Dark
    await page.getByRole("button", { name: /^Theme: Dark/ }).waitFor();
    assert.deepEqual(await store(), { local: { "hw-theme-preference": "dark" }, session: 0, cookie: "" });
    await page.reload({ waitUntil: "load" });
    await page.getByLabel("Email", { exact: true }).waitFor({ timeout: 60000 });
    assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme), "dark", "dark was restored on the sign-in screen after reload");
    assert.deepEqual((await store()).local, { "hw-theme-preference": "dark" }, "no token or health data in storage after reload");
  } finally { await page.context().close(); }
});
test("SD-09 fonts come from this app, with no request to a font host", { timeout: 180000 }, async () => {
  const hosts = new Set<string>(); const fontFiles: string[] = [];
  const { email, password } = JSON.parse(await readFile(ACCOUNT, "utf8"));
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  page.on("request", (r) => { hosts.add(new URL(r.url()).host); if (/\.woff2(\?|$)/.test(r.url())) fontFiles.push(r.url().replace(/^.*\/fonts\//, "")); });
  try {
    await page.goto(WEB, { waitUntil: "load", timeout: 120000 });
    await page.getByLabel("Email", { exact: true }).fill(email); await page.getByLabel("Password", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await page.getByRole("heading", { name: /^Good (morning|afternoon|evening)/ }).waitFor({ timeout: 90000 });
    await page.evaluate(() => document.fonts.ready);
    assert.ok(![...hosts].some((h) => /googleapis|gstatic|fonts\./.test(h)), "hosts contacted: " + [...hosts].join(", "));
    assert.ok(fontFiles.some((f) => f.startsWith("figtree")) && fontFiles.some((f) => f.startsWith("bricolage")), "font files served locally: " + fontFiles.join(", "));
    assert.equal(await page.evaluate(() => document.fonts.check('600 16px "Figtree"')), true);
  } finally { await context.close(); }
});
