// Sprint 2 "Summaries" screen: the longitudinal history summary, built only from what the server returned.
// Nothing here is invented: dates, counts, quotes, conflicts and gaps are shown only when the history contract carries them.
// History summaries are not listed by the server (see the note in the right-hand card), so earlier ones exist only for this session.
import { useEffect, useRef, useState } from "react";
import { Alert, Pressable, Text, View, useWindowDimensions } from "react-native";
import {
  type History,
  type MedicalDocument,
  type ReportedFact,
} from "@health-wallet/api";
import { presentOriginal } from "./platform";
import {
  BodyText,
  Button,
  Card,
  CanList,
  CardTitle,
  Detail,
  EmptyState,
  Eyebrow,
  PageHeader,
  Pill,
  SideSheet,
  Skeleton,
} from "./ui";
import { Icon } from "./Icon";
import { StatusChip, type StatusKind } from "./design";
import { focusRing, fonts, radius, useTheme } from "./theme";
import { formatBytes, formatDateTime, formatDisplayDate } from "./format";
import { useWorkspaceData } from "./WorkspaceData";
import type { Context, Navigate } from "./Workspace";

// What the server really sends for a history summary (backend/src/summaries/history.ts). The shared `History` type is narrower,
// so the extra, optional fields are described here and read defensively.
type TimelinePoint = {
  date: string;
  date_source: string;
  value: string;
  operator: string | null;
  unit: string | null;
  source_document_ids: string[];
  quotes: string[];
  conflicts_with_same_date: boolean;
  position: "most_recent" | "earlier";
};
type TimelineTest = { test: string; points: TimelinePoint[]; unavailable_in: string[] };
type HistoryTimeline = {
  tests?: TimelineTest[];
  repeated_statements?: { kind: string; quote: string; dates: string[]; source_document_ids: string[] }[];
  date_notice?: string | null;
};
type Entry = History["entries"][number] & {
  generated_at?: string;
  reported_information?: ReportedFact[];
};
type FullHistory = Omit<History, "entries"> & {
  entries: Entry[];
  requested_at?: string;
  assembled_at?: string;
  source_count?: number;
  timeline?: HistoryTimeline | null;
};
type Coverage = { omittedUnsupported?: number; olderNotIncluded?: boolean };

const POLL_MS = 4000;
const POLL_MAX = 30;
const FACTS_SHOWN = 4;

function statusLook(status?: string): { kind: StatusKind; label: string; text: string } {
  switch (status) {
    case "completed":
      return { kind: "ready", label: "Ready", text: "The summary is complete." };
    case "processing":
      return { kind: "working", label: "Being written", text: "The summary is being written now." };
    case "queued":
      return { kind: "waiting", label: "Waiting in line", text: "The summary is waiting to start." };
    case "failed":
      return { kind: "problem", label: "Did not finish", text: "The summary did not finish." };
    default:
      return { kind: "unknown", label: "Status unavailable", text: "The server did not give a status." };
  }
}

/** A small action with a visible name, a focus ring and a 44px target. `label` is the unique accessible name. */
function ActionLink({
  label,
  text,
  icon,
  onPress,
  disabled,
}: {
  label: string;
  text: string;
  icon: "file" | "search" | "chevron";
  onPress: () => void;
  disabled?: boolean;
}) {
  const t = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={(state) => {
        const h = state as { hovered?: boolean; focused?: boolean; pressed?: boolean };
        return [
          {
            flexDirection: "row" as const,
            alignItems: "center" as const,
            gap: 6,
            minHeight: 44,
            minWidth: 44,
            paddingHorizontal: 12,
            paddingVertical: 6,
            borderRadius: radius.sm,
            borderWidth: 1,
            borderColor: h.hovered ? t.brand : t.lineStrong,
            backgroundColor: h.hovered ? t.brandSoft : t.surface,
            opacity: disabled ? 0.5 : 1,
            transform: [{ scale: h.pressed ? 0.98 : 1 }],
          },
          h.focused && focusRing(t),
        ];
      }}
    >
      <Icon name={icon} size={14} color={t.brandText} />
      <Text style={{ fontFamily: fonts.body, fontSize: 13, fontWeight: "600", color: t.brandText }}>{text}</Text>
    </Pressable>
  );
}

/** The exact words the report printed, set apart so nobody mistakes them for the app's own wording. */
function Quote({ children }: { children: string }) {
  const t = useTheme();
  return (
    <View
      style={{
        paddingVertical: 8,
        paddingHorizontal: 12,
        borderLeftWidth: 3,
        borderLeftColor: t.accent,
        borderRadius: 6,
        backgroundColor: t.surface,
      }}
    >
      <Text style={{ fontFamily: fonts.mono, fontSize: 12.5, lineHeight: 18, color: t.ink2 }}>
        {"“" + children + "”"}
      </Text>
    </View>
  );
}

function factTitle(f: ReportedFact) {
  const m = f.measurement;
  if (!m) return f.kind === "reported_diagnosis" ? "Diagnosis as written in the report" : "Finding as written in the report";
  const label = m.label.text ?? m.label.evidence.quote;
  const value = m.value ? (m.value.decimal ?? m.value.text ?? m.value.evidence.quote) : null;
  if (value === null) return `${label} (no value given)`;
  return `${label}: ${m.operator?.symbol ?? ""}${value}${m.unit ? " " + (m.unit.text ?? m.unit.evidence.quote) : ""}`;
}

function FactRow({ fact }: { fact: ReportedFact }) {
  const t = useTheme();
  const range = fact.measurement?.reported_range?.evidence.quote;
  return (
    <View style={{ gap: 6, paddingVertical: 10, borderTopWidth: 1, borderColor: t.line }}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
        <Text style={{ fontFamily: fonts.body, fontSize: 14.5, fontWeight: "700", color: t.ink, flexShrink: 1 }}>
          {factTitle(fact)}
        </Text>
        {fact.certainty === "ambiguous" && <Pill tone="low" icon="alertCircle">Unclear in the report</Pill>}
        {!!fact.conflict_group && <Pill tone="high" icon="alertCircle">Reported differently elsewhere</Pill>}
      </View>
      {!!range && (
        <Text style={{ fontFamily: fonts.body, fontSize: 12.5, color: t.ink2 }}>Range printed in the report: {range}</Text>
      )}
      <Quote>{fact.evidence.quote}</Quote>
    </View>
  );
}

function Header({ children }: { children: string }) {
  const t = useTheme();
  return (
    <Text accessibilityRole="header" style={{ fontFamily: fonts.display, fontSize: 18, fontWeight: "700", color: t.ink }}>
      {children}
    </Text>
  );
}

function Meta({ label, value }: { label: string; value: string }) {
  const t = useTheme();
  return (
    <View style={{ gap: 2 }}>
      <Text style={{ fontFamily: fonts.body, fontSize: 11, letterSpacing: 0.5, color: t.ink3, textTransform: "uppercase" }}>{label}</Text>
      <Text style={{ fontFamily: fonts.body, fontSize: 15, fontWeight: "600", color: t.ink }}>{value}</Text>
    </View>
  );
}

export function HistoryPanelV2(context: Context & { onNavigate?: Navigate; onOpenRecord?: (document: MedicalDocument) => void }) {
  const { api, run, busy, onNavigate, onOpenRecord, live } = context;
  const t = useTheme();
  const wide = useWindowDimensions().width >= 1000;
  const data = useWorkspaceData();
  // The latest summary opened in this session is shown again when you come back to this screen.
  const latest = data.summaries[0];
  const [id, setId] = useState(latest?.id ?? ""),
    [history, setHistory] = useState<FullHistory | undefined>(latest?.data as FullHistory | undefined),
    [sourceCount, setSourceCount] = useState<number | undefined>(latest?.sourceCount),
    [openedAt, setOpenedAt] = useState<string | undefined>(latest?.at),
    [coverage, setCoverage] = useState<Coverage>({}),
    [source, setSource] = useState<MedicalDocument>(),
    [expanded, setExpanded] = useState<Record<string, boolean>>({}),
    [pollNote, setPollNote] = useState("");
  const polls = useRef(0);

  const show = (summary: { id: string; data: History; sourceCount?: number; resetOpenedAt?: boolean; coverage?: Coverage }) => {
    const resolvedSourceCount =
      summary.sourceCount ??
      data.summaries.find((s) => s.id === summary.id)?.sourceCount ??
      (summary.id === id ? sourceCount : undefined) ??
      (summary.data as FullHistory).source_count;
    setId(summary.id);
    setHistory(summary.data as FullHistory);
    setSourceCount(resolvedSourceCount);
    if (summary.coverage) setCoverage(summary.coverage);
    else if (summary.id !== id) setCoverage({});
    setOpenedAt((previous) =>
      summary.resetOpenedAt ? new Date().toISOString() : (previous ?? new Date().toISOString()),
    );
    if (summary.resetOpenedAt || summary.id !== id) polls.current = 0;
    data.saveSummary({ id: summary.id, data: summary.data, sourceCount: resolvedSourceCount });
  };

  // While the server is still writing the summary, ask again every few seconds (at most POLL_MAX times). No new endpoint, no loop without an end.
  const status = history?.status;
  useEffect(() => {
    if (!id || (status !== "queued" && status !== "processing")) return;
    if (polls.current >= POLL_MAX) {
      setPollNote("Still not finished. Press Refresh history summary to check again.");
      return;
    }
    const timer = setTimeout(async () => {
      polls.current += 1;
      try {
        const next = (await api.history(id)).history;
        if (!live()) return;
        setPollNote("");
        show({ id, data: next });
      } catch {
        if (live()) setPollNote("Progress could not be checked just now. Press Refresh history summary to try again.");
      }
    }, POLL_MS);
    return () => clearTimeout(timer);
  }, [id, status, history]);

  const nameFor = (documentId: string) => data.documents.find((d) => d.id === documentId)?.original_filename;

  const openSource = (documentId: string) =>
    void run(async () => {
      const record = (await api.record(documentId)).document;
      if (onOpenRecord) onOpenRecord(record);
      else setSource(record);
    });

  const request = () =>
    void run(async () => {
      const result = await api.requestHistory();
      const extra = result.history as { id: string; source_count: number; omitted_unsupported_records?: number; more_older_records_not_included?: boolean };
      const loaded = (await api.history(result.history.id)).history;
      show({
        id: result.history.id,
        data: loaded,
        sourceCount: result.history.source_count,
        resetOpenedAt: true,
        coverage: { omittedUnsupported: extra.omitted_unsupported_records, olderNotIncluded: extra.more_older_records_not_included },
      });
    });

  const look = statusLook(history?.status);
  const entries = history?.entries ?? [];
  const tests = history?.timeline?.tests ?? [];
  const repeated = history?.timeline?.repeated_statements ?? [];
  const generated = history?.assembled_at ?? openedAt;
  const total = sourceCount ?? history?.source_count;
  const partial = history?.status === "completed" && typeof total === "number" && entries.length < total;

  return (
    <>
      <PageHeader
        title="Summaries"
        subtitle="A plain-language history built only from your uploaded reports, with the exact words each point came from."
      >
        {!!id && (
          <Button
            title="Refresh history summary"
            secondary
            icon="refresh"
            disabled={busy}
            onPress={() =>
              void run(async () => {
                polls.current = 0;
                setPollNote("");
                show({ id, data: (await api.history(id)).history });
              })
            }
          />
        )}
        <Button title="Request history summary" icon="sparkles" disabled={busy} onPress={request} />
      </PageHeader>
      <View style={{ flexDirection: wide ? "row" : "column", gap: 16, alignItems: "flex-start" }}>
        <View style={{ flex: wide ? 1.7 : undefined, width: wide ? undefined : "100%", minWidth: 0, gap: 16 }}>
          {!history && busy && (
            <Card>
              <Skeleton lines={5} />
            </Card>
          )}
          {!history && !busy && (
            <Card>
              <EmptyState title="No summary yet">
                Request a history summary to build one from your reports. Every point links back to the report it came from.
              </EmptyState>
            </Card>
          )}
          {history && (
            <>
              <Card>
                <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                  <View style={{ gap: 4, flexShrink: 1 }}>
                    <Eyebrow>LONGITUDINAL HISTORY</Eyebrow>
                    <Text accessibilityRole="header" style={{ fontFamily: fonts.display, fontSize: 22, fontWeight: "700", color: t.ink, letterSpacing: -0.3 }}>
                      History summary
                    </Text>
                  </View>
                  <StatusChip kind={look.kind} label={look.label} />
                </View>
                <BodyText>Status: {history.status ?? "Unavailable"}</BodyText>
                <BodyText muted>{look.text}</BodyText>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 18, paddingTop: 4 }}>
                  <Meta label="Generated" value={generated ? formatDateTime(generated) : "Unknown"} />
                  <Meta label="Source records" value={typeof total === "number" ? String(total) : "Unknown"} />
                  <Meta label="Report sections" value={String(entries.length)} />
                </View>
                {(history.status === "queued" || history.status === "processing") && (
                  <View style={{ gap: 8 }}>
                    <Skeleton lines={3} />
                    <BodyText muted>
                      {pollNote || "Checking again automatically. You can leave this screen and come back."}
                    </BodyText>
                  </View>
                )}
                {history.status === "failed" && (
                  <View style={{ gap: 10 }}>
                    <BodyText>Summary processing failed. No completed history is available.</BodyText>
                    <BodyText muted>
                      Your reports were not changed. Press Request history summary to try again; there is no way to retry only part of a history summary.
                    </BodyText>
                  </View>
                )}
              </Card>
              <Card>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <Icon name="shield" size={18} color={t.brandText} />
                  <Header>What this covers</Header>
                </View>
                <BodyText>
                  {history.scope === "selected_records_only"
                    ? "Built only from the records selected for this summary."
                    : `Built only from your own records that have extracted text, newest first, up to 20 records.${typeof total === "number" ? ` This summary used ${total}.` : ""}`}
                </BodyText>
                {!!coverage.omittedUnsupported && (
                  <BodyText muted>
                    {`${coverage.omittedUnsupported} ${coverage.omittedUnsupported === 1 ? "record was" : "records were"} left out because ${coverage.omittedUnsupported === 1 ? "it has" : "they have"} no supported content to summarise.`}
                  </BodyText>
                )}
                {!!coverage.olderNotIncluded && (
                  <BodyText muted>Older records beyond the 20 newest were not included.</BodyText>
                )}
                {partial && (
                  <BodyText muted>
                    {`${entries.length} of ${total} source sections are shown. The rest are not part of this summary.`}
                  </BodyText>
                )}
                {!!history.timeline?.date_notice && <BodyText muted>{history.timeline.date_notice}</BodyText>}
              </Card>

              {!!tests.length && (
                <Card>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <Icon name="timeline" size={18} color={t.brandText} />
                    <Header>Reported values by date</Header>
                  </View>
                  <BodyText muted>
                    Values are listed exactly as printed, by date. They are not averaged, ranked or turned into a trend.
                  </BodyText>
                  {tests.map((test) => (
                    <View key={test.test} style={{ gap: 8, padding: 14, borderRadius: radius.md, backgroundColor: t.surface2, borderWidth: 1, borderColor: t.line }}>
                      <Text accessibilityRole="header" style={{ fontFamily: fonts.body, fontSize: 15, fontWeight: "700", color: t.ink }}>
                        {test.test}
                      </Text>
                      {test.points.map((p) => (
                        <View key={[p.date, p.value, p.unit, p.operator].join("|")} style={{ gap: 6, paddingTop: 8, borderTopWidth: 1, borderColor: t.line }}>
                          <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
                            <Text style={{ fontFamily: fonts.mono, fontSize: 15, fontWeight: "700", color: t.ink }}>
                              {`${p.operator ?? ""}${p.value}${p.unit ? " " + p.unit : ""}`}
                            </Text>
                            <Text style={{ fontFamily: fonts.body, fontSize: 12.5, color: t.ink2 }}>
                              {formatDisplayDate(p.date)} · {p.date_source === "document_date" ? "Report date" : "Upload date, not a confirmed test date"}
                            </Text>
                            {p.position === "most_recent" && <Pill tone="brand">Latest in this summary</Pill>}
                            {p.conflicts_with_same_date && <Pill tone="high" icon="alertCircle">Different values on the same date</Pill>}
                          </View>
                          {p.quotes.slice(0, 2).map((q) => (
                            <Quote key={q}>{q}</Quote>
                          ))}
                        </View>
                      ))}
                      {!!test.unavailable_in.length && (
                        <BodyText muted>
                          {`No clear value was reported in ${test.unavailable_in.length} ${test.unavailable_in.length === 1 ? "record" : "records"}.`}
                        </BodyText>
                      )}
                    </View>
                  ))}
                </Card>
              )}

              {!!repeated.length && (
                <Card>
                  <Header>Statements repeated across reports</Header>
                  {repeated.map((r) => (
                    <View key={r.kind + r.quote} style={{ gap: 6 }}>
                      <Quote>{r.quote}</Quote>
                      <BodyText muted>{`Appears in ${r.source_document_ids.length} reports: ${r.dates.map((d) => formatDisplayDate(d)).join(", ")}`}</BodyText>
                    </View>
                  ))}
                </Card>
              )}

              <Card>
                <Header>Sections from each report</Header>
                {entries.map((e, index) => {
                  const facts = e.reported_information ?? [];
                  const open = !!expanded[e.source_document_id];
                  const shown = open ? facts : facts.slice(0, FACTS_SHOWN);
                  const name = nameFor(e.source_document_id);
                  return (
                    <View
                      key={e.source_document_id}
                      style={{ gap: 10, padding: 14, borderRadius: radius.md, backgroundColor: t.surface2, borderWidth: 1, borderColor: t.line }}
                    >
                      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                        <View style={{ gap: 3, flex: 1, minWidth: 0 }}>
                          <Text accessibilityRole="header" style={{ fontFamily: fonts.body, fontSize: 14.5, fontWeight: "700", color: t.ink }}>
                            {`Report ${index + 1}${name ? " · " + name : ""}`}
                          </Text>
                          <Text style={{ fontFamily: fonts.body, fontSize: 12.5, color: t.ink2 }}>
                            {formatDisplayDate(e.date)} · {e.date_source === "document_date" ? "Report date" : "Upload date used"}
                          </Text>
                        </View>
                        <Pill tone="brand">From this report only</Pill>
                      </View>
                      <View style={{ paddingVertical: 10, paddingHorizontal: 12, borderLeftWidth: 3, borderLeftColor: t.brand, borderRadius: 6, backgroundColor: t.surface }}>
                        <BodyText>{e.text ?? "Insufficient supported evidence."}</BodyText>
                      </View>
                      {!!facts.length && (
                        <View>
                          <Text style={{ fontFamily: fonts.body, fontSize: 12, fontWeight: "700", letterSpacing: 0.4, color: t.ink3, textTransform: "uppercase", paddingBottom: 2 }}>
                            Reported in the document
                          </Text>
                          {shown.map((f) => (
                            <FactRow key={f.id} fact={f} />
                          ))}
                          {facts.length > FACTS_SHOWN && (
                            <ActionLink
                              icon="chevron"
                              label={`${open ? "Show fewer" : "Show all " + facts.length} reported items for report ${index + 1}`}
                              text={open ? "Show fewer" : `Show all ${facts.length}`}
                              onPress={() => setExpanded((x) => ({ ...x, [e.source_document_id]: !open }))}
                            />
                          )}
                        </View>
                      )}
                      {!facts.length && (
                        <BodyText muted>No quoted measurements or statements were found in this report.</BodyText>
                      )}
                      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10, paddingTop: 2 }}>
                        <ActionLink
                          icon="file"
                          label={`Check history source [${index + 1}]`}
                          text={`Source [${index + 1}]`}
                          disabled={busy}
                          onPress={() => openSource(e.source_document_id)}
                        />
                        {!!onNavigate && !!name && (
                          <ActionLink
                            icon="search"
                            label={`Find report ${index + 1} in Records`}
                            text="Find in Records"
                            onPress={() => onNavigate("Records", { search: name })}
                          />
                        )}
                      </View>
                    </View>
                  );
                })}
                {!entries.length && <BodyText>No completed source sections yet.</BodyText>}
              </Card>

              <Card>
                <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 10 }}>
                  <Icon name="info" size={18} color={t.brandText} />
                  <View style={{ flex: 1, gap: 4 }}>
                    <Text style={{ fontFamily: fonts.body, fontSize: 14, fontWeight: "700", color: t.ink }}>Not inferred</Text>
                    {history.limitations?.length ? (
                      history.limitations.map((l) => (
                        <BodyText key={l} muted>
                          {l}
                        </BodyText>
                      ))
                    ) : (
                      <BodyText muted>Unsupported or contradictory evidence is not guessed or filled in.</BodyText>
                    )}
                  </View>
                </View>
              </Card>
            </>
          )}
        </View>
        <View style={{ flex: wide ? 1 : undefined, width: wide ? undefined : "100%", minWidth: 0, gap: 16 }}>
          <Card>
            <CardTitle>How this is written</CardTitle>
            <CanList
              items={[
                { ok: true, text: "Repeats what your uploaded reports say." },
                { ok: true, text: "Shows the exact words from the report beside each point." },
                { ok: true, text: "Links each point to the record it came from." },
                { ok: false, text: "No guessing when the evidence is missing." },
                { ok: false, text: "No diagnosis, no treatment advice, no high or low judgement." },
              ]}
            />
          </Card>
          <Card>
            <CardTitle>Earlier summaries</CardTitle>
            {!data.summaries.length && (
              <BodyText muted>Summaries you open in this session are listed here.</BodyText>
            )}
            {data.summaries.map((summary) => (
              <Pressable
                key={summary.id}
                accessibilityRole="button"
                accessibilityLabel={"Open summary from " + formatDisplayDate(summary.at)}
                accessibilityState={{ disabled: busy, selected: summary.id === id }}
                disabled={busy}
                onPress={() =>
                  void run(async () =>
                    show({ id: summary.id, data: (await api.history(summary.id)).history, sourceCount: summary.sourceCount }),
                  )
                }
                style={(state) => {
                  const h = state as { hovered?: boolean; focused?: boolean };
                  return [
                    {
                      flexDirection: "row" as const,
                      alignItems: "center" as const,
                      justifyContent: "space-between" as const,
                      gap: 10,
                      minHeight: 44,
                      padding: 10,
                      borderRadius: radius.md,
                      backgroundColor: h.hovered ? t.surface2 : "transparent",
                    },
                    h.focused && focusRing(t),
                  ];
                }}
              >
                <View style={{ flex: 1 }}>
                  <Text style={{ fontFamily: fonts.body, fontSize: 14, fontWeight: "600", color: t.ink }}>
                    {formatDisplayDate(summary.at)}
                  </Text>
                  <Text style={{ fontFamily: fonts.body, fontSize: 12.5, color: t.ink3 }}>
                    {summary.data.entries.length} {summary.data.entries.length === 1 ? "section" : "sections"}
                    {summary.sourceCount ? ` · ${summary.sourceCount} ${summary.sourceCount === 1 ? "record" : "records"}` : ""}
                  </Text>
                </View>
                {summary.id === id && <Pill tone="ok">Current</Pill>}
              </Pressable>
            ))}
            <BodyText muted>
              The server does not keep a list of past history summaries for you to browse. This list is kept in memory only and is empty again after you sign out or close the page.
            </BodyText>
          </Card>
        </View>
      </View>
      {source && <SourceSheet {...context} document={source} onClose={() => setSource(undefined)} />}
    </>
  );
}

/** A small read-only view of the source record, used when the host screen does not supply its own record drawer. */
function SourceSheet({ document: d, onClose, api, run, busy, live }: Context & { document: MedicalDocument; onClose: () => void }) {
  return (
    <SideSheet visible title={d.original_filename} onClose={onClose}>
      <BodyText muted>This is the record the summary point came from.</BodyText>
      <Detail label="File name" value={d.original_filename} />
      <Detail label="Category" value={d.category_label} />
      <Detail label="Hospital" value={d.hospital_name} />
      <Detail label="Report date" value={d.document_date ? formatDisplayDate(d.document_date) : "Not confirmed"} />
      <Detail label="Uploaded" value={formatDisplayDate(d.uploaded_at)} />
      <Detail label="Size" value={formatBytes(d.size_bytes)} />
      <BodyText muted>Opening or saving a copy of the original happens outside this app's control.</BodyText>
      <View style={{ flexDirection: "row" }}>
        <Button
          title="View / download original"
          disabled={busy}
          onPress={() =>
            Alert.alert(
              "Open original?",
              "You may view or export this file using the device share sheet. Exported copies remain outside app control.",
              [
                { text: "Cancel", style: "cancel" },
                {
                  text: "Confirm",
                  onPress: () =>
                    void run(async () => {
                      const blob = await api.original(d.id);
                      if (live()) await presentOriginal(blob, d, live);
                    }),
                },
              ],
            )
          }
        />
      </View>
    </SideSheet>
  );
}
