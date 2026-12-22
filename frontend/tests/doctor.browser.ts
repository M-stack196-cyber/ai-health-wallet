import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:net";
import { spawn } from "node:child_process";
import { chromium, expect, type Page } from "@playwright/test";
import { browserPath } from "./browser.ts";
import { scanAccessibility } from "./a11y.ts";
let browser: Awaited<ReturnType<typeof chromium.launch>>,
  vite: ReturnType<typeof spawn>;
let origin = "";
const reference = "sh1." + "a".repeat(64),
  selected = "11111111-1111-4111-8111-111111111111";
const document = {
  id: selected,
  original_filename: "selected-lab.pdf",
  category: "lab_report",
  category_label: "Lab Report",
  hospital_name: "Synthetic Hospital",
  document_date: "2026-01-02",
  uploaded_at: "2026-01-03T12:00:00Z",
  content_type: "application/pdf",
  size_bytes: 80,
  processing_status: "processing",
};
const summary = {
  text: "Glucose reported: 90 mg/dL",
  generated_at: "2026-01-03",
  mode: "synthetic-offline",
  provider: "synthetic",
  model: "bounded",
  limitations: ["Not a diagnosis."],
};
before(async () => {
  const probe = createServer();
  probe.listen(0, "127.0.0.1");
  await once(probe, "listening");
  const port = (probe.address() as { port: number }).port;
  await new Promise<void>((r) => probe.close(() => r()));
  origin = "http://127.0.0.1:" + port;
  let startup = "";
  vite = spawn(
    process.execPath,
    [
      "node_modules/vite/bin/vite.js",
      "--config",
      "apps/doctor/vite.config.ts",
      "--host",
      "127.0.0.1",
      "--port",
      String(port),
      "--strictPort",
    ],
    { cwd: new URL("../", import.meta.url), stdio: ["ignore", "pipe", "pipe"] },
  );
  vite.stdout?.on("data", (b) => {
    startup += b;
  });
  vite.stderr?.on("data", (b) => {
    startup += b;
  });
  let ready = false;
  for (let i = 0; i < 150; i++) {
    if (vite.exitCode !== null)
      throw new Error("Vite startup failed: " + startup);
    try {
      if (
        (await fetch(origin + "/", { signal: AbortSignal.timeout(1000) })).ok
      ) {
        ready = true;
        break;
      }
    } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
  assert.ok(ready, "Local Vite failed readiness: " + startup);
  browser = await chromium.launch({
    executablePath: browserPath(),
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
});
after(async () => {
  await browser?.close();
  vite?.kill();
});
// Sprint 7.2B: what the mocked GET /api/v1/doctor/clinical-context returns. It follows the backend contract
// (backend/src/sharing/routes.ts): each category is { shared:false } or { shared:true, items }, and the two consent flags are independent of `mode`.
interface ClinicalMock {
  who: string;
  mode: "restricted" | "full";
  allergies: boolean;
  family: boolean;
  allergyItems: number;
  familyItems: number;
  fail: boolean;
  hold?: Promise<void>;
}
const clinicalBody = (c: ClinicalMock) => ({
  success: true,
  provenance: "patient_reported_not_verified",
  consent: {
    mode: c.mode,
    record_count: 1,
    include_allergies: c.allergies,
    include_family_history: c.family,
    expires_at: new Date(Date.now() + 3600000).toISOString(),
    seconds_remaining: 3600,
    state: "active",
  },
  allergies: c.allergies
    ? { shared: true, items: Array.from({ length: c.allergyItems }, (_, i) => ({ id: "a" + i, allergen: c.who + " Penicillin " + i, category: "medication", reaction: "Hives", severity: "moderate", status: "active", onset_date: "2015-06-01", notes: null, recorded_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-01T00:00:00Z" })) }
    : { shared: false },
  family_history: c.family
    ? { shared: true, items: Array.from({ length: c.familyItems }, (_, i) => ({ id: "f" + i, relative: "mother", condition: c.who + " Type 2 diabetes " + i, age_at_onset: 52, notes: null, recorded_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-01T00:00:00Z" })) }
    : { shared: false },
});
async function setup({
  expiry = 60000,
  otpFailure = false,
  challengeSeconds = 600,
  clinical: clinicalOptions = {},
}: { expiry?: number; otpFailure?: boolean; challengeSeconds?: number; clinical?: Partial<ClinicalMock> } = {}) {
  const clinical: ClinicalMock = { who: "Alpha", mode: "restricted", allergies: true, family: true, allergyItems: 1, familyItems: 1, fail: false, ...clinicalOptions };
  const context = await browser.newContext({ acceptDownloads: true });
  const page = await context.newPage();
  let denied = false;
  const calls: string[] = [];
  await page.route("**/api/v1/**", async (route) => {
    const req = route.request(),
      url = new URL(req.url()),
      path = url.pathname;
    calls.push(path);
    const post = () => req.postDataJSON();
    let value: unknown = {},
      status = 200;
    if (path === "/api/v1/sharing/open") {
      assert.equal(post().share_token, reference);
      value = {
        requires_email_otp: true,
        expires_at: new Date(Date.now() + expiry).toISOString(),
      };
    } else if (path === "/api/v1/sharing/otp") {
      assert.equal(post().name, "Synthetic Doctor");
      assert.equal(post().email, "doctor@example.invalid");
      value = {
        challenge_id: "challenge",
        expires_in: challengeSeconds,
        resend_after: challengeSeconds === 1 ? 0 : 60,
      };
      status = 202;
    } else if (path === "/api/v1/sharing/otp/verify") {
      if (otpFailure) {
        status = 403;
        value = { error: { code: "SHARE_ACCESS_DENIED" } };
      } else {
        value = {
          access_token: "ds1.synthetic-only",
          expires_at: new Date(Date.now() + expiry).toISOString(),
        };
      }
    } else if (path.startsWith("/api/v1/doctor/")) {
      assert.equal(req.headers().authorization, "Bearer ds1.synthetic-only");
      if (denied) {
        status = 403;
        value = { error: { code: "SHARE_ACCESS_DENIED" } };
      } else if (path.endsWith("/download") || path.endsWith("/view")) {
        await route.fulfill({
          status: 200,
          contentType: "application/pdf",
          body: "%PDF-1.4\nSynthetic selected original\n%%EOF",
          headers: { "cache-control": "no-store" },
        });
        return;
      } else if (path === "/api/v1/doctor/clinical-context") {
        assert.equal(req.method(), "GET");
        assert.equal(url.search, "", "no data or identifiers travel in the URL");
        assert.equal(req.postData(), null);
        // The body is built when the request ARRIVES, so a held (late) answer still carries the data of the grant that asked.
        const snapshot = clinical.fail ? undefined : clinicalBody(clinical);
        if (clinical.hold) await clinical.hold;
        if (!snapshot) {
          status = 500;
          value = { error: { code: "INTERNAL" } };
        } else value = snapshot;
      } else if (path.endsWith("/summary")) value = { summary };
      else if (path.endsWith("/history-summary"))
        value = {
          scope: "selected_records_only",
          entries: [
            {
              source_document_id: selected,
              date: "2026-01-02",
              date_source: "document_date",
              summary,
            },
          ],
          limitations: ["Selected sources only"],
        };
      else if (path.endsWith("/timeline"))
        value = {
          entries: [
            {
              source_document_id: selected,
              event_date: "2026-01-02",
              date_source: "document_date",
              document,
            },
          ],
          pagination: { has_more: false },
        };
      else if (path.endsWith("/rag/queries"))
        value = {
          result: {
            status: post().question.includes("unknown")
              ? "insufficient"
              : "answered",
            answer: post().question.includes("unknown")
              ? "Insufficient evidence."
              : "Glucose: 90 mg/dL [C1]",
            mode: "synthetic-offline",
            citations: post().question.includes("unknown")
              ? []
              : [
                  {
                    id: "C1",
                    document_id: selected,
                    document_name: document.original_filename,
                    document_date: document.document_date,
                    upload_date: document.uploaded_at,
                    page: 1,
                    quote: "Glucose 90 mg/dL",
                  },
                ],
          },
        };
      else if (path === "/api/v1/doctor/records")
        value = { documents: [document], pagination: { has_more: false } };
      else if (path === "/api/v1/doctor/records/" + selected)
        value = { document };
      else {
        status = 403;
        value = { error: { code: "SHARE_ACCESS_DENIED" } };
      }
    } else {
      status = 404;
      value = { error: { code: "NOT_FOUND" } };
    }
    await route.fulfill({
      status,
      contentType: "application/json",
      body: JSON.stringify(value),
      headers: { "cache-control": "no-store" },
    });
  });
  await page.goto(origin + "/#/share/" + reference);
  return {
    page,
    context,
    calls,
    clinical,
    revoke: () => {
      denied = true;
    },
  };
}
async function identify(page: Page) {
  await page.getByRole("button", { name: /Continue securely/ }).click();
  await page.getByLabel("Doctor name").fill("Synthetic Doctor");
  await page
    .getByLabel("Email", { exact: true })
    .fill("doctor@example.invalid");
  await page.getByRole("button", { name: /Send verification code/ }).click();
}
async function login(page: Page) {
  await identify(page);
  await page
    .getByLabel("Six-digit email verification code")
    .fill("000042");
  await page.getByRole("button", { name: /Verify & open/ }).click();
  await expect(
    page.getByRole("heading", { name: /The records you can review/ }),
  ).toBeVisible();
}
test("P8-WEB-01 link/QR reference entry and identity gate show no medical data before OTP", async () => {
  const { page, context, calls } = await setup();
  assert.equal(new URL(page.url()).hash, "");
  await expect(page.getByText("selected-lab.pdf", { exact: true })).toHaveCount(
    0,
  );
  await identify(page);
  assert.equal(calls.filter((c) => c.startsWith("/api/v1/doctor/")).length, 0);
  await page
    .getByLabel("Six-digit email verification code")
    .fill("000042");
  await page.getByRole("button", { name: /Verify & open/ }).click();
  await expect(
    page.getByText("selected-lab.pdf", { exact: true }),
  ).toBeVisible();
  assert.deepEqual(
    await page.evaluate(() => ({
      local: localStorage.length,
      session: sessionStorage.length,
    })),
    { local: 0, session: 0 },
  );
  await context.close();
});
test("P8-WEB-02 invalid OTP and expired challenge remain outside workspace; resend supported", async () => {
  const { page, context } = await setup({
    otpFailure: true,
    challengeSeconds: 1,
  });
  await identify(page);
  await page
    .getByLabel("Six-digit email verification code")
    .fill("111111");
  await page.getByRole("button", { name: /Verify & open/ }).click();
  await expect(
    page.getByRole("status").filter({
      hasText: /Access expired, revoked or unavailable/
    }),
  ).toBeVisible();
  await expect(
    page.locator("p.challenge").filter({ hasText: "Code expired. Request a new code." }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: /Verify & open/ }),
  ).toBeDisabled();
  await   page.getByRole("button", { name: /Resend code/ }).click();
  await expect(
    page.getByText(/If eligible, check your email for the verification code/),
  ).toBeVisible();
  await context.close();
});
test("P8-WEB-03 selected records, filters, secure file view/download, scoped timeline/summary/RAG", async () => {
  const { page, context, calls } = await setup();
  await login(page);
  await expect(
    page.getByText("selected-lab.pdf", { exact: true }),
  ).toBeVisible();
  await page.getByLabel("Search loaded records").fill("unshared");
  await expect(page.getByText("selected-lab.pdf", { exact: true })).toHaveCount(
    0,
  );
  await page.getByLabel("Search loaded records").fill("");
  await page.getByRole("button", { name: /selected-lab.pdf/ }).click();
  await page
    .getByRole("button", { name: "View original", exact: true })
    .click();
  await expect(page.getByTitle("Authorized original document")).toHaveAttribute(
    "src",
    /^blob:/,
  );
  await page.getByRole("button", { name: "Close original" }).click();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download original" }).click();
  assert.equal((await download).suggestedFilename(), "selected-lab.pdf");
  await page.getByRole("button", { name: "Load report summary" }).click();
  await expect(page.getByText(summary.text, { exact: true })).toBeVisible();
  await page.getByRole("button", { name: /Timeline$/ }).click();
  await expect(
    page.getByText("Synthetic Hospital · Document date"),
  ).toBeVisible();
  await page.getByRole("button", { name: /Summary$/ }).click();
  await expect(page.getByText(summary.text, { exact: true })).toBeVisible();
  await page.getByRole("button", { name: /Ask records$/ }).click();
  await page.getByLabel("Your question").fill("What is the Glucose?");
  await page.getByRole("button", { name: /Ask shared records/ }).click();
  await expect(page.getByText("C1 · selected-lab.pdf")).toBeVisible();
  await expect(page.getByText(/Page 1/)).toBeVisible();
  await page.getByLabel("Your question").fill("unknown");
  await page.getByRole("button", { name: /Ask shared records/ }).click();
  await expect(
    page.getByText("INSUFFICIENT EVIDENCE", { exact: true }),
  ).toBeVisible();
  assert.ok(
    calls.some((c) => c.endsWith("/view")) &&
      calls.some((c) => c.endsWith("/download")),
  );
  await context.close();
});
test("P8-WEB-04 revoke while open removes records, summaries, and original iframe on next denial", async () => {
  const { page, context, revoke } = await setup();
  await login(page);
  await page.getByRole("button", { name: /selected-lab.pdf/ }).click();
  await page
    .getByRole("button", { name: "View original", exact: true })
    .click();
  await expect(page.getByTitle("Authorized original document")).toBeVisible();
  revoke();
  await page.getByRole("button", { name: "Load report summary" }).click();
  await expect(page.getByText(/Access ended/)).toBeVisible();
  await expect(page.getByTitle("Authorized original document")).toHaveCount(0);
  await expect(page.getByText(/selected-lab.pdf/)).toHaveCount(0);
  await context.close();
});
test("P8-WEB-05 expiry while open clears sensitive content without a further request", async () => {
  const { page, context } = await setup({ expiry: 6000 });
  await login(page);
  await expect(
    page.getByText("selected-lab.pdf", { exact: true }),
  ).toBeVisible();
  await expect(page.getByText(/Access ended/)).toBeVisible({ timeout: 10000 });
  await expect(page.getByText("selected-lab.pdf", { exact: true })).toHaveCount(
    0,
  );
  await context.close();
});
test("P8-WEB-06 responsive entry and workspace have no horizontal overflow", async () => {
  const { page, context } = await setup();
  for (const width of [320, 360, 390, 430, 768, 1024, 1280, 1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 900 });
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
      true,
      `entry overflow at ${width}px`,
    );
  }
  await login(page);
  for (const width of [320, 360, 390, 430, 768, 1024, 1280, 1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 900 });
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
      true,
      `workspace overflow at ${width}px`,
    );
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Use dark theme" }).click();
  assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), "dark");
  await context.close();
});

test("R8-WEB-01 doctor web: entry, identity gate and workspace pass the accessibility checks on a laptop and a phone-width screen", async () => {
  const { page, context } = await setup();
  const report: Record<string, unknown> = {};
  const problems: string[] = [];
  const note = (label: string, r: { issues: string[] }) => problems.push(...r.issues.map((x) => label + ": " + x));
  for (const [label, size] of [["laptop", { width: 1440, height: 1000 }], ["phone", { width: 390, height: 844 }]] as const) {
    await page.setViewportSize(size);
    const entry = await scanAccessibility(page);
    report[label + " entry"] = entry;
    assert.deepEqual(entry.issues, [], label + " entry screen");
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await identify(page);
  const gate = await scanAccessibility(page);
  report["identity gate"] = gate;
  note("identity gate", gate);
  await page.getByLabel("Six-digit email verification code").fill("000042");
  await page.getByRole("button", { name: /Verify & open/ }).click();
  await expect(page.getByText("selected-lab.pdf", { exact: true })).toBeVisible();
  for (const [label, size] of [["laptop", { width: 1440, height: 1000 }], ["phone", { width: 390, height: 844 }]] as const) {
    await page.setViewportSize(size);
    const workspace = await scanAccessibility(page);
    report[label + " workspace"] = workspace;
    note(label + " workspace", workspace);
  }
  console.log("R8_A11Y_DOCTOR " + JSON.stringify(Object.fromEntries(Object.entries(report).map(([k, v]) => [k, { checked: (v as any).checked, lowestContrast: (v as any).lowestContrast }]))));
  await context.close();
  assert.deepEqual(problems, []);
});

// ---- Sprint 7.2B: doctor clinical context (allergies and family history). Mocked responses follow the real backend contract; the
// real authorization rules are proven by backend/src/core7/core7.test.ts (C7-05/06), which needs a disposable database.
const panelOf = (page: Page) => page.getByTestId("clinical-context");
const notShared = (page: Page) => panelOf(page).getByText("Not shared by the patient.");

test("CC-01 both categories authorized: allergies and family history show, labelled patient-reported, and nothing is stored", async () => {
  const { page, context, calls } = await setup();
  await login(page);
  const panel = panelOf(page);
  await expect(panel.getByRole("heading", { name: "Patient allergies" })).toBeVisible();
  await expect(panel.getByRole("heading", { name: "Family medical history" })).toBeVisible();
  await expect(panel.getByText("Alpha Penicillin 0", { exact: true })).toBeVisible();
  await expect(panel.getByText("Severity: moderate (as reported)")).toBeVisible();
  await expect(panel.getByText("Alpha Type 2 diabetes 0", { exact: true })).toBeVisible();
  await expect(panel.getByText("Patient-reported · not clinician-verified")).toBeVisible();
  await expect(panel.getByText(/not been checked by a doctor/)).toBeVisible();
  await expect(panel.getByText(/Restricted access · 1 shared document/)).toBeVisible();
  await expect(panel.locator(".clinical-access")).toContainText("allergies and family history");
  await expect(notShared(page)).toHaveCount(0);
  assert.deepEqual(await page.evaluate(() => ({ local: localStorage.length, session: sessionStorage.length, hash: location.hash })), { local: 0, session: 0, hash: "" });
  assert.equal(calls.filter((c) => c === "/api/v1/doctor/clinical-context").length, 1);
  await context.close();
});

for (const [name, allergies, family] of [
  ["CC-02 allergies authorized only", true, false],
  ["CC-03 family history authorized only", false, true],
] as const) {
  test(`${name}: the other category is shown as not shared, never as empty`, async () => {
    const { page, context } = await setup({ clinical: { allergies, family } });
    await login(page);
    const panel = panelOf(page);
    await expect(panel.getByText("Alpha Penicillin 0", { exact: true })).toHaveCount(allergies ? 1 : 0);
    await expect(panel.getByText("Alpha Type 2 diabetes 0", { exact: true })).toHaveCount(family ? 1 : 0);
    await expect(notShared(page)).toHaveCount(1);
    await expect(panel.getByText("None recorded.")).toHaveCount(0);
    await expect(panel.getByText(allergies ? "family history in this share" : "allergies in this share")).toBeVisible();
    await context.close();
  });
}

test("CC-04 neither category authorized: nothing clinical is shown and the panel says it was not shared, not that there are none", async () => {
  const { page, context } = await setup({ clinical: { allergies: false, family: false } });
  await login(page);
  const panel = panelOf(page);
  await expect(notShared(page)).toHaveCount(2);
  await expect(panel.getByText(/This is not a statement that there are none/)).toHaveCount(2);
  await expect(panel.getByText("None recorded.")).toHaveCount(0);
  await expect(panel.getByText(/Penicillin|diabetes/)).toHaveCount(0);
  await expect(panel.getByText("shared by the patient: none")).toBeVisible();
  await context.close();
});

test("CC-05 full document access does not imply clinical consent; CC-06 restricted access can include it", async () => {
  const full = await setup({ clinical: { mode: "full", allergies: false, family: false } });
  await login(full.page);
  await expect(panelOf(full.page).getByText(/Full record access/)).toBeVisible();
  await expect(notShared(full.page)).toHaveCount(2);
  await expect(panelOf(full.page).getByText(/Penicillin|diabetes/)).toHaveCount(0);
  await full.context.close();
  const restricted = await setup({ clinical: { mode: "restricted", allergies: true, family: true } });
  await login(restricted.page);
  await expect(panelOf(restricted.page).getByText(/Restricted access/)).toBeVisible();
  await expect(panelOf(restricted.page).getByText("Alpha Penicillin 0", { exact: true })).toBeVisible();
  await restricted.context.close();
});

test("CC-07 shared but empty: it says nothing is recorded, which is different from not shared", async () => {
  const { page, context } = await setup({ clinical: { allergyItems: 0, familyItems: 0 } });
  await login(page);
  await expect(panelOf(page).getByText("None recorded.")).toHaveCount(2);
  await expect(panelOf(page).getByText(/may still be incomplete/)).toHaveCount(2);
  await expect(notShared(page)).toHaveCount(0);
  await context.close();
});

test("CC-08 an unavailable answer is shown as unavailable, never as empty; retry recovers; a later failure removes the old data", async () => {
  const { page, context, clinical } = await setup({ clinical: { fail: true } });
  await login(page);
  const panel = panelOf(page);
  await expect(panel.getByRole("alert")).toContainText("temporarily unavailable");
  await expect(panel.getByText(/does not mean nothing is recorded/)).toBeVisible();
  await expect(panel.getByText("None recorded.")).toHaveCount(0);
  await expect(panel.getByText("Patient allergies")).toHaveCount(0);
  await expect(page.getByText("selected-lab.pdf", { exact: true })).toBeVisible(); // the rest of the workspace is unaffected
  clinical.fail = false;
  let reached = false;
  for (let i = 0; i < 80 && !reached; i++) {
    await page.keyboard.press("Tab");
    reached = await page.evaluate(() => document.activeElement?.textContent === "Try again");
  }
  assert.ok(reached, "the retry button is reachable with the keyboard");
  await page.keyboard.press("Enter");
  await expect(panel.getByText("Alpha Penicillin 0", { exact: true })).toBeVisible();
  clinical.fail = true;
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(panel.getByRole("alert")).toContainText("temporarily unavailable");
  await expect(panel.getByText("Alpha Penicillin 0", { exact: true })).toHaveCount(0);
  await context.close();
});

test("CC-09 revocation clears the clinical context on the next denial", async () => {
  const { page, context, revoke } = await setup();
  await login(page);
  await expect(panelOf(page).getByText("Alpha Penicillin 0", { exact: true })).toBeVisible();
  revoke();
  await page.getByRole("button", { name: /Timeline$/ }).click();
  await expect(page.getByText(/Access ended/)).toBeVisible();
  await expect(panelOf(page)).toHaveCount(0);
  await expect(page.getByText(/Penicillin|diabetes/)).toHaveCount(0);
  await context.close();
});

test("CC-10 expiry clears the clinical context without a further request", async () => {
  const { page, context } = await setup({ expiry: 6000 });
  await login(page);
  await expect(panelOf(page).getByText("Alpha Penicillin 0", { exact: true })).toBeVisible();
  await expect(page.getByText(/Access ended/)).toBeVisible({ timeout: 10000 });
  await expect(panelOf(page)).toHaveCount(0);
  await expect(page.getByText(/Penicillin|diabetes/)).toHaveCount(0);
  await context.close();
});

test("CC-11 a delayed answer cannot bring a previous patient's data back, and the next patient sees only their own", async () => {
  let release: () => void = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  const { page, context, clinical } = await setup({ clinical: { who: "Alpha", hold: held } });
  await login(page);
  await expect(panelOf(page).getByText("Loading clinical context…")).toBeVisible();
  await page.getByRole("button", { name: /End session/ }).click();
  await expect(page.getByText(/Access ended/)).toBeVisible();
  // The grant for patient Alpha is gone. Let the late answer go, then open a different patient's grant.
  clinical.who = "Bravo";
  clinical.hold = undefined;
  release();
  await expect(page.getByText(/Alpha/)).toHaveCount(0);
  await page.getByLabel("Patient share link or QR reference").fill(reference);
  await identify(page);
  await page.getByLabel("Six-digit email verification code").fill("000042");
  await page.getByRole("button", { name: /Verify & open/ }).click();
  await expect(panelOf(page).getByText("Bravo Penicillin 0", { exact: true })).toBeVisible();
  await expect(page.getByText(/Alpha/)).toHaveCount(0);
  await context.close();
});

test("CC-12 the panel fits phone, tablet and laptop, in light and dark themes, and passes the accessibility checks", async () => {
  const { page, context } = await setup();
  await login(page);
  const problems: string[] = [];
  for (const dark of [false, true]) {
    if (dark) await page.getByRole("button", { name: "Use dark theme" }).click();
    for (const size of [{ width: 390, height: 844 }, { width: 820, height: 1100 }, { width: 1440, height: 1000 }]) {
      await page.setViewportSize(size);
      await expect(panelOf(page).getByText("Alpha Penicillin 0", { exact: true })).toBeVisible();
      const fit = await page.evaluate(() => {
        const box = document.querySelector('[data-testid="clinical-context"]')!.getBoundingClientRect();
        return { overflow: document.documentElement.scrollWidth > window.innerWidth, right: box.right, width: window.innerWidth };
      });
      assert.equal(fit.overflow, false, `overflow at ${size.width}px (dark=${dark})`);
      assert.ok(fit.right <= fit.width + 0.5, `panel inside the viewport at ${size.width}px`);
      const scan = await scanAccessibility(page);
      problems.push(...scan.issues.map((x) => `${size.width}px dark=${dark}: ${x}`));
    }
  }
  assert.deepEqual(problems, []);
  await context.close();
});
