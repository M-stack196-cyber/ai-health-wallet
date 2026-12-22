// Session expiry, logout and network-failure behaviour on the LOCAL synthetic stack (fictional account, nothing typed into a screenshot).
// Usage (from frontend/): HW_ACCOUNT=<json> node --import tsx tests/screenshots/sprint2-session.ts
import { chromium, type Page } from "@playwright/test";
import { browserPath } from "../browser.ts";
import { readFile } from "node:fs/promises";
const WEB = process.env.HW_PATIENT_WEB ?? "http://localhost:8081";
const { email, password } = JSON.parse(await readFile(process.env.HW_ACCOUNT!, "utf8"));
const results: [string, boolean][] = [];
const check = (n: string, ok: boolean) => { results.push([n, ok]); console.log(ok ? "PASS" : "FAIL", n); };
const browser = await chromium.launch({ executablePath: browserPath(), args: ["--no-sandbox"] });
async function fresh(): Promise<Page> {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  await page.goto(WEB, { waitUntil: "load" });
  await page.getByLabel("Email", { exact: true }).fill(email); await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.getByText("Recent records").first().waitFor({ timeout: 60000 }); return page;
}
// 1. Session expiry: every API call answers 401.
let page = await fresh();
await page.route("**/api/v1/**", (r) => r.fulfill({ status: 401, contentType: "application/json", body: JSON.stringify({ success: false, error: { code: "UNAUTHORIZED", message: "Authentication is required." } }) }));
await page.getByRole("button", { name: "Records", exact: true }).first().click({ timeout: 4000 }).catch(() => undefined);
check("an expired session returns the person to the sign-in screen", await page.getByText("Welcome back.", { exact: true }).waitFor({ timeout: 20000 }).then(() => true, () => false));
check("the sign-in screen after expiry shows no records or tokens", (await page.getByText("Lab Report").count()) === 0);
await page.context().close();
// 2. Logout.
page = await fresh();
await page.getByRole("button", { name: "Log out", exact: true }).first().click();
check("log out returns to the sign-in screen", await page.getByText("Welcome back.", { exact: true }).waitFor({ timeout: 20000 }).then(() => true, () => false));
await page.goBack().catch(() => undefined); await page.waitForTimeout(1000);
check("after logout the back button does not reopen the workspace", (await page.getByText("Recent records").count()) === 0);
await page.context().close();
// 3. Network failure on Records, then recovery with Try again.
page = await fresh();
await page.route("**/documents?*", (r) => r.abort());
await page.getByRole("button", { name: "Records", exact: true }).first().click();
check("a failed record list shows a plain error with Try again", await page.getByRole("button", { name: "Try again" }).first().waitFor({ timeout: 15000 }).then(() => true, () => false));
await page.unroute("**/documents?*");
await page.getByRole("button", { name: "Try again" }).first().click(); await page.waitForTimeout(3000);
check("Try again loads the records once the network is back", (await page.getByText("Lab Report").count()) > 0);
// 4. Theme switch changes the page and keeps working.
// Compare the pixels of the page before and after each press (the page background is drawn by inner views, so a style lookup on body is not reliable).
const pixels = async () => (await page.screenshot()).toString("base64");
const before = await pixels();
let changed = false;
for (let i = 0; i < 3 && !changed; i++) { await page.getByRole("button", { name: /^Theme:/ }).first().click(); await page.waitForTimeout(700); changed = (await pixels()) !== before; }
check("the theme button changes the colours", changed);
await browser.close();
console.log(results.filter(([, ok]) => !ok).length ? "SOME CHECKS FAILED" : "ALL CHECKS PASSED");
