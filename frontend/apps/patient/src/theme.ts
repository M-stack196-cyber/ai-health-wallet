// Design tokens for the patient app. Values come from the HealthWallet reference design (light and dark palettes).
// Everything here is plain React Native: no CSS files and no web-only libraries. The theme follows the system
// setting through React Native's useColorScheme, on web and on phones.
import { NATIVE_FONT_NAMES } from "./nativeFonts";
import { loadThemeChoice, saveThemeChoice } from "./themeStore";
import { useEffect, useSyncExternalStore } from "react";
import { Platform, useColorScheme } from "react-native";

export interface Theme {
  dark: boolean;
  bg: string;
  surface: string;
  surface2: string;
  surface3: string;
  ink: string;
  ink2: string;
  ink3: string;
  line: string;
  lineStrong: string;
  brand: string;
  brandHover: string;
  brandInk: string;
  brandSoft: string;
  brandText: string;
  /** Jade highlight used sparingly: AI entry points, active indicators, chart emphasis. */
  accent: string;
  panelBg: string;
  panelInk: string;
  panelInk2: string;
  panelCard: string;
  panelLine: string;
  ok: string;
  okSoft: string;
  high: string;
  highSoft: string;
  low: string;
  lowSoft: string;
  danger: string;
  dangerSoft: string;
  band: string;
  scrim: string;
}

export const light: Theme = {
  dark: false,
  bg: "#F5F8F6",
  surface: "#FFFFFF",
  surface2: "#EBF1EE",
  surface3: "#DDE8E2",
  ink: "#10241D",
  ink2: "#465A53",
  ink3: "#5F716A",
  line: "#DAE4DF",
  lineStrong: "#BFCFC7",
  brand: "#196C5C",
  brandHover: "#125649",
  brandInk: "#FFFFFF",
  brandSoft: "#DDF3E7",
  brandText: "#125649",
  accent: "#4DBE97",
  panelBg: "#0F3028",
  panelInk: "#EAF5F0",
  panelInk2: "#A9C9BC",
  panelCard: "#17463A",
  panelLine: "#25594A",
  ok: "#17704A",
  okSoft: "#E2F2E9",
  high: "#995200",
  highSoft: "#FDF0DC",
  low: "#1F55A3",
  lowSoft: "#E5EDFA",
  danger: "#B42318",
  dangerSoft: "#FCEBE9",
  band: "#CFE7DB",
  scrim: "rgba(6,20,16,0.5)",
};

export const dark: Theme = {
  dark: true,
  bg: "#0B1512",
  surface: "#11201C",
  surface2: "#172A25",
  surface3: "#1F3630",
  ink: "#E5EFEB",
  ink2: "#A9BCB4",
  ink3: "#8DA199",
  line: "#22372F",
  lineStrong: "#2F4A41",
  brand: "#4DBE97",
  brandHover: "#6BD0AC",
  brandInk: "#04211A",
  brandSoft: "#173A31",
  brandText: "#73D3B0",
  accent: "#4DBE97",
  panelBg: "#0A2A22",
  panelInk: "#EAF5F0",
  panelInk2: "#9DC1B3",
  panelCard: "#103A30",
  panelLine: "#1D5040",
  ok: "#5FCB94",
  okSoft: "#133126",
  high: "#F2B35E",
  highSoft: "#382812",
  low: "#86AEF0",
  lowSoft: "#16274A",
  danger: "#F38A80",
  dangerSoft: "#3B1916",
  band: "#1E4237",
  scrim: "rgba(0,0,0,0.6)",
};

// Theme preference. "system" follows the device; "light" and "dark" are chosen by the person with the header button.
// An explicit "light" or "dark" choice is remembered in this browser by themeStore.web.ts; nothing else is stored.
export type ThemePreference = "system" | "light" | "dark";
// A Light or Dark choice is remembered by themeStore (web only, one key, just that word). "system" clears it.
let preference: ThemePreference = loadThemeChoice() ?? "system";
const listeners = new Set<() => void>();
export function setThemePreference(next: ThemePreference) {
  preference = next;
  saveThemeChoice(next === "system" ? null : next);
  listeners.forEach((l) => l());
}
export function useThemePreference(): ThemePreference {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => preference,
    () => "system" as ThemePreference,
  );
}

/** The active palette. Works without a provider, so every component and every test can call it. */
export function useTheme(): Theme {
  const system = useColorScheme();
  const chosen = useThemePreference();
  const isDark = chosen === "system" ? system === "dark" : chosen === "dark";
  return isDark ? dark : light;
}

/** Spacing scale (4-point grid). Use these instead of loose numbers in new screens. */
export const space = { 1: 4, 2: 8, 3: 12, 4: 16, 5: 20, 6: 24, 8: 32, 10: 40, 12: 48 } as const;
export const touchTarget = Platform.OS === "android" ? 48 : 44;
/** Type scale. Sizes in px with their line heights; display uses the display font, the rest the body font. */
export const typeScale = {
  display: { fontSize: 36, lineHeight: 42, letterSpacing: -0.9 },
  h1: { fontSize: 28, lineHeight: 34, letterSpacing: -0.6 },
  h2: { fontSize: 22, lineHeight: 28, letterSpacing: -0.3 },
  h3: { fontSize: 17, lineHeight: 24, letterSpacing: -0.1 },
  body: { fontSize: 15, lineHeight: 22, letterSpacing: 0 },
  small: { fontSize: 13, lineHeight: 19, letterSpacing: 0 },
  micro: { fontSize: 11, lineHeight: 16, letterSpacing: 0.6 },
} as const;

export const radius = { sm: 8, md: 12, lg: 16, xl: 22 } as const;

const web = Platform.OS === "web";
/**
 * Fonts from the reference design. Web: self-hosted woff2 (below). Phones: the same families from the font packages, loaded by nativeFonts.ts
 * (one weight each: native fonts do not blend weights, so bold text is drawn by the system from that face).
 * Each web stack ends in system fonts so the page is readable while the web fonts load or if they cannot load.
 */
export const fonts = {
  get display() {
    return web
      ? '"Bricolage Grotesque", "Figtree", system-ui, sans-serif'
      : NATIVE_FONT_NAMES.display;
  },
  get body() {
    return web
      ? '"Figtree", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif'
      : NATIVE_FONT_NAMES.body;
  },
  get mono() {
    return web
      ? '"JetBrains Mono", ui-monospace, "SF Mono", Menlo, Consolas, monospace'
      : NATIVE_FONT_NAMES.mono;
  },
};

// Fonts are served from this app (public/fonts, SIL Open Font License; see public/fonts/NOTICE.txt). No request leaves the app for fonts.
// Only the Latin and Latin Extended subsets are bundled; other scripts use the system fonts listed after each family.
const FACES: [string, string, string, string][] = [
  ["Bricolage Grotesque", "bricolage-grotesque", "500 700", ""],
  ["Figtree", "figtree", "400 700", ""],
  ["JetBrains Mono", "jetbrains-mono", "400 500", ""],
];
const RANGES = {
  latin: "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD",
  "latin-ext": "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF",
};
/** Adds the local @font-face rules once. Web only; does nothing on phones or in tests. */
function loadWebFonts() {
  if (!web || typeof document === "undefined" || document.getElementById("hw-fonts")) return;
  const css = FACES.flatMap(([family, file, weight]) =>
    (Object.keys(RANGES) as (keyof typeof RANGES)[]).map(
      (subset) =>
        `@font-face{font-family:"${family}";font-style:normal;font-display:swap;font-weight:${weight};src:url(/fonts/${file}-${subset}-wght-normal.woff2) format("woff2");unicode-range:${RANGES[subset]}}`,
    ),
  ).join("");
  const style = document.createElement("style");
  style.id = "hw-fonts";
  style.textContent = css;
  document.head.appendChild(style);
}
loadWebFonts();

/** Soft card shadow. The web takes a CSS box-shadow string; phones take the native shadow props. */
export function shadow(t: Theme, level: "sm" | "lg" = "sm"): object {
  if (web)
    return {
      boxShadow:
        level === "sm"
          ? t.dark
            ? "0 1px 2px rgba(0,0,0,0.3), 0 8px 24px -14px rgba(0,0,0,0.6)"
            : "0 1px 2px rgba(16,40,32,0.05), 0 8px 24px -14px rgba(16,40,32,0.22)"
          : t.dark
            ? "0 24px 60px -20px rgba(0,0,0,0.7)"
            : "0 24px 60px -20px rgba(10,30,24,0.45)",
    };
  return {
    shadowColor: t.dark ? "#000" : "#102820",
    shadowOpacity: level === "sm" ? 0.1 : 0.25,
    shadowRadius: level === "sm" ? 12 : 28,
    shadowOffset: { width: 0, height: level === "sm" ? 4 : 12 },
    elevation: level === "sm" ? 2 : 8,
  };
}

/** Keeps the browser page itself (outside the React root) the same colour as the theme, so there is no light flash in dark mode. */
export function useWebPageTheme(t: Theme) {
  useEffect(() => {
    if (!web || typeof document === "undefined") return;
    document.documentElement.style.backgroundColor = t.bg;
    document.documentElement.style.colorScheme = t.dark ? "dark" : "light";
  }, [t]);
}

// Keyboard focus ring (web). A ring is wanted when someone tabs through the page, not after every mouse click,
// so we remember whether the last thing the person did was press Tab or use the pointer.
let keyboardUser = false;
if (web && typeof document !== "undefined") {
  document.addEventListener(
    "keydown",
    (e) => {
      if (e.key === "Tab") keyboardUser = true;
    },
    true,
  );
  document.addEventListener(
    "pointerdown",
    () => {
      keyboardUser = false;
    },
    true,
  );
}
/**
 * Outline style for a focused control. Pass `always` for text fields, which show their focus however they were reached.
 * Returns nothing on phones, where focus is not drawn this way.
 */
export function focusRing(t: Theme, offset = 2, always = false): object {
  if (!web || (!always && !keyboardUser)) return {};
  return {
    outlineWidth: 3,
    outlineStyle: "solid",
    outlineColor: t.brand,
    outlineOffset: offset,
  };
}
