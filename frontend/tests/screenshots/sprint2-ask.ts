// Answered-question screenshots (and the evidence drawer) on the LOCAL synthetic stack. If the first request fails (a transient local-service condition that is also
// recorded as a finding), the screen's own "Retry question" button is pressed, so the retry path is exercised. Nothing is sent to any outside service.
import { chromium } from "@playwright/test";
import { browserPath } from "../browser.ts";
import { mkdir, readFile } from "node:fs/promises";
const WEB = "http://localhost:8081", out = process.env.HW_OUT!;
const { email, password } = JSON.parse(await readFile(process.env.HW_ACCOUNT!, "utf8"));
const browser = await chromium.launch({ executablePath: browserPath(), args: ["--no-sandbox"] });
for (const theme of ["light", "dark"] as const) for (const [size, w, h] of [["mobile", 390, 844], ["tablet", 768, 1024], ["desktop", 1440, 900]] as const) {
  const dir = `${out}${size}/${theme}/`; await mkdir(dir, { recursive: true });
  const page = await (await browser.newContext({ colorScheme: theme, viewport: { width: w, height: h } })).newPage();
  await page.goto(WEB, { waitUntil: "load" });
  await page.getByLabel("Email", { exact: true }).fill(email); await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click(); await page.getByText("Recent records").first().waitFor({ timeout: 60000 });
  for (const role of ["button", "tab"] as const) { const el = page.getByRole(role, { name: "Ask records", exact: true }).first(); if (await el.isVisible().catch(() => false)) { await el.click(); break; } }
  await page.waitForTimeout(2500);
  await page.getByLabel("Question about your records").fill("What glucose result is reported?");
  await page.getByRole("button", { name: "Ask my records" }).click();
  let retried = 0;
  for (let i = 0; i < 4; i++) {
    await page.waitForTimeout(5000);
    if (await page.getByText("GROUNDED RESPONSE").count() || await page.getByText("INSUFFICIENT EVIDENCE").count()) break;
    const retry = page.getByRole("button", { name: "Retry question" }); if (await retry.count()) { retried++; await retry.first().click(); }
  }
  await page.evaluate(() => document.querySelectorAll("*").forEach((e) => { (e as HTMLElement).scrollTop = 0; }));
  await page.screenshot({ path: dir + "ask-answered.png" });
  const ev = page.getByRole("button", { name: /^Show evidence C1/ }).first();
  if (await ev.isVisible().catch(() => false)) { await ev.click(); await page.waitForTimeout(900); await page.screenshot({ path: dir + "ask-evidence-open.png" }); }
  console.log(size, theme, "retries:", retried, "answered:", (await page.getByText("GROUNDED RESPONSE").count()) > 0);
  await page.context().close();
}
await browser.close();
