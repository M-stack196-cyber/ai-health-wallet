// Sprint 1 design-system building blocks that sit on top of theme.ts tokens and ui.tsx.
// Plain React Native, so the same pieces run on the web build and on phones. No data is read here; callers pass numbers in.
import { Text, View } from "react-native";
import { Icon, type IconName } from "./Icon";
import { fonts, radius, typeScale, useTheme } from "./theme";

export type MeterSegment = { key: string; label: string; value: number; color: string };

/**
 * A proportion bar that never relies on colour alone: every segment is named and counted in the legend underneath,
 * and the bar itself is hidden from screen readers in favour of one spoken summary.
 */
export function Meter({
  segments,
  height = 10,
  summary,
}: {
  segments: MeterSegment[];
  height?: number;
  /** Spoken description, for example "3 lab reports, 1 prescription". */
  summary: string;
}) {
  const t = useTheme();
  const total = segments.reduce((sum, s) => sum + s.value, 0);
  return (
    <View accessible role="group" accessibilityLabel={summary} style={{ gap: 10 }}>
      <View
        aria-hidden
        style={{
          flexDirection: "row",
          height,
          borderRadius: height / 2,
          overflow: "hidden",
          backgroundColor: t.surface3,
          gap: 2,
        }}
      >
        {total > 0 &&
          segments
            .filter((s) => s.value > 0)
            .map((s) => (
              <View key={s.key} style={{ flexGrow: s.value, flexBasis: 0, backgroundColor: s.color, minWidth: 6 }} />
            ))}
      </View>
      <View aria-hidden style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 16, rowGap: 6 }}>
        {segments.map((s) => (
          <View key={s.key} style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: s.color }} />
            <Text style={{ fontFamily: fonts.body, fontSize: typeScale.small.fontSize, color: t.ink2 }}>
              {s.label}{" "}
              <Text style={{ fontFamily: fonts.mono, fontWeight: "600", color: t.ink }}>{s.value}</Text>
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

/** One labelled fact: small caption above a value. Used in side panels. */
export function Fact({ label, value, icon }: { label: string; value: string; icon?: IconName }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10, minWidth: 0, flex: 1 }}>
      {!!icon && (
        <View style={{ width: 32, height: 32, borderRadius: 9, backgroundColor: t.surface2, alignItems: "center", justifyContent: "center" }}>
          <Icon name={icon} size={16} color={t.brandText} />
        </View>
      )}
      <View style={{ minWidth: 0, flexShrink: 1 }}>
        <Text style={{ fontFamily: fonts.body, fontSize: typeScale.micro.fontSize, letterSpacing: 0.4, color: t.ink3, textTransform: "uppercase" }}>
          {label}
        </Text>
        <Text numberOfLines={1} style={{ fontFamily: fonts.body, fontSize: typeScale.body.fontSize, fontWeight: "600", color: t.ink }}>
          {value}
        </Text>
      </View>
    </View>
  );
}

/** Status shown as icon + words, never colour alone. */
export type StatusKind = "ready" | "working" | "waiting" | "problem" | "unknown";
export function statusLook(kind: StatusKind, t: ReturnType<typeof useTheme>): { icon: IconName; bg: string; fg: string } {
  switch (kind) {
    case "ready":
      return { icon: "checkCircle", bg: t.okSoft, fg: t.ok };
    case "working":
      return { icon: "clock", bg: t.highSoft, fg: t.high };
    case "waiting":
      return { icon: "clock2", bg: t.lowSoft, fg: t.low };
    case "problem":
      return { icon: "alertCircle", bg: t.dangerSoft, fg: t.danger };
    default:
      return { icon: "info", bg: t.surface3, fg: t.ink2 };
  }
}
export function StatusChip({ kind, label }: { kind: StatusKind; label: string }) {
  const t = useTheme();
  const look = statusLook(kind, t);
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 5,
        alignSelf: "flex-start",
        paddingHorizontal: 8,
        paddingVertical: 3,
        borderRadius: radius.sm + 4,
        backgroundColor: look.bg,
      }}
    >
      <Icon name={look.icon} size={12} color={look.fg} />
      <Text style={{ fontFamily: fonts.body, fontSize: 11.5, fontWeight: "700", color: look.fg }}>{label}</Text>
    </View>
  );
}

/** Maps backend words to a chip. Anything not recognised is shown as unknown, never as a success. */
export function extractionChip(state: string | null): { kind: StatusKind; label: string } {
  if (state === "completed") return { kind: "ready", label: "Text extracted" };
  if (state === "processing" || state === "running") return { kind: "working", label: "Extracting…" };
  if (state === "queued" || state === "pending") return { kind: "waiting", label: "Queued" };
  if (state === "failed") return { kind: "problem", label: "Extraction failed" };
  return { kind: "unknown", label: "Status unavailable" };
}
export function indexingChip(state: string | null): { kind: StatusKind; label: string } {
  if (state === "indexed") return { kind: "ready", label: "Searchable by AI" };
  if (state === "processing") return { kind: "working", label: "Preparing search…" };
  if (state === "pending") return { kind: "waiting", label: "Not searchable yet" };
  if (state === "retry_scheduled") return { kind: "working", label: "Search retry scheduled" };
  if (state === "stale") return { kind: "waiting", label: "Search needs refresh" };
  if (state === "failed") return { kind: "problem", label: "Search setup failed" };
  return { kind: "unknown", label: "Status unavailable" };
}
