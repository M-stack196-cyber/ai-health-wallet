// Unit tests for the browser resolver. No browser is started and no file system state matters: everything is injected.
import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveBrowser } from "./browser.ts";

const MAC = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const only = (...paths: string[]) => (path: string) => paths.includes(path);
const noManaged = () => undefined;

test("BR-01 HW_CHROME wins when the file exists", () => {
  assert.equal(resolveBrowser({ env: { HW_CHROME: "/opt/x/chrome" }, platform: "darwin", exists: only("/opt/x/chrome", MAC), managed: noManaged }), "/opt/x/chrome");
});
test("BR-02 HW_CHROME pointing at a missing file is an error, not a silent fallback", () => {
  assert.throws(() => resolveBrowser({ env: { HW_CHROME: "/nope" }, platform: "darwin", exists: only(MAC), managed: noManaged }), /HW_CHROME is set but no file exists/);
});
test("BR-03 macOS finds the installed Google Chrome", () => {
  assert.equal(resolveBrowser({ env: {}, platform: "darwin", exists: only(MAC), managed: noManaged }), MAC);
});
test("BR-04 Linux finds /usr/bin/google-chrome first, then chromium", () => {
  assert.equal(resolveBrowser({ env: {}, platform: "linux", exists: only("/usr/bin/google-chrome", "/usr/bin/chromium"), managed: noManaged }), "/usr/bin/google-chrome");
  assert.equal(resolveBrowser({ env: {}, platform: "linux", exists: only("/usr/bin/chromium"), managed: noManaged }), "/usr/bin/chromium");
});
test("BR-05 falls back to Playwright's managed Chromium when nothing is installed", () => {
  assert.equal(resolveBrowser({ env: {}, platform: "linux", exists: only("/cache/chromium"), managed: () => "/cache/chromium" }), "/cache/chromium");
});
test("BR-06 an installed browser is preferred over the managed one", () => {
  assert.equal(resolveBrowser({ env: {}, platform: "darwin", exists: only(MAC, "/cache/chromium"), managed: () => "/cache/chromium" }), MAC);
});
test("BR-07 nothing found: the error says what was checked and how to fix it", () => {
  assert.throws(() => resolveBrowser({ env: {}, platform: "linux", exists: () => false, managed: () => "/cache/missing" }), (e: Error) =>
    /No Chrome or Chromium browser was found/.test(e.message) && /HW_CHROME/.test(e.message) && /playwright install chromium/.test(e.message));
});
test("BR-08 an unknown platform still reaches the managed browser and a clear error", () => {
  assert.equal(resolveBrowser({ env: {}, platform: "freebsd", exists: only("/m"), managed: () => "/m" }), "/m");
  assert.throws(() => resolveBrowser({ env: {}, platform: "freebsd", exists: () => false, managed: noManaged }), /no known paths for platform "freebsd"/);
});
test("BR-09 a blank HW_CHROME is ignored", () => {
  assert.equal(resolveBrowser({ env: { HW_CHROME: "  " }, platform: "darwin", exists: only(MAC), managed: noManaged }), MAC);
});
