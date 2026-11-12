// Small pure helpers shared by the screens: sizes, dates, greetings and the look of each record category.
// Nothing here reads or writes any data; it only formats what the backend already returned.
import type { Category } from "@health-wallet/api";
import type { IconName } from "./Icon";
import type { Theme } from "./theme";

/** 214016 -> "209 KB". Sizes come from the document's size_bytes. */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "";
  if (bytes < 1024) return bytes + " B";
  if (bytes < 1024 * 1024) return Math.round(bytes / 1024) + " KB";
  if (bytes < 1024 * 1024 * 1024)
    return (
      (bytes / (1024 * 1024)).toFixed(bytes < 10 * 1024 * 1024 ? 1 : 0) + " MB"
    );
  return (bytes / 1024 ** 3).toFixed(1) + " GB";
}

/** "application/pdf" -> "PDF". Anything unexpected is shown as "File". */
export function fileKind(contentType: string): string {
  if (contentType === "application/pdf") return "PDF";
  if (contentType === "image/jpeg") return "JPG";
  if (contentType === "image/png") return "PNG";
  return "File";
}

export function greeting(now = new Date()): string {
  const hour = now.getHours();
  return hour < 12
    ? "Good morning"
    : hour < 18
      ? "Good afternoon"
      : "Good evening";
}

export const longDate = (now = new Date()) =>
  now.toLocaleDateString(undefined, {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

/** "2026-11-02" -> { day: "2", month: "Nov", year: "2026" }, read as UTC like the server does. */
export function dayMonth(iso: string): {
  day: string;
  month: string;
  year: string;
} {
  const d = new Date(iso + "T00:00:00Z");
  if (Number.isNaN(d.getTime())) return { day: iso, month: "", year: "" };
  return {
    day: String(d.getUTCDate()),
    month: d.toLocaleDateString(undefined, { month: "short", timeZone: "UTC" }),
    year: String(d.getUTCFullYear()),
  };
}

/** "Muhammad Tayyab Aslam" -> "MT" (first and last word). */
export function initialsOf(name: string): string {
  const words = name.split(/\s+/).filter(Boolean);
  if (!words.length) return "";
  const pair =
    words.length === 1 ? [words[0]] : [words[0], words[words.length - 1]];
  return pair.map((w) => w[0].toUpperCase()).join("");
}

/** The tinted icon square, icon and pill colour used for each record category everywhere. */
export function categoryLook(t: Theme, category: Category) {
  if (category === "lab_report")
    return {
      box: t.brandSoft,
      ink: t.brandText,
      tone: "brand" as const,
      icon: "records" as IconName,
      short: "Lab report",
    };
  if (category === "prescription")
    return {
      box: t.lowSoft,
      ink: t.low,
      tone: "low" as const,
      icon: "pill" as IconName,
      short: "Prescription",
    };
  return {
    box: t.surface3,
    ink: t.ink2,
    tone: "muted" as const,
    icon: "file" as IconName,
    short: "Other",
  };
}
