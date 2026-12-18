// The Home overview. Every number and list here is computed from data the backend already returned
// (documents, share grants, per-record status, and values a report printed once a summary exists). Nothing is invented.
// Values are shown exactly as the report printed them; the app never calls a value high, low or normal for the patient.
import { Children, useState, type ReactNode } from "react";
import { Platform, Pressable, Text, TextInput, View, useWindowDimensions } from "react-native";
import { grantState, type Category, type MedicalDocument } from "@health-wallet/api";
import { Icon, type IconName } from "./Icon";
import { BodyText, Button, Card, EmptyState, Pill, Skeleton } from "./ui";
import { categoryLook, formatDateTime, formatDisplayDate, greeting, longDate } from "./format";
import { focusRing, fonts, radius, shadow, touchTarget, typeScale, useTheme } from "./theme";
import { STATUS_LIMIT, useWorkspaceData } from "./WorkspaceData";
import { Meter, StatusChip, extractionChip, indexingChip } from "./design";

type Preset = { category?: Category; search?: string; question?: string };

const shortDate = () => new Date().toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" });

/** A title built only from real metadata. The uploaded file name stays visible as a second line. */
function recordTitle(d: MedicalDocument) {
  const kind = d.category_label || "Record";
  return d.document_date && !d.date_confirmation_required ? `${kind} · ${formatDisplayDate(d.document_date)}` : kind;
}

function CardHead({
  title,
  subtitle,
  link,
  badge,
  icon,
}: {
  title: string;
  subtitle?: string;
  link?: ReactNode;
  badge?: ReactNode;
  icon?: IconName;
}) {
  const t = useTheme();
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "flex-start",
        justifyContent: "space-between",
        gap: 12,
      }}
    >
      <View style={{ flex: 1, gap: 4 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          {!!icon && (
            <View
              style={{
                width: 28,
                height: 28,
                borderRadius: 8,
                backgroundColor: t.brandSoft,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Icon name={icon} size={16} color={t.brandText} />
            </View>
          )}
          <Text
            accessibilityRole="header"
            style={{
              fontFamily: fonts.display,
              fontSize: 18,
              fontWeight: "600",
              color: t.ink,
              letterSpacing: -0.3,
              flexShrink: 1,
            }}
          >
            {title}
          </Text>
          {badge}
        </View>
        {!!subtitle && <BodyText muted>{subtitle}</BodyText>}
      </View>
      {link}
    </View>
  );
}

function LinkButton({
  title,
  onPress,
}: {
  title: string;
  onPress: () => void;
}) {
  const t = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={onPress}
      style={(state) => [
        {
          flexDirection: "row" as const,
          alignItems: "center" as const,
          gap: 4,
          minHeight: touchTarget,
          paddingHorizontal: 10,
          paddingVertical: 8,
          borderRadius: 8,
          backgroundColor: (state as { hovered?: boolean }).hovered ? t.surface2 : "transparent",
        },
        (state as { focused?: boolean }).focused && focusRing(t),
      ]}
    >
      <Text
        style={{
          fontFamily: fonts.body,
          fontSize: 13.5,
          fontWeight: "600",
          color: t.brandText,
        }}
      >
        {title}
      </Text>
      <Icon name="chevron" size={14} color={t.brandText} />
    </Pressable>
  );
}

/** Page-level building block: a metric with a caption. Several sit in one strip, not in separate cards. */
function Metric({ value, caption, detail }: { value: string; caption: string; detail?: string }) {
  const t = useTheme();
  const small = useWindowDimensions().width < 768;
  return (
    <View
      accessible
      role="group"
      accessibilityLabel={`${caption}: ${value}${detail ? ", " + detail : ""}`}
      style={{ flexGrow: 1, flexBasis: 140, minWidth: 0, gap: 1, paddingRight: 12 }}
    >
      <Text aria-hidden style={{ fontFamily: fonts.body, fontSize: 12, fontWeight: "600", color: t.ink2, letterSpacing: 0.3 }}>{caption}</Text>
      <Text aria-hidden numberOfLines={1} style={{ fontFamily: fonts.display, fontSize: small ? 22 : 26, lineHeight: small ? 26 : 30, fontWeight: "700", letterSpacing: -0.6, color: t.ink }}>{value}</Text>
      {!!detail && !small && <Text aria-hidden numberOfLines={1} style={{ fontFamily: fonts.body, fontSize: 12.5, color: t.ink2 }}>{detail}</Text>}
    </View>
  );
}

/** Dashboard. Layout changes with the window width: one column on phones and small tablets, two on laptops, three on large screens. */
export function HomePanel({
  onNavigate,
  onOpenRecord,
}: {
  onNavigate: (tab: string, preset?: Preset) => void;
  /** Opens a record's detail drawer. */
  onOpenRecord: (id: string) => void;
}) {
  const t = useTheme();
  const vw = useWindowDimensions().width;
  const phone = vw < 768;
  const nativePhone = Platform.OS !== "web" && phone;
  const tiny = vw < 360;
  // one: phones and small laptops. two: >=1280. three: >=1800. `pairs` puts small cards side by side on tablets and small laptops.
  const grid: "one" | "two" | "three" = vw >= 1800 ? "three" : vw >= 1280 ? "two" : "one";
  const pairs = vw >= 768 && grid === "one";
  const data = useWorkspaceData();
  const docs = data.documents;
  const ready = data.documentsReady;
  const plus = data.documentsMore ? "+" : "";
  const [question, setQuestion] = useState("");

  const labs = docs.filter((d) => d.category === "lab_report").length;
  const prescriptions = docs.filter((d) => d.category === "prescription").length;
  const activeGrants = data.grants.filter((g) => grantState(g) === "Active");
  const activeShares = activeGrants.length;
  const firstName = data.profile?.full_name.split(/\s+/)[0];
  const newest = [...docs].sort((a, b) => b.uploaded_at.localeCompare(a.uploaded_at));
  const summary = data.summaries[0];
  const dated = [...docs].sort((a, b) => (b.document_date ?? b.uploaded_at).localeCompare(a.document_date ?? a.uploaded_at));
  const failed = docs.filter((d) => d.processing_status === "failed").length;
  const titleOf = (id: string) => {
    const d = docs.find((x) => x.id === id);
    return d ? recordTitle(d) : "Record";
  };

  // Real per-record status for the newest records (see WorkspaceData). No value here is guessed.
  const checked = newest.slice(0, STATUS_LIMIT).filter((d) => data.recordStatus[d.id]);
  const indexedDocs = checked.filter((d) => data.recordStatus[d.id]?.indexing === "indexed");
  const indexedCount = indexedDocs.length;
  const indexingBusy = checked.filter((d) => ["processing", "retry_scheduled"].includes(data.recordStatus[d.id]?.indexing ?? "")).length;
  const indexingUnknown = checked.filter((d) => data.recordStatus[d.id]?.indexing === null).length;
  const indexingProblem = checked.filter((d) => ["failed", "stale"].includes(data.recordStatus[d.id]?.indexing ?? "")).length;
  const indexingWaiting = checked.length - indexedCount - indexingBusy - indexingUnknown - indexingProblem;
  const statusUnavailable = data.statusReady && checked.length > 0 && indexingUnknown === checked.length;

  // One merged, newest-first feed from real timestamps: uploads, summaries opened this session, share events.
  type Activity = { at: string; icon: IconName; title: string; detail: string; tone: "brand" | "ok" | "high" | "danger" };
  const feed: Activity[] = [];
  const now = Date.now();
  // The document list keeps an overall "processing" word after text extraction finishes, so the real extraction state is preferred.
  for (const d of docs) {
    const ex = data.recordStatus[d.id]?.extraction ?? null;
    const state = d.processing_status === "failed" ? "failed" : ex ?? "unknown";
    feed.push({
      at: d.uploaded_at,
      icon: "upload",
      title: recordTitle(d),
      detail: "Uploaded" + (state === "completed" ? " · text extracted" : state === "failed" ? " · processing failed" : state === "unknown" ? "" : " · text extraction in progress"),
      tone: state === "completed" ? "ok" : state === "failed" ? "danger" : "high",
    });
  }
  for (const s of data.summaries) feed.push({ at: s.at, icon: "summaries", title: "History summary", detail: "Opened in this session", tone: "brand" });
  for (const g of data.grants) {
    const kind = g.sharing_method === "qr_code" ? "QR share" : "Link share";
    feed.push({ at: g.created_at, icon: "share", title: kind + " created", detail: "Expires " + formatDisplayDate(g.expires_at), tone: "brand" });
    if (g.revoked_at) feed.push({ at: g.revoked_at, icon: "x", title: kind + " revoked", detail: "Access ended", tone: "danger" });
    else if (Date.parse(g.expires_at) <= now) feed.push({ at: g.expires_at, icon: "clock2", title: kind + " expired", detail: "Access ended", tone: "high" });
  }
  feed.sort((a, b) => b.at.localeCompare(a.at));

  const statusSentence = !ready
    ? "Loading your records…"
    : !docs.length
      ? "Your vault is empty. Upload a report to get started."
      : `${docs.length}${plus} ${docs.length === 1 && !plus ? "record" : "records"} saved privately.`;

  // ---------- A. Header ----------
  const header = (
    <View style={{ flexDirection: "row", alignItems: phone ? "center" : "flex-end", justifyContent: "space-between", gap: 12 }}>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text style={{ fontFamily: fonts.mono, fontSize: 11.5, fontWeight: "600", color: t.ink2, letterSpacing: 0.6, textTransform: "uppercase" }}>{phone ? shortDate() : longDate()}</Text>
        <Text
          accessibilityRole="header"
          style={{
            fontFamily: fonts.display,
            fontSize: phone ? (tiny ? 22 : 24) : typeScale.h1.fontSize,
            lineHeight: phone ? 30 : typeScale.h1.lineHeight,
            fontWeight: "700",
            letterSpacing: typeScale.h1.letterSpacing,
            color: t.ink,
          }}
        >
          {firstName ? `${greeting()}, ${firstName}` : greeting()}
        </Text>
        {!phone && <Text style={{ fontFamily: fonts.body, fontSize: typeScale.body.fontSize, color: t.ink2 }}>{statusSentence}</Text>}
      </View>
      {!phone && (
        <View style={{ flexShrink: 0 }}>
          <Button title="Upload a record" icon="upload" onPress={() => onNavigate("Upload")} />
        </View>
      )}
    </View>
  );

  // ---------- B. Overview strip ----------
  const latest = dated[0];
  const overview = (
    <Card>
      <View style={{ flexDirection: "row", flexWrap: "wrap", rowGap: phone ? 10 : 14, columnGap: 8 }}>
        <Metric
          caption="Records"
          value={ready ? String(docs.length) + plus : "–"}
          detail={ready && docs.length ? `${labs} lab · ${prescriptions} prescription${prescriptions === 1 ? "" : "s"}` : undefined}
        />
        <Metric
          caption="Searchable by AI"
          value={data.statusReady && checked.length && !statusUnavailable ? `${indexedCount} of ${checked.length}` : "–"}
          detail={statusUnavailable ? "Status unavailable" : checked.length ? "newest records" : undefined}
        />
        <Metric caption="Active shares" value={data.grantsReady ? String(activeShares) : "–"} detail={data.grantsReady && !activeShares ? "Nothing shared" : undefined} />
        <Metric
          caption="Latest record"
          value={latest ? formatDisplayDate(latest.document_date ?? latest.uploaded_at) : "–"}
          detail={latest?.hospital_name}
        />
      </View>
      {failed > 0 && (
        <Pill tone="danger" icon="alertCircle">
          {failed} {failed === 1 ? "record needs" : "records need"} attention. Open Records to retry.
        </Pill>
      )}
    </Card>
  );

  // ---------- C. Compact records assistant ----------
  const kindsIndexed = new Set(indexedDocs.map((d) => d.category));
  const suggestions: string[] = [];
  if (kindsIndexed.has("lab_report")) suggestions.push("What values are listed in my latest lab report?");
  if (kindsIndexed.has("prescription")) suggestions.push("Which medicines are listed in my prescriptions?");
  const searchLine = !ready
    ? "Checking your records…"
    : !docs.length
      ? "Upload a record so there is something to search."
      : !data.statusReady
        ? "Checking which records are searchable…"
        : statusUnavailable
          ? "Search status is unavailable right now. Your records are safe."
          : indexedCount === 0
            ? indexingBusy
              ? `${indexingBusy} indexing now. Answers need a searchable record.`
              : "No record is searchable yet, so answers cannot cite one."
            : `${indexedCount} of ${checked.length} newest records searchable${indexingBusy ? ` · ${indexingBusy} indexing` : ""}`;
  const ask = (text: string) => onNavigate("Ask records", text.trim() ? { question: text.trim() } : undefined);
  const assistant = (
    <View
      style={[
        { borderRadius: radius.lg, backgroundColor: t.panelBg, borderWidth: 1, borderColor: t.panelLine, padding: phone ? 14 : 16, gap: phone ? 10 : 12, overflow: "hidden" },
        shadow(t, "sm"),
      ]}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <View style={{ width: 30, height: 30, borderRadius: 10, backgroundColor: t.accent, alignItems: "center", justifyContent: "center" }}>
          <Icon name="sparkles" size={16} color={t.panelBg} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text accessibilityRole="header" style={{ fontFamily: fonts.display, fontSize: 16, fontWeight: "700", color: t.panelInk }}>Records assistant</Text>
          {!phone && <Text style={{ fontFamily: fonts.body, fontSize: 12.5, color: t.panelInk2 }}>Answers that cite your own reports</Text>}
        </View>
      </View>
      {!!docs.length && (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <TextInput
            accessibilityLabel="Ask about your records"
            placeholder="Ask about your records"
            placeholderTextColor={t.panelInk2}
            value={question}
            onChangeText={setQuestion}
            onSubmitEditing={() => ask(question)}
            returnKeyType="go"
            maxLength={400}
            style={{
              flex: 1,
              minWidth: 0,
              minHeight: touchTarget,
              paddingHorizontal: 14,
              borderRadius: radius.md,
              borderWidth: 1,
              borderColor: t.panelLine,
              backgroundColor: "rgba(255,255,255,0.08)",
              color: t.panelInk,
              fontFamily: fonts.body,
              fontSize: 15,
            }}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Ask your records"
            onPress={() => ask(question)}
            style={(state) => [
              { width: touchTarget, height: touchTarget, borderRadius: radius.md, backgroundColor: t.accent, alignItems: "center" as const, justifyContent: "center" as const },
              (state as { focused?: boolean }).focused && focusRing(t),
            ]}
          >
            <Icon name="ask" size={20} color={t.panelBg} />
          </Pressable>
        </View>
      )}
      {!docs.length && ready && (
        <View style={{ alignSelf: "flex-start" }}>
          <Button title="Upload a record" variant="soft" icon="upload" onPress={() => onNavigate("Upload")} />
        </View>
      )}
      <View accessible role="group" accessibilityLabel={"Search status. " + searchLine} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Icon name={indexedCount > 0 ? "checkCircle" : "info"} size={14} color={indexedCount > 0 ? t.accent : t.panelInk2} />
        <Text aria-hidden style={{ flex: 1, fontFamily: fonts.body, fontSize: 12.5, lineHeight: 18, color: t.panelInk2 }}>{searchLine}</Text>
      </View>
      {!!suggestions.length && !phone && (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {suggestions.map((s) => (
            <Pressable
              key={s}
              accessibilityRole="button"
              accessibilityLabel={"Ask: " + s}
              onPress={() => ask(s)}
              style={(state) => [
                { minHeight: 36, justifyContent: "center" as const, paddingHorizontal: 12, borderRadius: 18, borderWidth: 1, borderColor: t.panelLine, backgroundColor: (state as { hovered?: boolean }).hovered ? "rgba(255,255,255,0.14)" : "rgba(255,255,255,0.06)" },
                (state as { focused?: boolean }).focused && focusRing(t),
              ]}
            >
              <Text style={{ fontFamily: fonts.body, fontSize: 12.5, color: t.panelInk }}>{s}</Text>
            </Pressable>
          ))}
        </View>
      )}
      <Text accessibilityHint="Not diagnosis or treatment advice" style={{ fontFamily: fonts.body, fontSize: 12, color: t.panelInk2 }}>
        {phone ? "Not medical advice." : "Not medical advice. Answers can say “not enough evidence”."}
      </Text>
    </View>
  );

  // ---------- D. Recent records ----------
  const recent = (
    <Card flush>
      <View style={{ padding: 16, paddingBottom: 10, gap: 10 }}>
        <CardHead
          title="Recent records"
          icon="records"
          link={<LinkButton title="All records" onPress={() => onNavigate("Records")} />}
        />
        {!phone && ready && checked.length > 0 && !statusUnavailable && (
          <Meter
            summary={`Search readiness: ${indexedCount} searchable, ${indexingBusy} indexing, ${indexingWaiting} not yet, ${indexingProblem} need attention, ${indexingUnknown} unavailable`}
            height={8}
            segments={[
              { key: "ready", label: "Searchable", value: indexedCount, color: t.ok },
              { key: "busy", label: "Indexing", value: indexingBusy, color: t.high },
              { key: "wait", label: "Not yet", value: indexingWaiting, color: t.low },
              { key: "bad", label: "Needs attention", value: indexingProblem, color: t.danger },
            ]}
          />
        )}
      </View>
      {!ready && (
        <View style={{ padding: 16 }}>
          <Skeleton lines={3} />
        </View>
      )}
      {ready && !docs.length && <EmptyState title="No records yet">Upload a report and its progress will appear here.</EmptyState>}
      {newest.slice(0, phone ? 4 : 5).map((d) => {
        const st = data.recordStatus[d.id];
        const ex = extractionChip(st ? st.extraction : null);
        const ix = indexingChip(st ? st.indexing : null);
        const look = categoryLook(t, d.category);
        return (
          <Pressable
            key={d.id}
            accessibilityRole="button"
            accessibilityLabel={"Open " + d.original_filename}
            onPress={() => onOpenRecord(d.id)}
            style={(state) => {
              const h = state as { hovered?: boolean; focused?: boolean };
              return [
                {
                  flexDirection: "row" as const,
                  alignItems: "center" as const,
                  gap: 10,
                  minHeight: 64,
                  paddingVertical: 10,
                  paddingHorizontal: 14,
                  borderTopWidth: 1,
                  borderColor: t.line,
                  backgroundColor: h.hovered ? t.surface2 : "transparent",
                },
                h.focused && focusRing(t, -3),
              ];
            }}
          >
            <View style={{ width: 32, height: 32, borderRadius: 10, backgroundColor: look.box, alignItems: "center", justifyContent: "center" }}>
              <Icon name={look.icon} size={16} color={look.ink} />
            </View>
            <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
              <Text numberOfLines={1} style={{ fontFamily: fonts.body, fontSize: 14.5, fontWeight: "700", color: t.ink }}>{recordTitle(d)}</Text>
              <Text numberOfLines={1} style={{ fontFamily: fonts.body, fontSize: 12.5, color: t.ink2 }}>{d.hospital_name} · {d.original_filename}</Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, paddingTop: 2 }}>
                {d.processing_status === "failed" ? (
                  <StatusChip kind="problem" label="Processing failed" />
                ) : !data.statusReady ? (
                  <StatusChip kind="unknown" label="Checking…" />
                ) : (
                  <>
                    <StatusChip {...ex} />
                    <StatusChip {...ix} />
                  </>
                )}
              </View>
            </View>
            <Icon name="chevron" size={16} color={t.ink3} />
          </Pressable>
        );
      })}
    </Card>
  );

  // ---------- E. Values the reports printed ----------
  const seen = new Set<string>();
  const values = data.reportedValues
    .filter((v) => {
      const key = v.documentId + "|" + v.fact.measurement?.label.text;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, 6);
  const valuesCard = (
    <Card>
      <CardHead
        title="Values in your reports"
        icon="sliders"
        subtitle="Exactly as printed in the report. Not interpreted."
        link={<LinkButton title="Summaries" onPress={() => onNavigate("Summaries")} />}
      />
      {!data.reportedReady && ready && !!docs.length && <Skeleton lines={3} />}
      {data.reportedReady && !values.length && (
        <BodyText muted>
          {docs.length
            ? "None yet. Values appear here after you request a summary of a lab report that prints measurements."
            : "Upload a lab report and request its summary to see its printed values here."}
        </BodyText>
      )}
      {values.map((v, i) => {
        const m = v.fact.measurement!;
        const unit = m.unit?.text ?? "";
        const range = m.reported_range?.text;
        return (
          <Pressable
            key={v.documentId + v.fact.id}
            accessibilityRole="button"
            accessibilityLabel={`${m.label.text}: ${m.operator?.symbol && m.operator.symbol !== "=" ? m.operator.symbol : ""}${m.value?.decimal} ${unit}${range ? ", range printed in report " + range : ", no range printed"}. Open source record.`}
            onPress={() => onOpenRecord(v.documentId)}
            style={(state) => [
              { flexDirection: "row" as const, alignItems: "center" as const, gap: 12, minHeight: 56, paddingTop: i ? 8 : 0, borderTopWidth: i ? 1 : 0, borderColor: t.line },
              (state as { focused?: boolean }).focused && focusRing(t),
            ]}
          >
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text aria-hidden numberOfLines={1} style={{ fontFamily: fonts.body, fontSize: 14.5, fontWeight: "700", color: t.ink }}>{m.label.text}</Text>
              <Text aria-hidden numberOfLines={1} style={{ fontFamily: fonts.body, fontSize: 12.5, color: t.ink2 }}>
                {range ? `Range printed in report: ${range}` : "No range printed in report"}
              </Text>
              <Text aria-hidden numberOfLines={1} style={{ fontFamily: fonts.body, fontSize: 12, color: t.ink2 }}>From {titleOf(v.documentId)}</Text>
            </View>
            <Text aria-hidden style={{ fontFamily: fonts.mono, fontSize: 18, fontWeight: "700", color: t.ink }}>
              {m.operator?.symbol && m.operator.symbol !== "=" ? m.operator.symbol + " " : ""}
              {m.value?.decimal}
              <Text style={{ fontSize: 12.5, fontWeight: "500", color: t.ink2 }}> {unit}</Text>
            </Text>
          </Pressable>
        );
      })}
    </Card>
  );

  // ---------- F. Secure sharing ----------
  const sharing = (
    <Card>
      <CardHead
        title="Secure sharing"
        icon="share"
        subtitle="Doctors see only what you choose, until it expires."
        link={<LinkButton title="Manage" onPress={() => onNavigate("Sharing")} />}
      />
      {!data.grantsReady && <Skeleton lines={2} />}
      {data.grantsReady && !data.grants.length && <BodyText muted>Nothing is shared. No doctor can see any of your records.</BodyText>}
      {data.grantsReady &&
        [...data.grants]
          .sort((a, b) => b.created_at.localeCompare(a.created_at))
          .slice(0, 3)
          .map((g) => {
            const state = grantState(g);
            return (
              <View key={g.id} style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 6, borderTopWidth: 1, borderColor: t.line }}>
                <Icon name={g.sharing_method === "qr_code" ? "qr" : "link"} size={16} color={t.ink2} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text numberOfLines={1} style={{ fontFamily: fonts.body, fontSize: 14, fontWeight: "600", color: t.ink }}>{g.sharing_method === "qr_code" ? "QR share" : "Link share"}</Text>
                  <Text numberOfLines={1} style={{ fontFamily: fonts.body, fontSize: 12.5, color: t.ink2 }}>
                    {state === "Active" ? "Expires " : "Ended "}
                    {formatDisplayDate(g.revoked_at ?? g.expires_at)}
                  </Text>
                </View>
                <Pill tone={state === "Active" ? "ok" : "muted"} icon={state === "Active" ? "checkCircle" : "ban"}>{state}</Pill>
              </View>
            );
          })}
      {data.grantsReady && (
        <View style={{ alignSelf: "flex-start" }}>
          <Button title="Share records" variant="soft" icon="share" onPress={() => onNavigate("Sharing")} />
        </View>
      )}
    </Card>
  );

  // ---------- G. Timeline ----------
  const timeline = (
    <Card>
      <CardHead title="Timeline" icon="timeline" subtitle="Your records in date order." link={<LinkButton title="Open timeline" onPress={() => onNavigate("Timeline")} />} />
      {!ready && <Skeleton lines={3} />}
      {ready && !docs.length && <EmptyState>Dated records will appear here.</EmptyState>}
      <View>
        {dated.slice(0, 4).map((d, i, all) => {
          const look = categoryLook(t, d.category);
          return (
            <Pressable
              key={d.id}
              accessibilityRole="button"
              accessibilityLabel={"Open " + d.original_filename + ", " + formatDisplayDate(d.document_date ?? d.uploaded_at)}
              onPress={() => onOpenRecord(d.id)}
              style={(state) => [{ flexDirection: "row" as const, gap: 14, minHeight: 52 }, (state as { focused?: boolean }).focused && focusRing(t)]}
            >
              <View style={{ alignItems: "center", width: 14 }}>
                <View style={{ width: 12, height: 12, borderRadius: 6, marginTop: 4, backgroundColor: look.ink, borderWidth: 2, borderColor: t.surface }} />
                {i < all.length - 1 && <View style={{ flex: 1, width: 2, backgroundColor: t.line, marginTop: 2 }} />}
              </View>
              <View style={{ flex: 1, minWidth: 0, paddingBottom: 10 }}>
                <Text style={{ fontFamily: fonts.mono, fontSize: 12, fontWeight: "600", color: t.ink2 }}>{formatDisplayDate(d.document_date ?? d.uploaded_at)}</Text>
                <Text numberOfLines={1} style={{ fontFamily: fonts.body, fontSize: 14.5, fontWeight: "700", color: t.ink }}>{d.category_label}</Text>
                <Text numberOfLines={1} style={{ fontFamily: fonts.body, fontSize: 12.5, color: t.ink2 }}>{d.hospital_name}</Text>
              </View>
            </Pressable>
          );
        })}
      </View>
    </Card>
  );

  // ---------- H. History summary ----------
  const historyCard = (
    <Card>
      <CardHead
        title="Latest history summary"
        icon="summaries"
        badge={summary ? <Pill tone="brand">{summary.data.status ?? "ready"}</Pill> : undefined}
      />
      {!summary && (
        <BodyText muted>No summary opened in this session. Request one from Summaries; it is built only from your uploaded reports.</BodyText>
      )}
      {!!summary && !summary.data.entries.length && (
        <BodyText muted>This summary has no completed source sections yet (status: {summary.data.status ?? "unavailable"}).</BodyText>
      )}
      {!!summary &&
        summary.data.entries.slice(0, 2).map((e, i) => (
          <View key={`${e.source_document_id}:${e.date}:${i}`} style={{ gap: 8, padding: 12, borderRadius: radius.md, backgroundColor: t.surface2, borderWidth: 1, borderColor: t.line }}>
            <BodyText>{e.text ?? "Insufficient supported evidence."}</BodyText>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={"Open source record from " + e.date}
              onPress={() => onOpenRecord(e.source_document_id)}
              style={(state) => [
                { alignSelf: "flex-start" as const, flexDirection: "row" as const, alignItems: "center" as const, gap: 6, minHeight: touchTarget, paddingHorizontal: 12, borderRadius: 8, borderWidth: 1, borderColor: t.lineStrong, backgroundColor: t.surface },
                (state as { focused?: boolean }).focused && focusRing(t),
              ]}
            >
              <Icon name="file" size={12} color={t.brandText} />
              <Text style={{ fontFamily: fonts.body, fontSize: 12.5, fontWeight: "600", color: t.ink }}>Source · {formatDisplayDate(e.date)}</Text>
            </Pressable>
          </View>
        ))}
      {!!summary && (
        <BodyText muted>
          Generated {formatDisplayDate(summary.at)}
          {summary.sourceCount ? ` from ${summary.sourceCount} ${summary.sourceCount === 1 ? "record" : "records"}` : ""}. Not a diagnosis.
        </BodyText>
      )}
      <View style={{ alignSelf: "flex-start" }}>
        <Button title="Open full summary" variant="soft" icon="summaries" onPress={() => onNavigate("Summaries")} />
      </View>
    </Card>
  );

  // ---------- I. Activity ----------
  const activity = (
    <Card>
      <CardHead
        title="Access and activity"
        icon="clock"
        badge={activeShares > 0 ? <Pill tone="ok">{activeShares} active share{activeShares === 1 ? "" : "s"}</Pill> : undefined}
        link={<LinkButton title="Sharing" onPress={() => onNavigate("Sharing")} />}
      />
      {!ready && !data.grantsReady && <Skeleton lines={3} />}
      {(ready || data.grantsReady) && !feed.length && <EmptyState>No activity yet.</EmptyState>}
      {feed.slice(0, 5).map((a, i) => {
        const tonePair = a.tone === "ok" ? [t.okSoft, t.ok] : a.tone === "danger" ? [t.dangerSoft, t.danger] : a.tone === "high" ? [t.highSoft, t.high] : [t.brandSoft, t.brandText];
        return (
          <View key={a.at + a.title + i} style={{ flexDirection: "row", gap: 12, paddingTop: i ? 8 : 0, alignItems: "flex-start" }}>
            <View style={{ width: 32, height: 32, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: tonePair[0], flexShrink: 0 }}>
              <Icon name={a.icon} size={16} color={tonePair[1]} />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text numberOfLines={1} style={{ fontFamily: fonts.body, fontSize: 14, fontWeight: "600", color: t.ink }}>{a.title}</Text>
              <Text style={{ fontFamily: fonts.body, fontSize: 12.5, color: t.ink2 }}>{a.detail} · {formatDateTime(a.at)}</Text>
            </View>
          </View>
        );
      })}
    </Card>
  );

  const stack = (...items: ReactNode[]) => <View style={{ gap: 14, minWidth: 0, width: "100%" }}>{Children.toArray(items)}</View>;
  const cols = (items: [ReactNode, number][]) => (
    <View style={{ flexDirection: "row", gap: 16, alignItems: "flex-start" }}>
      {items.map(([node, flex], i) => (
        <View key={i} style={{ flex, minWidth: 0 }}>{node}</View>
      ))}
    </View>
  );
  const pair = (a: ReactNode, b: ReactNode) => (
    <View style={{ flexDirection: pairs ? "row" : "column", gap: 14, alignItems: "flex-start" }}>
      <View style={{ flex: pairs ? 1 : undefined, width: pairs ? undefined : "100%", minWidth: 0 }}>{a}</View>
      <View style={{ flex: pairs ? 1 : undefined, width: pairs ? undefined : "100%", minWidth: 0 }}>{b}</View>
    </View>
  );

  return (
    <>
      {header}
      {overview}
      {grid === "one" && stack(
        nativePhone ? valuesCard : assistant,
        nativePhone ? assistant : recent,
        nativePhone ? recent : valuesCard,
        pair(sharing, timeline),
        pair(historyCard, activity),
      )}
      {grid === "two" && cols([[stack(recent, valuesCard, timeline), 7], [stack(assistant, sharing, historyCard, activity), 5]])}
      {grid === "three" && cols([[stack(recent, valuesCard), 5], [stack(timeline, historyCard, activity), 4], [stack(assistant, sharing), 3.4]])}
    </>
  );
}
