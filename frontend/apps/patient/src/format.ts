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

const SHORT_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

const WEEKDAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

const FULL_MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** Formats an ISO date (e.g. "2025-05-09" or timestamp) into "D MMM YYYY" (e.g. "9 May 2025"). */
export function formatDisplayDate(input?: string | null): string {
  if (!input) return "";
  const str = input.trim();
  if (!str) return "";
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(str);
  if (match) {
    const year = match[1];
    const month = SHORT_MONTHS[parseInt(match[2], 10) - 1];
    const day = parseInt(match[3], 10);
    if (month && !Number.isNaN(day)) {
      return `${day} ${month} ${year}`;
    }
  }
  const d = new Date(str);
  if (Number.isNaN(d.getTime())) return str;
  return `${d.getUTCDate()} ${SHORT_MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/** Formats an ISO timestamp or date into "D MMM YYYY, HH:mm" (e.g. "11 Nov 2026, 22:08"). */
export function formatDateTime(input?: string | null): string {
  if (!input) return "";
  const d = new Date(input);
  if (Number.isNaN(d.getTime())) return input;
  const day = d.getDate();
  const month = SHORT_MONTHS[d.getMonth()];
  const year = d.getFullYear();
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${day} ${month} ${year}, ${hh}:${mm}`;
}

/** Formats document file metadata cleanly without trailing separator dots (e.g. "PDF · 209 KB", or just "PDF"). */
export function formatDocSubtitle(
  contentType?: string,
  sizeBytes?: number,
  extra?: string,
): string {
  const parts: string[] = [];
  if (contentType) {
    const kind = fileKind(contentType);
    if (kind) parts.push(kind);
  }
  if (typeof sizeBytes === "number" && sizeBytes > 0) {
    const formatted = formatBytes(sizeBytes);
    if (formatted) parts.push(formatted);
  }
  if (extra && extra.trim()) {
    parts.push(extra.trim());
  }
  return parts.join(" · ");
}

export const longDate = (now = new Date()) =>
  `${WEEKDAYS[now.getDay()]}, ${now.getDate()} ${FULL_MONTHS[now.getMonth()]} ${now.getFullYear()}`;

export function pluralize(
  count: number,
  singular: string,
  plural = singular + "s",
): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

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
      icon: "test-tube" as IconName,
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
