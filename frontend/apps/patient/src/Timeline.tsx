// Sprint 2 Timeline screen. Records in the order the server returned them (newest first), grouped by year and month using
// each record's real event_date. Nothing is invented: no events, no trends, no interpretation.
//  - Server filter: category (GET /timeline?category=). Year filter: client side, on the entries already loaded.
//    The server's date filters (uploaded_from/to) filter by UPLOAD date, so they are not offered as "document date" filters.
//  - Each entry says whether it sits on its confirmed document date or on its upload date (date_source).
//  - Values: only records that ALREADY have a patient-requested summary (WorkspaceData.reportedValues, at most the newest 8
//    records, read once by the shared provider) show a "values printed" chip. Nothing extra is requested here.
//  - Comparison: the same printed label and unit found in two or more of those records is listed side by side, exactly as
//    printed, with the record it came from. No high/low/normal wording, no arrows, no trend claim.
import React, { useEffect, useState } from "react";
import { Pressable, Text, View, useWindowDimensions } from "react-native";
import type { Category, TimelineEntry, Timeline } from "@health-wallet/api";
import type { Context } from "./Workspace";
import { BodyText, Button, Card, CardTitle, EmptyState, PageHeader, Pill, Skeleton } from "./ui";
import { Icon } from "./Icon";
import { focusRing, fonts, radius, touchTarget, typeScale, useTheme } from "./theme";
import { categoryLook, dayMonth, formatDisplayDate } from "./format";
import { useWorkspaceData, type ReportedValue } from "./WorkspaceData";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const monthName = (iso: string) => MONTHS[Number(iso.slice(5, 7)) - 1] ?? "";

interface Comparison {
  label: string;
  unit: string;
  rows: { documentId: string; date: string; value: string; range?: string }[];
}
/** Same printed label and unit in at least two different loaded records. Uses only what the summaries already printed. */
export function buildComparisons(values: ReportedValue[], dates: Map<string, string>): Comparison[] {
  const groups = new Map<string, Comparison>();
  for (const v of values) {
    const m = v.fact.measurement;
    const date = dates.get(v.documentId);
    if (!m?.label.text || !m.value?.decimal || !date) continue;
    const unit = m.unit?.text ?? "";
    const key = m.label.text.trim().toLowerCase() + "|" + unit.trim().toLowerCase();
    const g = groups.get(key) ?? { label: m.label.text.trim(), unit, rows: [] };
    if (g.rows.some((r) => r.documentId === v.documentId)) continue; // one row per record
    g.rows.push({
      documentId: v.documentId,
      date,
      value: (m.operator?.symbol && m.operator.symbol !== "=" ? m.operator.symbol + " " : "") + m.value.decimal,
      range: m.reported_range?.text,
    });
    groups.set(key, g);
  }
  return [...groups.values()]
    .filter((g) => g.rows.length >= 2)
    .map((g) => ({ ...g, rows: g.rows.sort((a, b) => b.date.localeCompare(a.date)) }));
}

export function TimelinePanelV2(
  context: Context & {
    /** Opens the record's detail. Without it, entries are shown but not pressable. */
    onOpenRecord?: (documentId: string) => void;
  },
) {
  const { api, run, busy, onOpenRecord } = context;
  const t = useTheme();
  const data = useWorkspaceData();
  const width = useWindowDimensions().width;
  const wide = width >= 1180;
  const phone = width < 600;
  const [timeline, setTimeline] = useState<Timeline>(),
    [category, setCategory] = useState<"" | Category>(""),
    [year, setYear] = useState(""),
    [failed, setFailed] = useState(false);
  async function load(cat: "" | Category, append = false, current?: Timeline) {
    setFailed(false);
    try {
      const r = await api.timeline({
        limit: 20,
        offset: append ? (current?.entries.length ?? 0) : 0,
        ...(cat ? { category: cat } : {}),
      });
      setTimeline(append && current ? { ...r, entries: [...current.entries, ...r.entries] } : r);
    } catch (e) {
      setFailed(true);
      throw e;
    }
  }
  useEffect(() => {
    void run(() => load(category));
  }, [category]);

  const all = timeline?.entries ?? [];
  const years = [...new Set(all.map((e) => e.event_date.slice(0, 4)))];
  const entries = all.filter((e) => !year || e.event_date.startsWith(year));
  const groups: { year: string; months: { month: string; entries: TimelineEntry[] }[] }[] = [];
  for (const e of entries) {
    const y = e.event_date.slice(0, 4);
    const m = e.event_date.slice(0, 7);
    let g = groups[groups.length - 1];
    if (!g || g.year !== y) groups.push((g = { year: y, months: [] }));
    const lastM = g.months[g.months.length - 1];
    if (lastM && lastM.month === m) lastM.entries.push(e);
    else g.months.push({ month: m, entries: [e] });
  }
  const dated = all.map((e) => e.event_date).sort();
  const uploadDated = all.filter((e) => e.date_source !== "document_date").length;
  const hospitals = new Set(all.map((e) => e.document.hospital_name)).size;
  const dateById = new Map(all.map((e) => [e.source_document_id, e.event_date]));
  const printed = new Map<string, number>();
  for (const v of data.reportedValues)
    if (v.fact.measurement?.value?.decimal) printed.set(v.documentId, (printed.get(v.documentId) ?? 0) + 1);
  const comparisons = buildComparisons(data.reportedValues, dateById);
  const nameById = new Map(all.map((e) => [e.source_document_id, e.document.original_filename]));

  const summary = (
    <Card>
      <CardTitle>Chronology summary</CardTitle>
      {!timeline && !failed && <Skeleton lines={3} />}
      {!!timeline && !all.length && <BodyText muted>Nothing to summarise yet.</BodyText>}
      {!!all.length && (
        <>
          <BodyText>
            {all.length} {all.length === 1 ? "record" : "records"}
            {timeline?.pagination.has_more ? " loaded so far" : ""}, from {formatDisplayDate(dated[0])} to{" "}
            {formatDisplayDate(dated[dated.length - 1])}, across {hospitals}{" "}
            {hospitals === 1 ? "hospital or lab" : "hospitals and labs"}.
          </BodyText>
          {!!uploadDated && (
            <BodyText muted>
              {uploadDated} {uploadDated === 1 ? "record is" : "records are"} placed by upload date because no document date was given.
            </BodyText>
          )}
        </>
      )}
    </Card>
  );
  const compare = (
    <Card>
      <CardTitle>Values printed in more than one record</CardTitle>
      {!comparisons.length ? (
        <BodyText muted>
          Nothing to compare yet. A value appears here when the same test name and unit were printed in two or more of your newest
          records that already have a summary.
        </BodyText>
      ) : (
        <>
          <BodyText muted>Exactly as printed in each report. Not interpreted, and no trend is drawn.</BodyText>
          {comparisons.slice(0, 6).map((c) => (
            <View key={c.label + c.unit} style={{ gap: 6, paddingTop: 6, borderTopWidth: 1, borderColor: t.line }}>
              <Text accessibilityRole="header" style={{ fontFamily: fonts.body, fontSize: 14.5, fontWeight: "700", color: t.ink }}>
                {c.label}
                {c.unit ? " (" + c.unit + ")" : ""}
              </Text>
              {c.rows.map((r) => (
                <Pressable
                  key={r.documentId}
                  accessibilityRole="button"
                  accessibilityLabel={`${c.label} ${r.value} ${c.unit}, ${formatDisplayDate(r.date)}${r.range ? ", range printed " + r.range : ""}. Open source record ${nameById.get(r.documentId) ?? ""}`}
                  disabled={!onOpenRecord}
                  onPress={() => onOpenRecord?.(r.documentId)}
                  style={(s) => [
                    { flexDirection: "row" as const, alignItems: "center" as const, justifyContent: "space-between" as const, gap: 10, minHeight: touchTarget },
                    (s as { focused?: boolean }).focused && focusRing(t),
                  ]}
                >
                  <View aria-hidden style={{ flex: 1, minWidth: 0 }}>
                    <Text style={{ fontFamily: fonts.body, fontSize: 13.5, color: t.ink2 }}>{formatDisplayDate(r.date)}</Text>
                    <Text numberOfLines={1} style={{ fontFamily: fonts.body, fontSize: 12, color: t.ink3 }}>
                      {r.range ? "Range printed: " + r.range : "No range printed"}
                    </Text>
                  </View>
                  <Text aria-hidden style={{ fontFamily: fonts.mono, fontSize: 16, fontWeight: "700", color: t.ink }}>
                    {r.value}
                  </Text>
                </Pressable>
              ))}
            </View>
          ))}
        </>
      )}
    </Card>
  );

  return (
    <>
      <PageHeader title="Timeline" subtitle="Your records in the order they happened, by document date." />
      <Card>
        <FilterRow
          label="Filter timeline"
          value={category}
          options={[
            ["", "Everything"],
            ["lab_report", "Lab report"],
            ["prescription", "Prescription"],
            ["other_medical_document", "Other"],
          ]}
          onChange={(v) => {
            setYear("");
            setTimeline(undefined);
            setCategory(v as "" | Category);
          }}
          disabled={busy}
        />
        {years.length > 1 && (
          <FilterRow
            label="Filter by year"
            value={year}
            options={[["", "All years"], ...years.map((y) => [y, y] as [string, string])]}
            onChange={setYear}
          />
        )}
      </Card>
      <View style={{ flexDirection: wide ? "row" : "column", gap: 16, alignItems: "flex-start" }}>
        <View style={{ flex: wide ? 1.6 : undefined, width: wide ? undefined : "100%", minWidth: 0, gap: 4 }}>
          {!wide && summary}
          {!timeline && busy && (
            <Card>
              <Skeleton lines={4} />
            </Card>
          )}
          {failed && !timeline && (
            <Card>
              <EmptyState title="The timeline could not be loaded">Check your connection and try again.</EmptyState>
              <View style={{ alignItems: "center" }}>
                <Button title="Try again" icon="refresh" disabled={busy} onPress={() => void run(() => load(category))} />
              </View>
            </Card>
          )}
          {groups.map((g) => (
            <View key={g.year} style={{ gap: 4 }}>
              <View style={{ flexDirection: "row", alignItems: "baseline", gap: 10, paddingVertical: 8 }}>
                <Text accessibilityRole="header" style={{ fontFamily: fonts.display, fontSize: typeScale.h2.fontSize, fontWeight: "600", color: t.ink }}>
                  {g.year}
                </Text>
                <Text style={{ fontFamily: fonts.body, fontSize: 13, color: t.ink3 }}>
                  {g.months.reduce((n, m) => n + m.entries.length, 0)} records
                </Text>
              </View>
              {g.months.map((m) => (
                <View key={m.month}>
                  <Text
                    accessibilityRole="header"
                    style={{ fontFamily: fonts.body, fontSize: 12, fontWeight: "700", letterSpacing: 1, color: t.brandText, textTransform: "uppercase", paddingTop: 10, paddingBottom: 6, paddingLeft: phone ? 2 : 8 }}
                  >
                    {monthName(m.month)}
                  </Text>
                  {m.entries.map((e) => (
                    <EntryRow key={e.source_document_id} entry={e} phone={phone} count={printed.get(e.source_document_id)} onOpen={onOpenRecord} />
                  ))}
                </View>
              ))}
            </View>
          ))}
          {timeline && !entries.length && (
            <Card>
              <EmptyState title="Nothing on the timeline yet">
                {all.length || category ? "No records match this filter." : "No available timeline records."}
              </EmptyState>
            </Card>
          )}
          {timeline?.pagination.has_more && (
            <View style={{ flexDirection: "row" }}>
              <Button title="Load more timeline entries" disabled={busy} onPress={() => void run(() => load(category, true, timeline))} />
            </View>
          )}
        </View>
        <View style={{ flex: wide ? 1 : undefined, width: wide ? undefined : "100%", minWidth: 0, gap: 16 }}>
          {wide && summary}
          {compare}
          <Card>
            <BodyText muted>
              Trend lines are not drawn. Values exist only for records whose summary you requested, and the app does not judge them.
            </BodyText>
          </Card>
        </View>
      </View>
    </>
  );
}

function FilterRow({
  label,
  value,
  options,
  onChange,
  disabled = false,
}: {
  label: string;
  value: string;
  options: [string, string][];
  onChange: (v: string) => void;
  disabled?: boolean;
}) {
  const t = useTheme();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
      {options.map(([v, l]) => {
        const on = v === value;
        return (
          <Pressable
            key={v}
            accessibilityRole="radio"
            accessibilityLabel={l}
            aria-checked={on}
            accessibilityState={{ checked: on, disabled }}
            disabled={disabled}
            onPress={() => onChange(v)}
            style={(s) => [
              {
                minHeight: 36,
                paddingHorizontal: 14,
                justifyContent: "center" as const,
                borderRadius: 18,
                borderWidth: 1,
                borderColor: on ? t.brand : t.line,
                backgroundColor: on ? t.brand : t.surface,
              },
              (s as { focused?: boolean }).focused && focusRing(t),
            ]}
          >
            <Text style={{ fontFamily: fonts.body, fontSize: 13.5, fontWeight: "600", color: on ? t.brandInk : t.ink2 }}>{l}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function EntryRow({
  entry: e,
  phone,
  count,
  onOpen,
}: {
  entry: TimelineEntry;
  phone: boolean;
  count?: number;
  onOpen?: (id: string) => void;
}) {
  const t = useTheme();
  const look = categoryLook(t, e.document.category);
  const when = dayMonth(e.event_date);
  const confirmed = e.date_source === "document_date";
  const label = `${e.document.original_filename}, ${look.short}, ${e.document.hospital_name}, ${formatDisplayDate(e.event_date)}, ${confirmed ? "document date" : "placed by upload date"}`;
  return (
    <View style={{ flexDirection: "row", gap: 10 }}>
      {!phone && (
        <View style={{ width: 44, alignItems: "flex-end", paddingTop: 14 }}>
          <Text style={{ fontFamily: fonts.display, fontSize: 20, fontWeight: "600", color: t.ink }}>{when.day}</Text>
          <Text style={{ fontFamily: fonts.body, fontSize: 12, color: t.ink3 }}>{when.month}</Text>
        </View>
      )}
      <View style={{ width: 36, alignItems: "center" }}>
        <View aria-hidden style={{ position: "absolute", top: 0, bottom: 0, left: 17, width: 2, backgroundColor: t.line }} />
        <View
          aria-hidden
          style={{ marginTop: 12, width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: look.box, borderWidth: 2, borderColor: t.bg }}
        >
          <Icon name={look.icon} size={16} color={look.ink} />
        </View>
      </View>
      <View style={{ flex: 1, minWidth: 0, paddingBottom: 12 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={"Open " + label}
          disabled={!onOpen}
          onPress={() => onOpen?.(e.source_document_id)}
          style={(s) => {
            const h = s as { hovered?: boolean; focused?: boolean };
            return [
              { gap: 6, padding: 14, minHeight: touchTarget, borderRadius: radius.md, borderWidth: 1, borderColor: h.hovered ? t.lineStrong : t.line, backgroundColor: t.surface },
              h.focused && focusRing(t),
            ];
          }}
        >
          <View style={{ flexDirection: phone ? "column" : "row", alignItems: "flex-start", justifyContent: "space-between", gap: 8 }}>
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <Text numberOfLines={2} style={{ fontFamily: fonts.body, fontSize: 15, lineHeight: 21, fontWeight: "600", color: t.ink }}>
                {e.document.original_filename}
              </Text>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <Icon name="hospital" size={13} color={t.ink3} />
                <Text numberOfLines={2} style={{ flex: 1, fontFamily: fonts.body, fontSize: 13, lineHeight: 19, color: t.ink2 }}>
                  {e.document.hospital_name}
                </Text>
              </View>
            </View>
            <Pill tone={look.tone} icon={look.icon}>
              {look.short}
            </Pill>
          </View>
          <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
            <Text style={{ fontFamily: fonts.body, fontSize: 13, color: t.ink2 }}>
              {phone ? formatDisplayDate(e.event_date) + " · " : ""}
              {confirmed ? "Document date" : "Upload date used"}
            </Text>
            {!confirmed && <Pill tone="high">Upload date</Pill>}
            {!!count && <Pill tone="brand">{count === 1 ? "1 value printed" : count + " values printed"}</Pill>}
          </View>
        </Pressable>
      </View>
    </View>
  );
}
