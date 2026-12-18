// "Ask your records": a records-intelligence workspace, not a chat toy.
// Left: a readable conversation and an always-reachable composer. Right (wide screens): the evidence ledger and the
// list of records that are really searchable. On tablets the evidence opens inside the answer; on phones it opens in a bottom sheet.
//
// Honest by design:
//  - Only the states the API really returns are shown: answered (grounded), insufficient, and a failed request.
//    RagResult.mode is a plain label from the server and is shown as such, never interpreted.
//  - "Searchable" is claimed only for records whose own indexing-status said "indexed". Anything else is shown as it is.
//  - The conversation lives in this screen's memory only. Nothing is saved, streamed or cancellable, and nothing is put in browser storage.
//  - Suggested questions are built from the categories and hospitals of records that are really searchable.
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import {
  ApiError,
  InputError,
  categories,
  safeMessage,
  type MedicalDocument,
  type RagResult,
} from "@health-wallet/api";
import type { Context } from "./Workspace";
import { Icon, type IconName } from "./Icon";
import { Button, Field, PageHeader, Pill } from "./ui";
import { Meter, StatusChip, indexingChip } from "./design";
import { formatDisplayDate } from "./format";
import { closeCitationPreview, previewCitationOriginal } from "./platform";
import { STATUS_LIMIT, useWorkspaceData } from "./WorkspaceData";
import { focusRing, fonts, radius, shadow, touchTarget, typeScale, useTheme } from "./theme";

type Citation = RagResult["citations"][number];
type Turn = {
  id: number;
  question: string;
  status: "pending" | "done" | "error";
  result?: RagResult;
  error?: { title: string; detail: string };
};
type Layout = "desktop" | "tablet" | "phone";

// The server accepts at most 1000 bytes; counting bytes keeps text in other scripts from being refused.
const questionBytes = (q: string) =>
  typeof TextEncoder !== "undefined" ? new TextEncoder().encode(q).length : q.length;
// The backend appends this sentence to answers about symptoms (backend/src/rag/client.ts safetyNotice).
const SAFETY_MARK = "This service does not diagnose";

/** Turns a failed request into words a patient can act on. Raw driver or server text is never shown. */
function describeError(e: unknown): { title: string; detail: string } {
  if (e instanceof ApiError) {
    if (e.code === "RAG_UNAVAILABLE")
      return {
        title: "Record questions are unavailable right now",
        detail: "The answering service did not respond. Your records are unchanged. Try again in a moment.",
      };
    if (e.code === "RAG_SOURCE_NOT_READY")
      return {
        title: "A record is still being prepared",
        detail: "A record needs finished text extraction before it can be searched. Check Searchable records, then try again.",
      };
    if (e.status === 429)
      return { title: "Too many questions", detail: "Wait a little before asking again." };
    if (e.status === 400 || e.status === 422)
      return {
        title: "That question could not be sent",
        detail: "Use plain text of up to 1000 bytes, without special control characters, then send it again.",
      };
    if (e.status === 401 || e.status === 403)
      return { title: "Your session needs attention", detail: "Sign in again, then ask your question." };
  }
  return {
    title: "The question did not go through",
    detail: e instanceof InputError || e instanceof ApiError ? safeMessage(e) : "Something went wrong. Try again.",
  };
}

/** Splits the safety sentence off an answer so it can be shown as its own notice. */
function splitAnswer(answer: string) {
  const at = answer.indexOf(SAFETY_MARK);
  if (at < 0) return { body: answer, notice: "" };
  return { body: answer.slice(0, at).trim(), notice: answer.slice(at).trim() };
}

/** One answer line: its text without the [C1] markers, and the markers themselves. */
function parseLine(line: string) {
  const ids: string[] = [];
  const text = line
    .replace(/\s*\[(C\d+)\]/g, (_m, id: string) => {
      if (!ids.includes(id)) ids.push(id);
      return "";
    })
    .trim();
  const bullet = text.startsWith("• ");
  return { text: bullet ? text.slice(2) : text, bullet, ids };
}

const citationDate = (c: Citation) => c.document_date ?? c.upload_date?.slice(0, 10);
const citationPage = (c: Citation) => (c.page === null ? "Page unavailable" : `Page ${c.page}`);

function Surface({ children, tint }: { children: ReactNode; tint?: string }) {
  const t = useTheme();
  return (
    <View
      style={[
        {
          padding: 16,
          gap: 12,
          borderRadius: radius.lg,
          borderWidth: 1,
          borderColor: t.line,
          backgroundColor: tint ?? t.surface,
        },
        shadow(t, "sm"),
      ]}
    >
      {children}
    </View>
  );
}
function Heading({ icon, children, meta }: { icon: IconName; children: string; meta?: ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
      <View style={{ width: 28, height: 28, borderRadius: 8, backgroundColor: t.brandSoft, alignItems: "center", justifyContent: "center" }}>
        <Icon name={icon} size={16} color={t.brandText} />
      </View>
      <Text accessibilityRole="header" style={{ flex: 1, fontFamily: fonts.display, fontSize: 16, fontWeight: "600", color: t.ink, letterSpacing: -0.2 }}>
        {children}
      </Text>
      {meta}
    </View>
  );
}
function Muted({ children }: { children: ReactNode }) {
  const t = useTheme();
  return (
    <Text style={{ fontFamily: fonts.body, fontSize: typeScale.small.fontSize, lineHeight: 19, color: t.ink2 }}>
      {children}
    </Text>
  );
}

/** One piece of evidence: the quoted line, where it came from, and the two ways to reach the original report. */
function EvidenceDetail({
  c,
  doc,
  selected,
  busy,
  onCheck,
  onOpen,
}: {
  c: Citation;
  doc?: MedicalDocument;
  selected?: boolean;
  busy: boolean;
  onCheck: (c: Citation) => void;
  onOpen?: (id: string) => void;
}) {
  const t = useTheme();
  return (
    <View
      style={{
        gap: 10,
        padding: 12,
        borderRadius: radius.md,
        borderWidth: selected ? 2 : 1,
        borderColor: selected ? t.brand : t.line,
        backgroundColor: t.surface,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <View style={{ paddingHorizontal: 7, paddingVertical: 2, borderRadius: 6, backgroundColor: t.brandSoft }}>
          <Text style={{ fontFamily: fonts.mono, fontSize: 12, fontWeight: "700", color: t.brandText }}>{c.id}</Text>
        </View>
        <Text numberOfLines={2} style={{ flex: 1, fontFamily: fonts.body, fontSize: 14, fontWeight: "700", color: t.ink }}>
          {c.document_name}
        </Text>
      </View>
      <Text style={{ fontFamily: fonts.body, fontSize: 12.5, color: t.ink2 }}>
        {[doc?.category_label, doc?.hospital_name, citationDate(c), citationPage(c)].filter(Boolean).join(" · ")}
      </Text>
      <View style={{ flexDirection: "row", gap: 10 }}>
        <View style={{ width: 3, borderRadius: 2, backgroundColor: t.accent }} />
        <Text selectable style={{ flex: 1, fontFamily: fonts.body, fontSize: 14.5, lineHeight: 22, color: t.ink }}>
          “{c.quote}”
        </Text>
      </View>
      <Text style={{ fontFamily: fonts.body, fontSize: 12, color: t.ink3 }}>
        Exact words from your report. Open the original to read them in context.
      </Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        <Button title={"Check citation " + c.id} variant="soft" icon="file" disabled={busy} onPress={() => onCheck(c)} />
        {!!onOpen && <Button title={"Open record " + c.id} variant="ghost" icon="arrowUpRight" onPress={() => onOpen(c.document_id)} />}
      </View>
    </View>
  );
}

/** Compact source card under an answer. It selects the evidence; where the evidence appears depends on the screen size. */
function SourceCard({
  c,
  active,
  expanded,
  onPress,
  children,
}: {
  c: Citation;
  active: boolean;
  expanded: boolean;
  onPress: () => void;
  children?: ReactNode;
}) {
  const t = useTheme();
  return (
    <View
      style={{
        borderRadius: radius.md,
        borderWidth: active ? 2 : 1,
        borderColor: active ? t.brand : t.line,
        backgroundColor: t.surface2,
        overflow: "hidden",
      }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Show evidence ${c.id} from ${c.document_name}`}
        accessibilityState={{ expanded }}
        onPress={onPress}
        style={(state) => [
          { minHeight: touchTarget, padding: 12, gap: 4, backgroundColor: (state as { hovered?: boolean }).hovered ? t.surface3 : "transparent" },
          (state as { focused?: boolean }).focused && focusRing(t),
        ]}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Icon name="file" size={16} color={t.brandText} />
          <Text numberOfLines={1} style={{ flex: 1, fontFamily: fonts.body, fontSize: 14, fontWeight: "700", color: t.ink }}>
            {`${c.id} · ${c.document_name}`}
          </Text>
          <Icon name="chevron" size={14} color={t.ink3} />
        </View>
        <Text style={{ fontFamily: fonts.body, fontSize: 12.5, color: t.ink2 }}>{`${citationDate(c)} · ${citationPage(c)}`}</Text>
        {!expanded && (
          <Text numberOfLines={2} style={{ fontFamily: fonts.body, fontSize: 13.5, lineHeight: 20, color: t.ink2 }}>
            “{c.quote}”
          </Text>
        )}
      </Pressable>
      {children}
    </View>
  );
}

function CitationChip({ id, onPress }: { id: string; onPress: () => void }) {
  const t = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={"Show evidence " + id}
      onPress={onPress}
      hitSlop={8}
      style={(state) => [
        {
          minHeight: 26,
          minWidth: 32,
          paddingHorizontal: 7,
          borderRadius: 7,
          alignItems: "center" as const,
          justifyContent: "center" as const,
          backgroundColor: (state as { hovered?: boolean }).hovered ? t.brand : t.brandSoft,
        },
        (state as { focused?: boolean }).focused && focusRing(t),
      ]}
    >
      <Text style={{ fontFamily: fonts.mono, fontSize: 12, fontWeight: "700", color: t.brandText }}>{id}</Text>
    </Pressable>
  );
}

function SuggestionRow({ text, busy, onPress }: { text: string; busy: boolean; onPress: () => void }) {
  const t = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={"Ask: " + text}
      disabled={busy}
      onPress={onPress}
      style={(state) => [
        {
          flexDirection: "row" as const,
          alignItems: "center" as const,
          gap: 10,
          minHeight: 48,
          paddingHorizontal: 14,
          borderRadius: radius.md,
          borderWidth: 1,
          borderColor: (state as { hovered?: boolean }).hovered ? t.brand : t.lineStrong,
          backgroundColor: t.surface,
          opacity: busy ? 0.5 : 1,
        },
        (state as { focused?: boolean }).focused && focusRing(t),
      ]}
    >
      <Icon name="ask" size={16} color={t.brandText} />
      <Text style={{ flex: 1, fontFamily: fonts.body, fontSize: 14.5, fontWeight: "600", color: t.ink }}>{text}</Text>
      <Icon name="chevron" size={14} color={t.ink3} />
    </Pressable>
  );
}

export function AskPanelV2({
  api,
  run,
  busy,
  live,
  initialQuestion,
  onOpenRecord,
}: Context & {
  initialQuestion?: string;
  /** Optional: opens the full record screen for a cited document. When missing, only "Check citation" is offered. */
  onOpenRecord?: (documentId: string) => void;
}) {
  const t = useTheme();
  const { width, height } = useWindowDimensions();
  const layout: Layout = width >= 1180 ? "desktop" : width >= 768 ? "tablet" : "phone";
  const data = useWorkspaceData();
  useEffect(() => () => closeCitationPreview(), []);

  // A question typed on Home only fills the box. Nothing is sent until the patient presses Send.
  const [question, setQuestion] = useState(initialQuestion ?? "");
  const [turns, setTurns] = useState<Turn[]>([]);
  // Which answer and source the evidence views are showing.
  const [focus, setFocus] = useState<{ turn: number; cid?: string } | null>(null);
  const [sheet, setSheet] = useState<{ turn: number; cid?: string } | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [listOpen, setListOpen] = useState(layout === "desktop");
  const seq = useRef(0);
  const scroller = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const stick = useRef(false);

  const tooLong = questionBytes(question) > 1000;
  const canSend = !busy && !!question.trim() && !tooLong;
  const docs = data.documents;
  const noRecords = data.documentsReady && docs.length === 0;

  // Availability: counted only from per-record statuses the server actually returned.
  const docById = useMemo(() => new Map(docs.map((d) => [d.id, d])), [docs]);
  const checked = useMemo(() => docs.filter((d) => d.id in data.recordStatus), [docs, data.recordStatus]);
  const count = useMemo(() => {
    const c = { searchable: 0, preparing: 0, failed: 0, unknown: 0 };
    for (const d of checked) {
      const s = data.recordStatus[d.id]?.indexing ?? null;
      if (s === "indexed") c.searchable++;
      else if (s === "failed") c.failed++;
      else if (s === null) c.unknown++;
      else c.preparing++;
    }
    return c;
  }, [checked, data.recordStatus]);
  const unchecked = Math.max(0, docs.length - checked.length);
  const searchableDocs = useMemo(() => checked.filter((d) => data.recordStatus[d.id]?.indexing === "indexed"), [checked, data.recordStatus]);

  // Suggestions come from what is really searchable: its categories and hospitals. Never from a fixed list.
  const suggestions = useMemo(() => {
    const out: string[] = [];
    const cats = new Set(searchableDocs.map((d) => d.category));
    if (cats.has("lab_report")) out.push("What results are reported in my latest lab report?");
    if (cats.has("prescription")) out.push("Which medicines are listed in my prescriptions?");
    if (cats.has("other_medical_document")) out.push(`What do my ${categories.other_medical_document.toLowerCase()} medical documents report?`);
    const hospital = searchableDocs.map((d) => d.hospital_name).find((h) => !!h && h.length <= 40);
    if (hospital) out.push(`What does the report from ${hospital} say?`);
    return out.slice(0, 4);
  }, [searchableDocs]);

  const latestWithEvidence = [...turns].reverse().find((x) => x.result?.citations.length);
  const focusTurn = turns.find((x) => x.id === (focus?.turn ?? latestWithEvidence?.id));
  const focusCitations = focusTurn?.result?.citations ?? [];

  const send = (text: string, retryId?: number) => {
    const trimmed = text.trim();
    if (!trimmed || busy || questionBytes(trimmed) > 1000) return;
    const id = retryId ?? ++seq.current;
    stick.current = true;
    setTurns((prev) =>
      retryId
        ? prev.map((x) => (x.id === id ? { id, question: trimmed, status: "pending" } : x))
        : [...prev, { id, question: trimmed, status: "pending" }],
    );
    void run(async () => {
      try {
        const result = (await api.ask(trimmed)).result;
        if (!live()) return;
        stick.current = true;
        setTurns((prev) => prev.map((x) => (x.id === id ? { id, question: trimmed, status: "done", result } : x)));
        if (result.citations.length) setFocus({ turn: id });
      } catch (e) {
        if (e instanceof ApiError && e.status === 404) throw e;
        if (!live()) return;
        stick.current = true;
        setTurns((prev) => prev.map((x) => (x.id === id ? { id, question: trimmed, status: "error", error: describeError(e) } : x)));
      }
    });
  };
  const submit = () => {
    if (!canSend) return;
    const text = question;
    setQuestion("");
    send(text);
  };

  // Same preview the old screen used: the original file, fetched with the patient's own credentials.
  const check = (c: Citation) =>
    void run(async () => {
      const record = (await api.record(c.document_id)).document;
      if (!live()) return;
      const blob = await api.original(c.document_id);
      if (!live()) return;
      await previewCitationOriginal(blob, record, live, c.page, c.quote);
    });

  const showEvidence = (turn: number, cid: string) => {
    setFocus({ turn, cid });
    if (layout === "phone") setSheet({ turn, cid });
    else if (layout === "tablet") setExpanded(`${turn}:${cid}`);
  };

  // Escape closes the phone sheet in a browser.
  useEffect(() => {
    if (!sheet || Platform.OS !== "web" || typeof document === "undefined") return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSheet(null);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [sheet]);

  const nativePhone = Platform.OS !== "web" && layout === "phone";
  const convHeight = Math.max(
    nativePhone ? 160 : 300,
    Math.min(height - (nativePhone ? 410 : layout === "phone" ? 430 : 380), 780),
  );

  // ---- pieces ----
  const availability = (
    <Surface>
      <Heading icon="search" meta={<StatusChip kind={!data.statusReady ? "waiting" : count.searchable ? "ready" : "unknown"} label={!data.statusReady ? "Checking…" : count.searchable ? "Ready" : "Not ready"} />}>
        Searchable records
      </Heading>
      {!data.documentsReady ? (
        <Muted>Loading your records…</Muted>
      ) : noRecords ? (
        <Muted>You have no records yet. Upload a report first; it becomes searchable after its text is extracted and indexed.</Muted>
      ) : (
        <>
          <View accessible role="group" accessibilityLabel={`${count.searchable} of ${checked.length} checked records are searchable`}>
            <Text style={{ fontFamily: fonts.display, fontSize: 28, fontWeight: "700", color: t.ink, letterSpacing: -0.6 }}>
              {data.statusReady ? count.searchable : "–"}
              <Text style={{ fontSize: 15, fontWeight: "500", color: t.ink2 }}>
                {data.statusReady ? ` of ${checked.length} checked ${checked.length === 1 ? "record is" : "records are"} searchable` : " checking…"}
              </Text>
            </Text>
          </View>
          {data.statusReady && !!checked.length && (
            <Meter
              height={8}
              summary={`${count.searchable} searchable, ${count.preparing} being prepared, ${count.failed} failed, ${count.unknown} status unavailable`}
              segments={[
                { key: "s", label: "Searchable", value: count.searchable, color: t.ok },
                { key: "p", label: "Preparing", value: count.preparing, color: t.high },
                { key: "f", label: "Failed", value: count.failed, color: t.danger },
                { key: "u", label: "Unknown", value: count.unknown, color: t.ink3 },
              ]}
            />
          )}
          {data.statusReady && !checked.length && <Muted>No record has a status yet.</Muted>}
          {data.statusReady && count.searchable === 0 && !!checked.length && (
            <Muted>None of the checked records is searchable yet, so answers will probably say there is not enough evidence.</Muted>
          )}
          {data.statusReady && unchecked > 0 && (
            <Muted>
              {`${unchecked} ${unchecked === 1 ? "record is" : "records are"} not checked here. Only the newest ${STATUS_LIMIT} are checked, and records whose text extraction failed are skipped. Not checked does not mean not searchable.`}
            </Muted>
          )}
          {data.documentsMore && <Muted>You have more records than this screen loads. Counts cover the loaded ones.</Muted>}
          {data.statusReady && !!checked.length && (
            <>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={listOpen ? "Hide record list" : "Show record list"}
                accessibilityState={{ expanded: listOpen }}
                onPress={() => setListOpen((v) => !v)}
                style={(state) => [{ minHeight: 36, justifyContent: "center" as const }, (state as { focused?: boolean }).focused && focusRing(t)]}
              >
                <Text style={{ fontFamily: fonts.body, fontSize: 13.5, fontWeight: "600", color: t.brandText }}>
                  {listOpen ? "Hide record list" : "Show record list"}
                </Text>
              </Pressable>
              {listOpen &&
                checked.map((d) => (
                  <View key={d.id} style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: t.line }}>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text numberOfLines={1} style={{ fontFamily: fonts.body, fontSize: 13.5, fontWeight: "600", color: t.ink }}>
                        {d.category_label}
                        {d.document_date && !d.date_confirmation_required ? ` · ${formatDisplayDate(d.document_date)}` : ""}
                      </Text>
                      <Text numberOfLines={1} style={{ fontFamily: fonts.body, fontSize: 12, color: t.ink2 }}>
                        {d.hospital_name}
                      </Text>
                    </View>
                    <StatusChip {...indexingChip(data.recordStatus[d.id]?.indexing ?? null)} />
                  </View>
                ))}
            </>
          )}
          <Button title="Check again" variant="ghost" icon="refresh" onPress={() => data.refreshStatuses()} />
        </>
      )}
    </Surface>
  );

  const rules: [IconName, string][] = [
    ["lock", "Your records only. Questions are answered from documents in your own account."],
    ["share", "Asking shares nothing. A doctor sees records only when you share them on the Sharing screen."],
    ["file", "Every answer quotes the report line it used. Check it against the original."],
    ["alertCircle", "It does not diagnose, explain what a result means for your health, or recommend treatment. Ask a clinician, and seek urgent care for severe or sudden symptoms."],
    ["clock2", "This conversation is kept only while this screen is open. It is not saved, and a sent question cannot be cancelled."],
  ];
  const boundaries = (
    <Surface tint={t.surface2}>
      <Heading icon="shield">How answers are kept safe</Heading>
      {rules.map(([icon, text]) => (
        <View key={text} style={{ flexDirection: "row", gap: 10, alignItems: "flex-start" }}>
          <View style={{ marginTop: 2 }}>
            <Icon name={icon} size={15} color={t.brandText} />
          </View>
          <View style={{ flex: 1 }}>
            <Muted>{text}</Muted>
          </View>
        </View>
      ))}
    </Surface>
  );

  const evidenceRail = (
    <Surface>
      <Heading icon="file" meta={!!focusCitations.length && <Pill tone="brand">{`${focusCitations.length} ${focusCitations.length === 1 ? "source" : "sources"}`}</Pill>}>
        Evidence
      </Heading>
      {focusTurn && focusCitations.length ? (
        <>
          <Text numberOfLines={2} style={{ fontFamily: fonts.body, fontSize: 13, color: t.ink2 }}>
            For: “{focusTurn.question}”
          </Text>
          {focusCitations.map((c) => (
            <EvidenceDetail key={c.id} c={c} doc={docById.get(c.document_id)} selected={focus?.cid === c.id} busy={busy} onCheck={check} onOpen={onOpenRecord} />
          ))}
        </>
      ) : (
        <Muted>Sources appear here. Each one shows the exact quoted line and a way to open the original report.</Muted>
      )}
    </Surface>
  );

  const answerCard = (turn: Turn) => {
    const r = turn.result!;
    const insufficient = r.status === "insufficient";
    const { body, notice } = splitAnswer(r.answer);
    const lines = body.split("\n").map(parseLine).filter((l) => l.text);
    return (
      <View style={{ flexDirection: "row", gap: 12 }}>
        <View style={{ width: 36, height: 36, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: t.brandSoft }}>
          <Icon name="summaries" size={18} color={t.brandText} />
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 12 }}>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            <Pill tone={insufficient ? "high" : "ok"} icon={insufficient ? "alertCircle" : "checkCircle"}>
              {insufficient ? "INSUFFICIENT EVIDENCE" : "GROUNDED RESPONSE"}
            </Pill>
            <Pill>{"Mode: " + r.mode}</Pill>
          </View>
          <View style={insufficient ? { gap: 8, padding: 14, borderRadius: radius.md, backgroundColor: t.highSoft } : { gap: 8 }}>
            {lines.map((l, i) => (
              <View key={i} style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
                {l.bullet && <Text style={{ color: t.accent, fontSize: 15 }}>•</Text>}
                <Text selectable style={{ flexShrink: 1, fontFamily: fonts.body, fontSize: l.bullet ? 15.5 : 15, lineHeight: 23, color: l.bullet || insufficient ? t.ink : t.ink2, fontWeight: l.bullet ? "500" : "400" }}>
                  {l.text}
                </Text>
                {l.ids.map((id) => (
                  <CitationChip key={id} id={id} onPress={() => showEvidence(turn.id, id)} />
                ))}
              </View>
            ))}
            {insufficient && (
              <>
                <Text style={{ fontFamily: fonts.body, fontSize: 14, lineHeight: 21, color: t.ink2 }}>
                  The records did not support an answer, so none is given.
                </Text>
                <Text style={{ fontFamily: fonts.body, fontSize: 13.5, lineHeight: 20, color: t.ink2 }}>
                  You could name the test, medicine or date, or check in Searchable records that the report you mean is ready.
                </Text>
              </>
            )}
          </View>
          {!!notice && (
            <View style={{ flexDirection: "row", gap: 10, padding: 12, borderRadius: radius.md, backgroundColor: t.dangerSoft, borderWidth: 1, borderColor: t.danger }}>
              <Icon name="alertCircle" size={16} color={t.danger} />
              <Text style={{ flex: 1, fontFamily: fonts.body, fontSize: 13.5, lineHeight: 20, color: t.ink }}>{notice}</Text>
            </View>
          )}
          {!!r.citations.length && (
            <View style={{ gap: 8 }}>
              <Text style={{ fontFamily: fonts.body, fontSize: 11.5, fontWeight: "700", letterSpacing: 0.8, color: t.ink2 }}>
                {`SOURCES (${r.citations.length})`}
              </Text>
              {r.citations.map((c) => {
                const open = layout === "tablet" && expanded === `${turn.id}:${c.id}`;
                return (
                  <SourceCard
                    key={c.id}
                    c={c}
                    active={layout === "desktop" ? focusTurn?.id === turn.id && focus?.cid === c.id : open}
                    expanded={open}
                    onPress={() => (open ? setExpanded(null) : showEvidence(turn.id, c.id))}
                  >
                    {open && (
                      <View style={{ padding: 12, paddingTop: 0 }}>
                        <EvidenceDetail c={c} doc={docById.get(c.document_id)} busy={busy} onCheck={check} onOpen={onOpenRecord} />
                      </View>
                    )}
                  </SourceCard>
                );
              })}
            </View>
          )}
          {!r.citations.length && !insufficient && <Muted>No supporting citations available.</Muted>}
        </View>
      </View>
    );
  };

  const empty = (
    <View style={{ alignItems: "center", justifyContent: "center", gap: 14, paddingVertical: 28, paddingHorizontal: 12 }}>
      <View style={{ width: 56, height: 56, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: t.brandSoft }}>
        <Icon name="sparkles" size={26} color={t.brandText} />
      </View>
      <Text style={{ fontFamily: fonts.display, fontSize: 22, fontWeight: "600", letterSpacing: -0.4, color: t.ink, textAlign: "center" }}>
        Ask what your reports say
      </Text>
      <View style={{ maxWidth: 460 }}>
        <Text style={{ fontFamily: fonts.body, fontSize: 15, lineHeight: 23, color: t.ink2, textAlign: "center" }}>
          {noRecords
            ? "You have no records yet. Upload a report, and once it is searchable you can ask about it here."
            : "Name a test, a medicine, a date or a hospital. Answers quote your own reports and point to where each line came from."}
        </Text>
      </View>
      {!noRecords && !!suggestions.length && (
        <View style={{ width: "100%", maxWidth: 560, gap: 8 }}>
          <Text style={{ fontFamily: fonts.body, fontSize: 11.5, fontWeight: "700", letterSpacing: 0.8, color: t.ink2 }}>
            BASED ON YOUR SEARCHABLE RECORDS
          </Text>
          {suggestions.map((s) => (
            <SuggestionRow key={s} text={s} busy={busy} onPress={() => send(s)} />
          ))}
        </View>
      )}
      {!noRecords && data.documentsReady && data.statusReady && count.searchable === 0 && (
        <Text style={{ fontFamily: fonts.body, fontSize: 13.5, lineHeight: 20, color: t.ink2, textAlign: "center", maxWidth: 460 }}>
          No record is confirmed searchable yet, so no questions are suggested. You can still ask; the answer will say if the evidence is missing.
        </Text>
      )}
      {!noRecords && data.documentsReady && !data.statusReady && (
        <Text style={{ fontFamily: fonts.body, fontSize: 13.5, color: t.ink2, textAlign: "center" }}>Checking which records are searchable…</Text>
      )}
    </View>
  );

  const conversation = (
    <ScrollView
      ref={scroller}
      style={{ height: convHeight }}
      contentContainerStyle={{ gap: 20, padding: layout === "phone" ? 12 : 20, flexGrow: 1 }}
      keyboardShouldPersistTaps="handled"
      onContentSizeChange={() => {
        if (stick.current) {
          stick.current = false;
          scroller.current?.scrollToEnd({ animated: true });
        }
      }}
    >
      {!turns.length && empty}
      <View accessibilityLiveRegion="polite" style={{ gap: 20 }}>
        {turns.map((turn) => (
          <View key={turn.id} style={{ gap: 14 }}>
            <View
              accessible
              role="group"
              accessibilityLabel={"You asked: " + turn.question}
              style={{ alignSelf: "flex-end", maxWidth: "88%", paddingHorizontal: 14, paddingVertical: 10, borderRadius: 18, borderBottomRightRadius: 6, backgroundColor: t.brand }}
            >
              <Text selectable style={{ fontFamily: fonts.body, fontSize: 15, lineHeight: 22, color: t.brandInk }}>
                {turn.question}
              </Text>
            </View>
            {turn.status === "pending" && (
              <View role="group" accessibilityLabel="Searching your records" style={{ flexDirection: "row", gap: 12 }}>
                <View style={{ width: 36, height: 36, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: t.brandSoft }}>
                  <ActivityIndicator color={t.brandText} />
                </View>
                <View style={{ flex: 1, gap: 8 }}>
                  <Text style={{ fontFamily: fonts.body, fontSize: 15, color: t.ink2 }}>Searching your records…</Text>
                  <View aria-hidden style={{ gap: 8 }}>
                    <View style={{ height: 12, borderRadius: 6, backgroundColor: t.surface3 }} />
                    <View style={{ height: 12, width: "70%", borderRadius: 6, backgroundColor: t.surface3 }} />
                  </View>
                </View>
              </View>
            )}
            {turn.status === "done" && turn.result && answerCard(turn)}
            {turn.status === "error" && turn.error && (
              <View accessibilityRole="alert" style={{ gap: 10, padding: 14, borderRadius: radius.md, backgroundColor: t.dangerSoft, borderWidth: 1, borderColor: t.danger }}>
                <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
                  <Icon name="alertCircle" size={18} color={t.danger} />
                  <Text style={{ flex: 1, fontFamily: fonts.body, fontSize: 15, fontWeight: "700", color: t.ink }}>{turn.error.title}</Text>
                </View>
                <Text style={{ fontFamily: fonts.body, fontSize: 14, lineHeight: 21, color: t.ink2 }}>{turn.error.detail}</Text>
                <View style={{ flexDirection: "row" }}>
                  <Button title="Retry question" variant="soft" icon="refresh" disabled={busy} onPress={() => send(turn.question, turn.id)} />
                </View>
              </View>
            )}
          </View>
        ))}
      </View>
    </ScrollView>
  );

  const composer = (
    <View style={{ gap: 8, padding: layout === "phone" ? 12 : 16, borderTopWidth: 1, borderTopColor: t.line, backgroundColor: t.surface }}>
      {!!turns.length && !!suggestions.length && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} keyboardShouldPersistTaps="handled">
          {suggestions.map((s) => (
            <Pressable
              key={s}
              accessibilityRole="button"
              accessibilityLabel={"Ask: " + s}
              disabled={busy}
              onPress={() => send(s)}
              style={(state) => [
                {
                  minHeight: 36,
                  justifyContent: "center" as const,
                  paddingHorizontal: 12,
                  borderRadius: 999,
                  borderWidth: 1,
                  borderColor: (state as { hovered?: boolean }).hovered ? t.brand : t.lineStrong,
                  backgroundColor: t.surface,
                  opacity: busy ? 0.5 : 1,
                },
                (state as { focused?: boolean }).focused && focusRing(t),
              ]}
            >
              <Text style={{ fontFamily: fonts.body, fontSize: 13, fontWeight: "600", color: t.ink2 }}>{s}</Text>
            </Pressable>
          ))}
        </ScrollView>
      )}
      <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 10 }}>
        <View style={{ flex: 1 }}>
          <Field
            label="Question about your records"
            hideLabel
            placeholder="Ask about a test, a date or a medicine"
            value={question}
            onChange={setQuestion}
            multiline
            minHeight={48}
            maxLength={1000}
            error={tooLong ? "Shorten the question: the limit is 1000 bytes." : ""}
            onEnter={submit}
          />
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Ask my records"
          accessibilityState={{ disabled: !canSend }}
          disabled={!canSend}
          onPress={submit}
          style={(state) => [
            {
              width: 48,
              height: 48,
              borderRadius: 14,
              alignItems: "center" as const,
              justifyContent: "center" as const,
              backgroundColor: (state as { hovered?: boolean }).hovered ? t.brandHover : t.brand,
              opacity: canSend ? 1 : 0.45,
            },
            (state as { focused?: boolean }).focused && focusRing(t),
          ]}
        >
          <Icon name="send" size={20} color={t.brandInk} />
        </Pressable>
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", gap: 8 }}>
        <Text style={{ fontFamily: fonts.body, fontSize: 12.5, color: t.ink3 }}>
          {Platform.OS === "web" ? "Enter to send · Shift+Enter for a new line" : "Tap the arrow to send"}
        </Text>
        <Text style={{ fontFamily: fonts.body, fontSize: 12.5, color: tooLong ? t.danger : t.ink3 }}>
          {questionBytes(question)} / 1000 bytes
        </Text>
      </View>
    </View>
  );

  const main = (
    <View style={{ flex: layout === "desktop" ? 1 : undefined, minWidth: 0, width: layout === "desktop" ? undefined : "100%", maxWidth: layout === "desktop" ? 820 : undefined }}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : Platform.OS === "android" ? "height" : undefined}
      >
        <View style={[{ borderRadius: radius.lg, borderWidth: 1, borderColor: t.line, backgroundColor: t.surface, overflow: "hidden" }, shadow(t, "sm")]}>
          <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8, paddingHorizontal: 16, paddingVertical: 10, backgroundColor: t.brandSoft, borderBottomWidth: 1, borderBottomColor: t.line }}>
            <Icon name="lock" size={14} color={t.brandText} />
            <Text style={{ flex: 1, minWidth: 180, fontFamily: fonts.body, fontSize: 12.5, fontWeight: "600", color: t.brandText }}>
              Answers come only from records you uploaded.
            </Text>
            <Text style={{ fontFamily: fonts.body, fontSize: 12, color: t.brandText }}>Session only · not saved</Text>
          </View>
          {conversation}
          {composer}
        </View>
      </KeyboardAvoidingView>
    </View>
  );

  const sheetTurn = sheet ? turns.find((x) => x.id === sheet.turn) : undefined;
  const sheetCitations = [...(sheetTurn?.result?.citations ?? [])].sort((a, b) => Number(b.id === sheet?.cid) - Number(a.id === sheet?.cid));

  return (
    <>
      <PageHeader
        title="Ask your records"
        subtitle="Ask a factual question. Answers come only from documents you have uploaded and show where they came from."
      />
      {layout !== "desktop" && availability}
      <View style={{ flexDirection: layout === "desktop" ? "row" : "column", gap: 16, alignItems: "flex-start" }}>
        {main}
        {layout === "desktop" && (
          <View style={{ width: 380, gap: 16 }}>
            {evidenceRail}
            {availability}
            {boundaries}
          </View>
        )}
      </View>
      {layout !== "desktop" && boundaries}
      <Modal visible={!!sheet} transparent animationType="slide" onRequestClose={() => setSheet(null)}>
        <View style={{ flex: 1, justifyContent: "flex-end", backgroundColor: t.scrim }}>
          <Pressable accessibilityRole="button" accessibilityLabel="Close evidence" onPress={() => setSheet(null)} style={{ flex: 1 }} />
          <View
            accessibilityViewIsModal
            accessibilityLabel="Evidence"
            style={[{ maxHeight: "85%", borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, backgroundColor: t.surface2, padding: 16, gap: 12 }, shadow(t, "lg")]}
          >
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
              <Text accessibilityRole="header" style={{ fontFamily: fonts.display, fontSize: 18, fontWeight: "600", color: t.ink }}>
                Evidence
              </Text>
              <Button title="Close" variant="ghost" onPress={() => setSheet(null)} />
            </View>
            <ScrollView contentContainerStyle={{ gap: 12, paddingBottom: 12 }}>
              {sheetCitations.map((c) => (
                <EvidenceDetail key={c.id} c={c} doc={docById.get(c.document_id)} selected={sheet?.cid === c.id} busy={busy} onCheck={check} onOpen={onOpenRecord} />
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </>
  );
}
