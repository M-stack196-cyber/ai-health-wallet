// Web only. Remembers the person's Light or Dark choice in this browser under ONE key, as the single word "light" or "dark".
// Nothing else is ever written here: no token, no health data, no identifiers. tests/r8.quality.ts checks this file's exact shape.
// If the browser blocks storage the choice simply lasts until the page closes.
export type StoredTheme = "light" | "dark";
const KEY = "hw-theme-preference";
export function loadThemeChoice(): StoredTheme | null {
  try {
    const value = window.localStorage.getItem(KEY);
    return value === "light" || value === "dark" ? value : null;
  } catch {
    return null;
  }
}
export function saveThemeChoice(choice: StoredTheme | null): void {
  try {
    if (choice) window.localStorage.setItem(KEY, choice);
    else window.localStorage.removeItem(KEY);
  } catch {
    /* blocked: keep the choice in memory only */
  }
}
