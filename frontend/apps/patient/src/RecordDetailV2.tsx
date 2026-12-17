// Sprint 2: the record detail view. Evidence first: what the file is, its real processing and search status, the original
// document (opened only through the existing authorised download), and the values the report itself printed.
// The app never calls a value high, low or normal, never invents a page number and never shows a storage address.
import { useEffect, useState, type ReactNode } from "react";
import { Alert, Platform, Pressable, Text, View, useWindowDimensions } from "react-native";
import {
  ApiError,
  categories,
  safeMessage,
  type Category,
  type ErasurePolicy,
  type MedicalDocument,
  type Processing,
  type ReportedFact,
  type ReportedQuote,
  type Summary,
} from "@health-wallet/api";
import { presentOriginal, previewCitationOriginal } from "./platform";
import { checkDate } from "./dates";
import { BodyText, Button, Card, Choices, Detail, Field, Notice, SideSheet, Skeleton } from "./ui";
import { Icon, type IconName } from "./Icon";
import { focusRing, fonts, radius, typeScale, useTheme } from "./theme";
import { categoryLook, formatDateTime, formatDisplayDate, formatDocSubtitle } from "./format";
import { StatusChip, extractionChip, indexingChip } from "./design";
import { useWorkspaceData } from "./WorkspaceData";
import type { Context } from "./Workspace";

/** A title built only from real metadata. The uploaded file name always stays visible beside it. */
export function recordTitle(d: MedicalDocument) {
  const kind = d.category_label || "Record";
  return d.document_date && !d.date_confirmation_required ? `${kind} · ${formatDisplayDate(d.document_date)}` : kind;
}

function confirmAction(title: string, message: string, action: () => void) {
  Alert.alert(title, message, [
    { text: "Cancel", style: "cancel" },
    { text: "Confirm", style: "destructive", onPress: action },
  ]);
}

function erasureSentence(erasure?: ErasurePolicy): string {
  return erasure?.scheduled
    ? "Permanent erasure of your data is scheduled " +
        (erasure.grace_days === 0 ? "to start right away" : "after " + erasure.grace_days + " days") +
        ". A legal hold can pause it, and erased data is not removed from backups. This is an owner-decided demo policy and has not had legal or privacy approval."
    : "Permanent erasure is not switched on yet. The rules for how long data is kept are still waiting for a legal decision.";
}

type Note = { kind: "none" | "unavailable" | "error"; message: string };
/** Maps an API error to a calm, honest state. 404 means "not generated yet"; 503 means the service is off here. */
function classify(e: unknown): Note {
  if (e instanceof ApiError && e.status === 404)
    return { kind: "none", message: "No summary exists for this record yet. Request one below. It is not created automatically." };
  if (e instanceof ApiError && e.status === 503)
    return {
      kind: "unavailable",
      message:
        "Summaries are unavailable for this record right now. Nothing was generated, so no values are shown. This is not retried automatically.",
    };
  return { kind: "error", message: safeMessage(e) };
}
/** For job calls a 404 is a real error, not "no summary yet". */
const classifyJob = (e: unknown): Note => {
  const n = classify(e);
  return n.kind === "none" ? { kind: "error", message: safeMessage(e) } : n;
};

const quoteText = (q?: ReportedQuote | null) => (q ? (q.decimal ?? q.text ?? "") : "");

function Block({ title, icon, children }: { title: string; icon: IconName; children: ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ gap: 12, padding: 16, borderRadius: radius.lg, borderWidth: 1, borderColor: t.line, backgroundColor: t.surface }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <View style={{ width: 28, height: 28, borderRadius: 8, backgroundColor: t.brandSoft, alignItems: "center", justifyContent: "center" }}>
          <Icon name={icon} size={15} color={t.brandText} />
        </View>
        <Text accessibilityRole="header" style={{ flex: 1, fontFamily: fonts.display, fontSize: 16, fontWeight: "700", color: t.ink, letterSpacing: -0.2 }}>
          {title}
        </Text>
      </View>
      {children}
    </View>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap", minHeight: 28 }}>
      <Text style={{ fontFamily: fonts.body, fontSize: 13.5, color: t.ink2 }}>{label}</Text>
      {children}
    </View>
  );
}

function Disclosure({ label, open, onToggle }: { label: string; open: boolean; onToggle: () => void }) {
  const t = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={(open ? "Collapse " : "Expand ") + label}
      accessibilityState={{ expanded: open }}
      onPress={onToggle}
      style={(state) => [
        {
          flexDirection: "row" as const,
          alignItems: "center" as const,
          justifyContent: "space-between" as const,
          minHeight: 48,
          paddingVertical: 10,
          paddingHorizontal: 4,
          borderTopWidth: 1,
          borderColor: t.line,
          backgroundColor: (state as { hovered?: boolean }).hovered ? t.surface2 : "transparent",
        },
        (state as { focused?: boolean }).focused && focusRing(t, -2),
      ]}
    >
      <Text style={{ fontFamily: fonts.body, fontSize: 14.5, fontWeight: "700", color: t.ink }}>{label}</Text>
      <View aria-hidden pointerEvents="none" style={{ transform: [{ rotate: open ? "90deg" : "0deg" }] }}>
        <Icon name="chevron" size={18} color={t.ink2} />
      </View>
    </Pressable>
  );
}

/** One thing the report printed, exactly as written, with the quotation it came from. */
function ReportedFactCard({ fact, onShowSource }: { fact: ReportedFact; onShowSource: (quote: string) => void }) {
  const t = useTheme();
  const m = fact.measurement;
  const label = m ? quoteText(m.label) : "";
  const value = m ? quoteText(m.value) : "";
  const unit = m ? quoteText(m.unit) : "";
  const range = m ? quoteText(m.reported_range) : "";
  const op = m?.operator?.symbol ?? "";
  const kindLabel =
    fact.kind === "measurement"
      ? "Measurement"
      : fact.kind === "reported_diagnosis"
        ? "Diagnosis as written in the report"
        : "Finding as written in the report";
  const spoken =
    fact.kind === "measurement"
      ? `${label || "Measurement"}: ${op}${value}${unit ? " " + unit : ""}${range ? ", range printed in report " + range : ""}. Source ${fact.id}.`
      : `${kindLabel}: ${fact.evidence.quote}. Source ${fact.id}.`;
  const ev = m?.value?.evidence ?? m?.label?.evidence;
  return (
    <View style={{ gap: 4, padding: 14, borderRadius: radius.md, borderWidth: 1, borderColor: t.line, backgroundColor: t.surface2 }}>
      <View accessible accessibilityLabel={spoken} style={{ gap: 8 }}>
        <View aria-hidden style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
          <Text style={{ fontFamily: fonts.body, fontSize: 11, fontWeight: "700", letterSpacing: 0.5, color: t.ink3, textTransform: "uppercase" }}>
            {kindLabel}
          </Text>
          {fact.certainty === "ambiguous" && <StatusChip kind="waiting" label="Wording unclear" />}
          {!!fact.conflict_group && <StatusChip kind="waiting" label="Printed more than once differently" />}
        </View>
        {fact.kind === "measurement" ? (
          <View aria-hidden style={{ gap: 4 }}>
            {!!label && <Text style={{ fontFamily: fonts.body, fontSize: 14, fontWeight: "600", color: t.ink }}>{label}</Text>}
            <Text style={{ fontFamily: fonts.display, fontSize: 24, lineHeight: 28, fontWeight: "700", letterSpacing: -0.4, color: t.ink }}>
              {op}
              {value || "—"}
              {!!unit && <Text style={{ fontSize: 14, fontWeight: "600", color: t.ink2 }}> {unit}</Text>}
            </Text>
            <Text style={{ fontFamily: fonts.body, fontSize: 13, color: t.ink2 }}>
              {range ? `Reference range printed in the report: ${range}` : "No reference range was printed next to this value."}
            </Text>
          </View>
        ) : null}
        <View aria-hidden style={{ borderLeftWidth: 3, borderColor: t.accent, paddingLeft: 10, paddingVertical: 2 }}>
          <Text selectable style={{ fontFamily: fonts.mono, fontSize: 12.5, lineHeight: 18, color: t.ink }}>
            “{fact.evidence.quote}”
          </Text>
        </View>
        <Text aria-hidden style={{ fontFamily: fonts.mono, fontSize: 11.5, color: t.ink3 }}>
          Source {fact.id}
          {ev ? ` · extracted text bytes ${ev.start_byte}–${ev.end_byte}` : ""}
        </Text>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Show source document for ${fact.id}`}
        onPress={() => onShowSource(fact.evidence.quote)}
        style={(state) => [
          {
            alignSelf: "flex-start" as const,
            flexDirection: "row" as const,
            alignItems: "center" as const,
            gap: 6,
            minHeight: 44,
            paddingHorizontal: 10,
            borderRadius: 8,
            backgroundColor: (state as { hovered?: boolean }).hovered ? t.surface3 : "transparent",
          },
          (state as { focused?: boolean }).focused && focusRing(t),
        ]}
      >
        <Icon name="file" size={14} color={t.brandText} />
        <Text style={{ fontFamily: fonts.body, fontSize: 13, fontWeight: "600", color: t.brandText }}>Show source document</Text>
      </Pressable>
    </View>
  );
}

/** The individual summary: the narrative first (informational), then every quoted fact. */
function IndividualSummary({ summary, onShowSource }: { summary: Summary; onShowSource: (quote: string) => void }) {
  const t = useTheme();
  const facts = summary.reported_information ?? [];
  const measurements = facts.filter((f) => f.kind === "measurement");
  const statements = facts.filter((f) => f.kind !== "measurement");
  return (
    <View style={{ gap: 14 }}>
      <View style={{ gap: 8, padding: 14, borderRadius: radius.md, backgroundColor: t.surface2, borderWidth: 1, borderColor: t.line }}>
        <Text style={{ fontFamily: fonts.body, fontSize: 11, fontWeight: "700", letterSpacing: 0.6, color: t.ink3, textTransform: "uppercase" }}>
          Informational · {summary.mode}
        </Text>
        <BodyText>{summary.text || "Insufficient supported evidence."}</BodyText>
        <BodyText muted>
          Generated {formatDateTime(summary.generated_at) || summary.generated_at} · {summary.provider ?? "Provider unspecified"} ·{" "}
          {summary.model ?? "Model unspecified"}
        </BodyText>
        {summary.limitations.map((l) => (
          <BodyText key={l} muted>
            {l}
          </BodyText>
        ))}
      </View>
      {facts.length > 0 ? (
        <View style={{ gap: 10 }}>
          <Text accessibilityRole="header" style={{ fontFamily: fonts.display, fontSize: 15, fontWeight: "700", color: t.ink }}>
            What the report printed
          </Text>
          <BodyText muted>
            Shown exactly as written in the report, with the quotation it came from. This app does not interpret values.
          </BodyText>
          {[...measurements, ...statements].map((f) => (
            <ReportedFactCard key={f.id} fact={f} onShowSource={onShowSource} />
          ))}
        </View>
      ) : (
        <BodyText muted>No quoted values were returned with this summary.</BodyText>
      )}
    </View>
  );
}

export function RecordDetailV2({
  api,
  run,
  busy,
  live,
  document: initial,
  onRemoved,
  onChanged,
}: {
  document: MedicalDocument;
  onRemoved: () => void;
  /** Called with the fresh record after its details were saved, so a list can update. Optional. */
  onChanged?: (d: MedicalDocument) => void;
} & Context) {
  const t = useTheme();
  const data = useWorkspaceData();
  const phone = useWindowDimensions().width < 480;
  const [d, setD] = useState(initial);
  const [processing, setProcessing] = useState<Processing>();
  const [processingLoaded, setProcessingLoaded] = useState(false);
  const [indexing, setIndexing] = useState<string | null>(null);
  const [indexingLoaded, setIndexingLoaded] = useState(false);
  const [summary, setSummary] = useState<Summary>();
  const [summaryNote, setSummaryNote] = useState<Note>();
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [job, setJob] = useState<{ id: string; status: string }>();
  const [hospital, setHospital] = useState(initial.hospital_name);
  const [date, setDate] = useState(initial.document_date ?? "");
  const [dateError, setDateError] = useState("");
  const [category, setCategory] = useState<Category>(initial.category);
  const [removed, setRemoved] = useState(false);
  const [erasure, setErasure] = useState<ErasurePolicy>();
  const [editOpen, setEditOpen] = useState(false);
  const [technicalOpen, setTechnicalOpen] = useState(false);
  const [ragIndexResult, setRagIndexResult] = useState<{ indexed_chunks: number; embedding_model: string; mode: string }>();
  // Two independent server-owned states: aggregate document status and extraction-job status.
  const [documentStatus, setDocumentStatus] = useState(initial.processing_status);
  useEffect(() => {
    setDocumentStatus(initial.processing_status);
  }, [initial.processing_status]);

  const loadIndexing = async () => {
    let state: string | null = null;
    try {
      state = (await api.indexingStatus(d.id))?.indexing?.state ?? null;
    } catch {
      state = null;
    }
    if (live()) {
      setIndexing(state);
      setIndexingLoaded(true);
    }
  };
  const syncExtractionStatus = async (explicitRefresh = false) => {
    const next = (await api.processing(d.id)).processing;
    if (!live()) return;
    setProcessing(next);
    setProcessingLoaded(true);
    if (explicitRefresh) {
      const fresh = (await api.record(d.id)).document;
      if (!live()) return;
      setDocumentStatus(fresh.processing_status);
      data.refreshDocuments();
      await loadIndexing();
    }
  };
  useEffect(() => {
    void run(() => syncExtractionStatus(false));
    void loadIndexing();
  }, []);

  if (removed)
    return (
      <Card>
        <BodyText>
          Record access removed.{" "}
          {erasure?.scheduled ? erasureSentence(erasure) : "Retention policy remains pending; original erasure is not claimed."}
        </BodyText>
      </Card>
    );

  const look = categoryLook(t, d.category);
  const docStatus = documentStatus;
  const extraction =
    docStatus === "failed" && !processing
      ? { kind: "problem" as const, label: "Processing failed" }
      : processingLoaded
        ? extractionChip(processing?.status ?? null)
        : { kind: "unknown" as const, label: "Checking…" };
  const indexChip = indexingLoaded ? indexingChip(indexing) : { kind: "unknown" as const, label: "Checking…" };
  const dateText = d.document_date
    ? formatDisplayDate(d.document_date) + (d.date_confirmation_required ? " (suggested, not confirmed)" : "")
    : "Not provided";
  const openNote = "You may view or export this file using the device share sheet. Exported copies remain outside app control.";

  const showSource = (quote: string) =>
    confirmAction("Open original?", openNote, () =>
      void run(async () => {
        const blob = await api.original(d.id);
        if (!live()) return;
        // The viewer shows the quotation and says plainly when no page is known. No page number is ever guessed.
        if (Platform.OS === "web") await previewCitationOriginal(blob, d, live, null, quote);
        else await presentOriginal(blob, d, live);
      }),
    );

  const loadSummary = () => {
    setSummary(undefined);
    setSummaryNote(undefined);
    setSummaryLoading(true);
    void run(async () => {
      try {
        const r = await api.summary(d.id);
        if (live()) setSummary(r.summary);
      } catch (e) {
        if (live()) setSummaryNote(classify(e));
      } finally {
        if (live()) setSummaryLoading(false);
      }
    });
  };
  const requestSummary = () =>
    void run(async () => {
      try {
        const r = await api.requestSummary(d.id);
        if (live()) {
          setJob(r.job);
          setSummaryNote(undefined);
        }
      } catch (e) {
        if (live()) setSummaryNote(classifyJob(e));
      }
    });

  return (
    <View style={{ gap: 16 }}>
      {/* Identity */}
      <View style={{ flexDirection: "row", gap: 14, alignItems: "flex-start" }}>
        <View style={{ width: 52, height: 52, borderRadius: 16, backgroundColor: look.box, alignItems: "center", justifyContent: "center" }}>
          <Icon name={look.icon} size={26} color={look.ink} />
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
          <Text
            accessibilityRole="header"
            style={{ fontFamily: fonts.display, fontSize: typeScale.h2.fontSize, lineHeight: typeScale.h2.lineHeight, fontWeight: "700", letterSpacing: typeScale.h2.letterSpacing, color: t.ink }}
          >
            {recordTitle(d)}
          </Text>
          <Text selectable style={{ fontFamily: fonts.mono, fontSize: 12.5, color: t.ink2, ...(Platform.OS === "web" ? ({ overflowWrap: "anywhere" } as object) : {}) }}>
            {d.original_filename}
          </Text>
          <Text style={{ fontFamily: fonts.body, fontSize: 13.5, color: t.ink2 }}>
            {[d.category_label, d.hospital_name].filter(Boolean).join(" · ")}
          </Text>
        </View>
      </View>

      <Block title="Original document" icon="file">
        <View style={{ minWidth: 0 }}>
          <Text numberOfLines={1} style={{ fontFamily: fonts.body, fontSize: 14, fontWeight: "600", color: t.ink }}>
            {d.original_filename}
          </Text>
          <Text style={{ fontFamily: fonts.body, fontSize: 12.5, color: t.ink2 }}>{formatDocSubtitle(d.content_type, d.size_bytes)}</Text>
        </View>
        <BodyText muted>
          Opening or saving a copy happens outside this app's control. The file is fetched with your sign-in; no storage link is shown.
        </BodyText>
        <View style={{ flexDirection: "row" }}>
          <Button
            title="View / download original"
            icon="download"
            disabled={busy}
            onPress={() =>
              confirmAction("Open original?", openNote, () =>
                void run(async () => {
                  const blob = await api.original(d.id);
                  if (live()) await presentOriginal(blob, d, live);
                }),
              )
            }
          />
        </View>
      </Block>

      <Block title="Processing and search" icon="clock">
        <Row label="Document">
          <Text style={{ fontFamily: fonts.body, fontSize: 13.5, fontWeight: "600", color: t.ink }}>Document: {docStatus}</Text>
        </Row>
        <Row label="Text extraction">
          <StatusChip {...extraction} />
        </Row>
        <Row label="AI search">
          <StatusChip {...indexChip} />
        </Row>
        <BodyText>
          Text extraction: {processing?.status ?? "Not loaded"}
          {processing?.failure_code ? ` · ${processing.failure_code.replaceAll("_", " ")}` : ""}
        </BodyText>
        <BodyText muted>
          Extraction finishing does not mean the whole document, AI search or a summary is ready. Each step is separate.
        </BodyText>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
          <Button title="Refresh processing status" icon="refresh" secondary disabled={busy} onPress={() => void run(() => syncExtractionStatus(true))} />
          {processing?.retry_allowed && (
            <Button
              title="Retry extraction"
              disabled={busy}
              onPress={() =>
                void run(async () => {
                  await api.retry(d.id);
                  await syncExtractionStatus(true);
                }, "Retry accepted by backend.")
              }
            />
          )}
          <Button
            title="Prepare for AI Search"
            secondary
            disabled={busy || processing?.status !== "completed"}
            onPress={() =>
              void run(async () => {
                setRagIndexResult(undefined);
                const response = await api.indexForRag(d.id);
                if (live()) {
                  setRagIndexResult(response.result);
                  await loadIndexing();
                }
              }, "Document prepared for AI search.")
            }
          />
        </View>
        {!processing?.retry_allowed && processingLoaded && (
          <BodyText muted>Retry is not currently approved or available for this source.</BodyText>
        )}
        {ragIndexResult && (
          <View style={{ gap: 4 }}>
            <BodyText>AI search indexing completed: {ragIndexResult.indexed_chunks} chunks.</BodyText>
            <BodyText muted>Embedding model: {ragIndexResult.embedding_model}</BodyText>
            <BodyText muted>Mode: {ragIndexResult.mode}</BodyText>
          </View>
        )}
      </Block>

      <Block title="Report summary" icon="summaries">
        <BodyText muted>
          Informational only. It is not diagnosis or treatment advice. Talk to a clinician about your results.
        </BodyText>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
          <Button title="Load report summary" secondary disabled={busy} onPress={loadSummary} />
          <Button title="Request report summary" secondary disabled={busy} onPress={requestSummary} />
        </View>
        {summaryLoading && <Skeleton lines={3} />}
        {!!summaryNote && (
          <View
            accessibilityLiveRegion="polite"
            style={{
              flexDirection: "row",
              gap: 10,
              alignItems: "flex-start",
              padding: 12,
              borderRadius: radius.md,
              backgroundColor: summaryNote.kind === "error" ? t.dangerSoft : t.surface2,
            }}
          >
            <Icon name={summaryNote.kind === "error" ? "alertCircle" : "info"} size={18} color={summaryNote.kind === "error" ? t.danger : t.ink2} />
            <View style={{ flex: 1 }}>
              <BodyText>{summaryNote.message}</BodyText>
            </View>
          </View>
        )}
        {job && (
          <View style={{ gap: 10 }}>
            <BodyText>Summary job: {job.status}</BodyText>
            {job.status === "completed" && (
              <BodyText muted>The summary job finished. Choose Load report summary to read it.</BodyText>
            )}
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
              <Button
                title="Refresh summary job"
                secondary
                disabled={busy}
                onPress={() =>
                  void run(async () => {
                    try {
                      setJob((await api.summaryJob(job.id)).job);
                    } catch (e) {
                      if (live()) setSummaryNote(classifyJob(e));
                    }
                  })
                }
              />
              {job.status === "failed" && (
                <Button
                  title="Retry summary job"
                  secondary
                  disabled={busy}
                  onPress={() =>
                    void run(async () => {
                      try {
                        await api.retrySummary(job.id);
                        setJob((await api.summaryJob(job.id)).job);
                      } catch (e) {
                        if (live()) setSummaryNote(classifyJob(e));
                      }
                    })
                  }
                />
              )}
            </View>
          </View>
        )}
        {summary && <IndividualSummary summary={summary} onShowSource={showSource} />}
      </Block>

      <Block title="Details" icon="info">
        <Detail label="File name" value={d.original_filename} />
        <Detail label="Category" value={d.category_label} />
        <Detail label="Hospital or lab" value={d.hospital_name} />
        <Detail label="Document date" value={dateText} />
        <Detail label="Uploaded" value={formatDateTime(d.uploaded_at) || d.uploaded_at} />
        <Disclosure label="Technical file information" open={technicalOpen} onToggle={() => setTechnicalOpen((o) => !o)} />
        {technicalOpen && (
          <View style={{ gap: 12 }}>
            <Detail label="File type" value={d.content_type} />
            <Detail label="Size" value={d.size_bytes + " bytes"} />
            <Detail label="SHA-256" value={d.sha256} mono />
          </View>
        )}
      </Block>

      <View>
        <Disclosure label="Edit details" open={editOpen} onToggle={() => setEditOpen((o) => !o)} />
        {editOpen && (
          <View style={{ gap: 12, paddingTop: 8 }}>
            {!!d.date_confirmation_required && (
              <BodyText muted>
                The date on this record is a suggestion that has not been confirmed. Check it against the original before saving.
              </BodyText>
            )}
            <Choices label="Document category" value={category} values={categories} onChange={(v) => setCategory(v as Category)} />
            <Field label="Hospital name" value={hospital} onChange={setHospital} />
            <Field
              label="Document date (e.g. 2026-11-09 or 9/11/2026, optional)"
              value={date}
              onChange={(v) => {
                setDate(v);
                setDateError("");
              }}
              error={dateError}
            />
            <View style={{ flexDirection: "row" }}>
              <Button
                title="Save document metadata"
                secondary
                disabled={busy}
                onPress={() => {
                  const checked = checkDate(date, "document");
                  setDateError(checked.error);
                  if (checked.error) return;
                  void run(async () => {
                    await api.metadata(d.id, { category, hospital_name: hospital, document_date: checked.value || null });
                    setSummary(undefined);
                    setSummaryNote(undefined);
                    const fresh = (await api.record(d.id))?.document;
                    if (fresh && live()) {
                      setD(fresh);
                      onChanged?.(fresh);
                    }
                    data.refreshDocuments();
                  }, "Metadata updated.");
                }}
              />
            </View>
          </View>
        )}
      </View>

      <View style={{ borderTopWidth: 1, borderColor: t.line, paddingTop: 16, gap: 10 }}>
        <BodyText muted>Removing access restricts the record. It does not confirm that the original file is erased.</BodyText>
        <View style={{ flexDirection: phone ? "column" : "row" }}>
          <Button
            title="Delete record access"
            variant="dangerGhost"
            icon="trash"
            disabled={busy}
            onPress={() =>
              confirmAction(
                "Remove this record?",
                "Access will be restricted and current sharing may be revoked. This does not confirm original-file erasure.",
                () =>
                  void run(async () => {
                    const removedResult = await api.remove(d.id);
                    setSummary(undefined);
                    setErasure(removedResult?.erasure);
                    setRemoved(true);
                    onRemoved();
                  }, "Document access removed. Retention policy pending."),
              )
            }
          />
        </View>
      </View>
    </View>
  );
}

/** The record drawer, used by Records (and, once wired, Home and Timeline). */
export function RecordSheetV2({
  context,
  document: d,
  onClose,
  onRemoved,
  onChanged,
}: {
  context: Context;
  document: MedicalDocument;
  onClose: () => void;
  onRemoved?: () => void;
  onChanged?: (d: MedicalDocument) => void;
}) {
  const data = useWorkspaceData();
  return (
    <SideSheet visible title={recordTitle(d)} onClose={onClose}>
      {/* The page behind the drawer is covered, so results and errors are repeated here. */}
      <Notice message={context.message ?? ""} busy={context.busy} />
      <RecordDetailV2
        key={d.id}
        {...context}
        document={d}
        onChanged={onChanged}
        onRemoved={() => {
          onRemoved?.();
          data.refresh();
          onClose();
        }}
      />
    </SideSheet>
  );
}
