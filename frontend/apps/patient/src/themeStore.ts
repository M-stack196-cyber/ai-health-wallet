// Phones only. Remembers the person's Light or Dark choice in ONE tiny private file holding just that word.
// Nothing else is ever written here: no token, no health data, no identifiers. It is not the secure store (that is for secrets).
// If the file cannot be read or written the choice simply lasts until the app closes.
import { File, Paths } from "expo-file-system";
export type StoredTheme = "light" | "dark";
const file = () => new File(Paths.document, "theme-preference.txt");
export function loadThemeChoice(): StoredTheme | null {
  try {
    const f = file();
    if (!f.exists) return null;
    const value = f.textSync().trim();
    return value === "light" || value === "dark" ? value : null;
  } catch {
    return null;
  }
}
export function saveThemeChoice(choice: StoredTheme | null): void {
  try {
    const f = file();
    if (choice) {
      if (!f.exists) f.create();
      f.write(choice);
    } else if (f.exists) f.delete();
  } catch {
    /* keep the choice in memory only */
  }
}
