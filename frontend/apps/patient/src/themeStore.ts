// Remembers the person's Light or Dark choice. Phones: nothing is stored here (the choice lasts until the app closes).
// The web build uses themeStore.web.ts. This is the ONLY place a theme choice is ever saved, and it never holds anything else.
export type StoredTheme = "light" | "dark";
export const loadThemeChoice = (): StoredTheme | null => null;
export const saveThemeChoice = (_choice: StoredTheme | null): void => {};
