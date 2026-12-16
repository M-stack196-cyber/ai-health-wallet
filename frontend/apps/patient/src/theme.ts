// Design tokens for the patient app. Values come from the HealthWallet reference design (light and dark palettes).
// Everything here is plain React Native: no CSS files and no web-only libraries. The theme follows the system
// setting through React Native's useColorScheme, on web and on phones.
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
// It is kept in memory only (this app writes nothing to browser storage), so a reload returns to "system".
export type ThemePreference = "system" | "light" | "dark";
let preference: ThemePreference = "system";
const listeners = new Set<() => void>();
export function setThemePreference(next: ThemePreference) {
  preference = next;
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
 * Fonts from the reference design. They are loaded on the web only; on a phone the system font is used
 * (a custom font there would need an extra Expo font package, which this project does not add).
 * Each web stack ends in system fonts so the page is readable while the web fonts load or if they cannot load.
 */
export const fonts = {
  display: web
    ? '"Bricolage Grotesque", "Figtree", system-ui, sans-serif'
    : undefined,
  body: web
    ? '"Figtree", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif'
    : undefined,
  mono: web
    ? '"JetBrains Mono", ui-monospace, "SF Mono", Menlo, Consolas, monospace'
    : Platform.select({ ios: "Menlo", default: "monospace" }),
};

const FONT_URL =
  "https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,500..700&family=Figtree:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500&display=swap";
/** Adds the Google Fonts link once. Web only; does nothing on phones or in tests. */
function loadWebFonts() {
  if (
    !web ||
    typeof document === "undefined" ||
    document.getElementById("hw-fonts")
  )
    return;
  const link = document.createElement("link");
  link.id = "hw-fonts";
  link.rel = "stylesheet";
  link.href = FONT_URL;
  document.head.appendChild(link);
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
