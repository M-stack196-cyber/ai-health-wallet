// The Home overview. Every number and list here is computed from data the backend already returned
// (documents, share grants, and any history summary opened in this session). Nothing is invented:
// the backend returns no structured lab values, so there are no lab-value or trend widgets, only honest summaries of what exists.
import type { ReactNode } from "react";
import { Pressable, Text, View, useWindowDimensions } from "react-native";
import {
  grantState,
  type Category,
  type MedicalDocument,
} from "@health-wallet/api";
import { Icon, type IconName } from "./Icon";
import {
  BodyText,
  Button,
  Card,
  EmptyState,
  Pill,
  Skeleton,
} from "./ui";
import { medicalNotice } from "@health-wallet/api";
import {
  categoryLook,
  formatDateTime,
  formatDisplayDate,
  greeting,
  longDate,
} from "./format";
import { focusRing, fonts, radius, shadow, typeScale, useTheme } from "./theme";
import { STATUS_LIMIT, useWorkspaceData } from "./WorkspaceData";
import { Fact, Meter, StatusChip, extractionChip, indexingChip } from "./design";

type Preset = { category?: Category; search?: string };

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
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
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
          minHeight: 44,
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

/** Rich Stat/Metric Card component for clinical KPI metrics. Preserves exact accessibility labels for tests. */
export function HomePanel({
  onNavigate,
  onOpenRecord,
}: {
  onNavigate: (tab: string, preset?: Preset) => void;
  /** Opens a record's detail drawer. */
  onOpenRecord: (id: string) => void;
}) {
  const t = useTheme();
  const viewportWidth = useWindowDimensions().width;
  const wide = viewportWidth >= 1180;
  const mid = viewportWidth >= 760;
  const compactPhone = viewportWidth < 360;
  const data = useWorkspaceData();
  const docs = data.documents;
  const ready = data.documentsReady;
  const plus = data.documentsMore ? "+" : "";
  const count = (n: number) => (ready ? String(n) + plus : "–");
  const labs = docs.filter((d) => d.category === "lab_report").length;
  const prescriptions = docs.filter((d) => d.category === "prescription").length;
  const others = docs.length - labs - prescriptions;
  const hospitals = new Set(docs.map((d) => d.hospital_name)).size;
  const activeGrants = data.grants.filter((g) => grantState(g) === "Active");
  const activeShares = activeGrants.length;
  const firstName = data.profile?.full_name.split(/\s+/)[0];
  const newest = [...docs].sort((a, b) => b.uploaded_at.localeCompare(a.uploaded_at));
  const summary = data.summaries[0];
  const dated = [...docs].sort((a, b) =>
    (b.document_date ?? b.uploaded_at).localeCompare(a.document_date ?? a.uploaded_at),
  );
  const failed = docs.filter((d) => d.processing_status === "failed").length;

  // Real per-record status for the newest records (see WorkspaceData). No value here is guessed.
  const checked = newest.slice(0, STATUS_LIMIT).filter((d) => data.recordStatus[d.id]);
  const indexedCount = checked.filter((d) => data.recordStatus[d.id]?.indexing === "indexed").length;
  const indexingBusy = checked.filter((d) =>
    ["processing", "retry_scheduled"].includes(data.recordStatus[d.id]?.indexing ?? ""),
  ).length;
  const indexingUnknown = checked.filter((d) => data.recordStatus[d.id]?.indexing === null).length;
  const indexingProblem = checked.filter((d) =>
    ["failed", "stale"].includes(data.recordStatus[d.id]?.indexing ?? ""),
  ).length;
  const indexingWaiting = checked.length - indexedCount - indexingBusy - indexingUnknown - indexingProblem;

  // One merged, newest-first feed from real timestamps: uploads, summaries opened this session, share events.
  type Activity = { at: string; icon: IconName; title: string; detail: string; tone: "brand" | "ok" | "high" | "danger" };
  const feed: Activity[] = [];
  const now = Date.now();
  for (const d of docs)
    feed.push({
      at: d.uploaded_at,
      icon: "upload",
      title: d.original_filename,
      detail: "Uploaded · Document " + d.processing_status,
      tone: d.processing_status === "completed" ? "ok" : d.processing_status === "failed" ? "danger" : "high",
    });
  for (const s of data.summaries)
    feed.push({ at: s.at, icon: "summaries", title: "History summary", detail: "Opened in this session", tone: "brand" });
  for (const g of data.grants) {
    const kind = g.sharing_method === "qr_code" ? "QR share" : "Link share";
    feed.push({ at: g.created_at, icon: "share", title: kind + " created", detail: "Expires " + formatDisplayDate(g.expires_at), tone: "brand" });
    if (g.revoked_at)
      feed.push({ at: g.revoked_at, icon: "x", title: kind + " revoked", detail: "Access ended", tone: "danger" });
    else if (Date.parse(g.expires_at) <= now)
      feed.push({ at: g.expires_at, icon: "clock2", title: kind + " expired", detail: "Access ended", tone: "high" });
  }
  feed.sort((a, b) => b.at.localeCompare(a.at));

  const columns = (left: ReactNode, right: ReactNode, leftFlex = 7, rightFlex = 5) => (
    <View style={{ flexDirection: wide ? "row" : "column", gap: 16, alignItems: "stretch" }}>
      <View style={{ flex: wide ? leftFlex : undefined, width: wide ? undefined : "100%", minWidth: 0 }}>{left}</View>
      <View style={{ flex: wide ? rightFlex : undefined, width: wide ? undefined : "100%", minWidth: 0 }}>{right}</View>
    </View>
  );

  const statusSentence = !ready
    ? "Loading your records…"
    : !docs.length
      ? "Your vault is empty. Upload a report to get started."
      : [
          `${docs.length}${plus} ${docs.length === 1 && !plus ? "record" : "records"} saved privately`,
          data.statusReady && checked.length
            ? `${indexedCount} of ${checked.length} newest searchable by AI`
            : "",
          data.grantsReady ? `${activeShares} active ${activeShares === 1 ? "share" : "shares"}` : "",
        ]
          .filter(Boolean)
          .join(" · ");

  const quick: [IconName, string, string, string, Preset?][] = [
    ["upload", "Upload", "Add a report", "Upload"],
    ["records", "Records", "Browse files", "Records"],
    ["ask", "Ask AI", "Ask a question", "Ask records"],
    ["timeline", "Timeline", "By date", "Timeline"],
    ["summaries", "Summaries", "Reports", "Summaries"],
    ["share", "Share", "Control access", "Sharing"],
  ];
  const quickBasis = wide ? "15.5%" : mid ? "31%" : compactPhone ? "100%" : "47%";

  return (
    <>
      {/* 1. COMMAND HEADER: who, when, one honest status sentence, and the two most common actions */}
      <View
        style={{
          flexDirection: mid ? "row" : "column",
          alignItems: mid ? "flex-end" : "stretch",
          justifyContent: "space-between",
          gap: 16,
          paddingTop: 4,
        }}
      >
        <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
          <Text
            style={{
              fontFamily: fonts.mono,
              fontSize: typeScale.micro.fontSize + 1,
              fontWeight: "600",
              color: t.ink3,
              letterSpacing: 0.6,
              textTransform: "uppercase",
            }}
          >
            {longDate()}
          </Text>
          <Text
            accessibilityRole="header"
            style={{
              fontFamily: fonts.display,
              fontSize: wide ? typeScale.display.fontSize : compactPhone ? 26 : typeScale.h1.fontSize,
              lineHeight: wide ? typeScale.display.lineHeight : compactPhone ? 32 : typeScale.h1.lineHeight,
              fontWeight: "700",
              letterSpacing: wide ? typeScale.display.letterSpacing : typeScale.h1.letterSpacing,
              color: t.ink,
            }}
          >
            {firstName ? `${greeting()}, ${firstName}` : greeting()}
          </Text>
          <Text style={{ fontFamily: fonts.body, fontSize: typeScale.body.fontSize, lineHeight: typeScale.body.lineHeight, color: t.ink2 }}>
            {statusSentence}
          </Text>
        </View>
        <View style={{ flexDirection: compactPhone ? "column" : "row", gap: 10, width: mid ? undefined : "100%" }}>
          <View style={{ flexGrow: mid ? 0 : 1, minWidth: compactPhone ? undefined : 150 }}>
            <Button title="Upload a record" icon="upload" onPress={() => onNavigate("Upload")} />
          </View>
          <View style={{ flexGrow: mid ? 0 : 1, minWidth: compactPhone ? undefined : 150 }}>
            <Button title="Ask your records" variant="soft" icon="ask" onPress={() => onNavigate("Ask records")} />
          </View>
        </View>
      </View>

      {/* 2. AI ASSISTANT SPOTLIGHT + VAULT COMPOSITION */}
      {columns(
        <View
          style={[
            {
              flex: 1,
              borderRadius: radius.xl,
              backgroundColor: t.panelBg,
              borderWidth: 1,
              borderColor: t.panelLine,
              padding: wide ? 28 : 20,
              gap: 18,
              justifyContent: "space-between",
              overflow: "hidden",
            },
            shadow(t, "lg"),
          ]}
        >
          <View
            aria-hidden
            style={{
              position: "absolute",
              right: -60,
              top: -60,
              width: 220,
              height: 220,
              borderRadius: 110,
              backgroundColor: t.accent,
              opacity: 0.1,
            }}
          />
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <View
              style={{ width: 38, height: 38, borderRadius: 12, backgroundColor: t.accent, alignItems: "center", justifyContent: "center" }}
            >
              <Icon name="sparkles" size={20} color={t.panelBg} />
            </View>
            <Text
              style={{
                fontFamily: fonts.mono,
                fontSize: typeScale.micro.fontSize + 1,
                fontWeight: "600",
                color: t.panelInk2,
                letterSpacing: 0.8,
                textTransform: "uppercase",
              }}
            >
              Records assistant
            </Text>
          </View>
          <View style={{ gap: 8 }}>
            <Text
              accessibilityRole="header"
              style={{
                fontFamily: fonts.display,
                fontSize: wide ? typeScale.h1.fontSize : typeScale.h2.fontSize,
                lineHeight: wide ? typeScale.h1.lineHeight : typeScale.h2.lineHeight,
                fontWeight: "700",
                letterSpacing: typeScale.h1.letterSpacing,
                color: t.panelInk,
              }}
            >
              Ask a question. Get an answer you can check.
            </Text>
            <Text style={{ fontFamily: fonts.body, fontSize: typeScale.body.fontSize, lineHeight: typeScale.body.lineHeight, color: t.panelInk2, maxWidth: 560 }}>
              The assistant reads only your own uploaded records. Each answer points to the exact passage it came from, and it tells you when your records do not contain the answer.
            </Text>
          </View>
          <View style={{ gap: 10 }}>
            {(
              [
                ["file", "Grounded in your reports", "Never from other patients or general guesses."],
                ["link", "Every answer cites its source", "Open the original record from the citation."],
                ["shield", "Clear limits", "Says “not enough evidence” instead of inventing an answer. Not diagnosis or treatment advice."],
              ] as [IconName, string, string][]
            ).map(([icon, title, text]) => (
              <View key={title} style={{ flexDirection: "row", gap: 12, alignItems: "flex-start" }}>
                <View style={{ marginTop: 2 }}>
                  <Icon name={icon} size={16} color={t.accent} />
                </View>
                <Text style={{ flex: 1, fontFamily: fonts.body, fontSize: typeScale.small.fontSize + 1, lineHeight: 20, color: t.panelInk2 }}>
                  <Text style={{ fontWeight: "700", color: t.panelInk }}>{title}. </Text>
                  {text}
                </Text>
              </View>
            ))}
          </View>
          <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 14 }}>
            <View style={{ minWidth: 200, flexGrow: compactPhone ? 1 : 0 }}>
              <Button title="Ask your records" icon="ask" onPress={() => onNavigate("Ask records")} />
            </View>
            <View style={{ flex: 1, minWidth: 180 }}>
              {!data.statusReady && ready && !!docs.length ? (
                <Text style={{ fontFamily: fonts.body, fontSize: typeScale.small.fontSize, color: t.panelInk2 }}>Checking which records are searchable…</Text>
              ) : checked.length === 0 ? (
                <Text style={{ fontFamily: fonts.body, fontSize: typeScale.small.fontSize, color: t.panelInk2 }}>
                  {ready && !docs.length ? "Upload a record to give the assistant something to read." : "Search status appears here once records are checked."}
                </Text>
              ) : indexingUnknown === checked.length ? (
                <Text style={{ fontFamily: fonts.body, fontSize: typeScale.small.fontSize, color: t.panelInk2 }}>
                  AI search status is unavailable right now. Your records are safe; try again shortly.
                </Text>
              ) : (
                <Text style={{ fontFamily: fonts.body, fontSize: typeScale.small.fontSize, color: t.panelInk2 }}>
                  <Text style={{ fontFamily: fonts.mono, fontWeight: "700", color: t.accent }}>{indexedCount} of {checked.length}</Text> newest records are searchable
                  {indexingBusy ? ` · ${indexingBusy} indexing now` : ""}
                </Text>
              )}
            </View>
          </View>
          <Text style={{ fontFamily: fonts.body, fontSize: 12, color: t.panelInk2, opacity: 0.85 }}>{medicalNotice}</Text>
        </View>,
        <View style={{ gap: 16 }}>
        <Card>
          <CardHead
            title="Your vault"
            icon="records"
            subtitle={data.documentsMore ? "Counts cover the records loaded so far." : "What you have stored, by type."}
            link={<LinkButton title="Open records" onPress={() => onNavigate("Records")} />}
          />
          {!ready && <Skeleton lines={4} />}
          {ready && !docs.length && <EmptyState title="Nothing stored yet">Upload your first report to see your vault build up here.</EmptyState>}
          {ready && !!docs.length && (
            <>
              <View style={{ flexDirection: "row", alignItems: "baseline", gap: 8 }}>
                <Text style={{ fontFamily: fonts.display, fontSize: 48, lineHeight: 52, fontWeight: "700", letterSpacing: -1.4, color: t.ink }}>
                  {count(docs.length)}
                </Text>
                <Text style={{ fontFamily: fonts.body, fontSize: typeScale.body.fontSize, color: t.ink2 }}>
                  {docs.length === 1 && !plus ? "record" : "records"}
                </Text>
              </View>
              <Meter
                summary={`${labs} lab reports, ${prescriptions} prescriptions, ${others} other documents`}
                segments={[
                  { key: "lab", label: "Lab reports", value: labs, color: categoryLook(t, "lab_report").ink },
                  { key: "rx", label: "Prescriptions", value: prescriptions, color: categoryLook(t, "prescription").ink },
                  { key: "other", label: "Other", value: others, color: t.ink3 },
                ]}
              />
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 14, paddingTop: 4 }}>
                <Fact icon="hospital" label="Hospitals and labs" value={count(hospitals)} />
                <Fact
                  icon="calendar"
                  label="Latest record"
                  value={formatDisplayDate(dated[0]?.document_date ?? dated[0]?.uploaded_at)}
                />
              </View>
              {failed > 0 && (
                <Pill tone="danger" icon="alertCircle">
                  {failed} {failed === 1 ? "record needs" : "records need"} attention. Open Records to retry.
                </Pill>
              )}
            </>
          )}
        </Card>
        <Card>
          <CardHead
            title="Secure sharing"
            icon="share"
            subtitle="Doctors see only what you choose, only until it expires."
            link={<LinkButton title="Manage" onPress={() => onNavigate("Sharing")} />}
          />
          {!data.grantsReady && <Skeleton lines={3} />}
          {data.grantsReady && (
            <>
              <View style={{ flexDirection: "row", alignItems: "baseline", gap: 8 }}>
                <Text style={{ fontFamily: fonts.display, fontSize: 40, lineHeight: 44, fontWeight: "700", letterSpacing: -1.1, color: t.ink }}>
                  {activeShares}
                </Text>
                <Text style={{ fontFamily: fonts.body, fontSize: typeScale.body.fontSize, color: t.ink2 }}>
                  active {activeShares === 1 ? "share" : "shares"}
                </Text>
              </View>
              {!data.grants.length && (
                <BodyText muted>Nothing is shared. No doctor can see any of your records.</BodyText>
              )}
              {[...data.grants]
                .sort((a, b) => b.created_at.localeCompare(a.created_at))
                .slice(0, 3)
                .map((g) => {
                  const state = grantState(g);
                  return (
                    <View
                      key={g.id}
                      style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8, borderTopWidth: 1, borderColor: t.line }}
                    >
                      <Icon name={g.sharing_method === "qr_code" ? "qr" : "link"} size={16} color={t.ink2} />
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text numberOfLines={1} style={{ fontFamily: fonts.body, fontSize: 14, fontWeight: "600", color: t.ink }}>
                          {g.sharing_method === "qr_code" ? "QR share" : "Link share"}
                        </Text>
                        <Text numberOfLines={1} style={{ fontFamily: fonts.body, fontSize: 12.5, color: t.ink3 }}>
                          {state === "Active" ? "Expires " : "Ended "}
                          {formatDisplayDate(g.revoked_at ?? g.expires_at)}
                        </Text>
                      </View>
                      <Pill tone={state === "Active" ? "ok" : "muted"} icon={state === "Active" ? "checkCircle" : "ban"}>{state}</Pill>
                    </View>
                  );
                })}
              <Button title="Share records" variant="soft" icon="share" onPress={() => onNavigate("Sharing")} />
            </>
          )}
        </Card>
        </View>,
        7,
        5,
      )}

      {/* 3. QUICK ACTIONS: existing destinations only */}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
        {quick.map(([icon, title, hint, destination]) => (
          <Pressable
            key={destination}
            accessibilityRole="button"
            accessibilityLabel={title + ". " + hint}
            onPress={() => onNavigate(destination)}
            style={(state) => {
              const h = state as { hovered?: boolean; focused?: boolean; pressed?: boolean };
              return [
                {
                  flexGrow: 1,
                  flexBasis: quickBasis,
                  minWidth: compactPhone ? undefined : 132,
                  minHeight: 64,
                  flexDirection: "row" as const,
                  alignItems: "center" as const,
                  gap: 12,
                  paddingHorizontal: 14,
                  paddingVertical: 12,
                  borderRadius: radius.lg,
                  borderWidth: 1,
                  borderColor: h.hovered ? t.brand : t.line,
                  backgroundColor: h.hovered ? t.brandSoft : t.surface,
                  transform: [{ scale: h.pressed ? 0.98 : 1 }],
                },
                h.focused && focusRing(t),
              ];
            }}
          >
            <View style={{ width: 36, height: 36, borderRadius: 11, backgroundColor: t.brandSoft, alignItems: "center", justifyContent: "center" }}>
              <Icon name={icon} size={18} color={t.brandText} />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text numberOfLines={1} style={{ fontFamily: fonts.body, fontSize: 14.5, fontWeight: "700", color: t.ink }}>{title}</Text>
              <Text numberOfLines={1} style={{ fontFamily: fonts.body, fontSize: 12, color: t.ink3 }}>{hint}</Text>
            </View>
          </Pressable>
        ))}
      </View>

      {/* 4. RECORD PIPELINE (real extraction and indexing state) + SECURE SHARING */}
      {columns(
        <Card flush>
          <View style={{ padding: 20, gap: 14 }}>
            <CardHead
              title="Recent records"
              icon="sliders"
              subtitle="Newest uploads and how far each has got. Stages are read from the server, not estimated."
              link={<LinkButton title="Refresh status" onPress={data.refreshStatuses} />}
            />
            {ready && !!checked.length && (
              <Meter
                summary={`AI search: ${indexedCount} ready, ${indexingBusy} indexing, ${indexingWaiting} waiting, ${indexingProblem} need attention, ${indexingUnknown} unavailable`}
                segments={[
                  { key: "ready", label: "AI search ready", value: indexedCount, color: t.ok },
                  { key: "busy", label: "Indexing", value: indexingBusy, color: t.high },
                  { key: "wait", label: "Waiting", value: indexingWaiting, color: t.low },
                  { key: "bad", label: "Needs attention", value: indexingProblem, color: t.danger },
                  { key: "na", label: "Unavailable", value: indexingUnknown, color: t.ink3 },
                ]}
              />
            )}
          </View>
          {!ready && (
            <View style={{ padding: 20 }}>
              <Skeleton lines={3} />
            </View>
          )}
          {ready && !docs.length && <EmptyState title="No records yet">Upload a report and its progress will appear here.</EmptyState>}
          {newest.slice(0, 5).map((d, i) => {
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
                      flexDirection: mid ? ("row" as const) : ("column" as const),
                      alignItems: mid ? ("center" as const) : ("flex-start" as const),
                      gap: mid ? 14 : 8,
                      paddingVertical: 12,
                      paddingHorizontal: 20,
                      borderTopWidth: 1,
                      borderColor: t.line,
                      backgroundColor: h.hovered ? t.surface2 : "transparent",
                    },
                    h.focused && focusRing(t, -3),
                  ];
                }}
              >
                <View style={{ flexDirection: "row", alignItems: "center", gap: 12, flex: mid ? 1 : undefined, minWidth: 0, width: mid ? undefined : "100%" }}>
                  <View style={{ width: 34, height: 34, borderRadius: 10, backgroundColor: look.box, alignItems: "center", justifyContent: "center" }}>
                    <Icon name={look.icon} size={17} color={look.ink} />
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text numberOfLines={1} style={{ fontFamily: fonts.body, fontSize: 14.5, fontWeight: "700", color: t.ink }}>{d.original_filename}</Text>
                    <Text numberOfLines={1} style={{ fontFamily: fonts.body, fontSize: 12.5, color: t.ink3 }}>
                      {d.hospital_name} · {formatDisplayDate(d.document_date ?? d.uploaded_at)}
                    </Text>
                  </View>
                </View>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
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
              </Pressable>
            );
          })}
        </Card>,
        <Card>
          <CardHead
            title="Timeline"
            icon="timeline"
            subtitle="Your records in date order."
            link={<LinkButton title="Open timeline" onPress={() => onNavigate("Timeline")} />}
          />
          {!ready && <Skeleton lines={4} />}
          {ready && !docs.length && <EmptyState>Dated records will appear here.</EmptyState>}
          <View>
            {dated.slice(0, 5).map((d, i, all) => {
              const look = categoryLook(t, d.category);
              return (
                <Pressable
                  key={d.id}
                  accessibilityRole="button"
                  accessibilityLabel={"Open " + d.original_filename + ", " + formatDisplayDate(d.document_date ?? d.uploaded_at)}
                  onPress={() => onOpenRecord(d.id)}
                  style={(state) => [
                    { flexDirection: "row" as const, gap: 14, minHeight: 56 },
                    (state as { focused?: boolean }).focused && focusRing(t),
                  ]}
                >
                  <View style={{ alignItems: "center", width: 14 }}>
                    <View style={{ width: 12, height: 12, borderRadius: 6, marginTop: 4, backgroundColor: look.ink, borderWidth: 2, borderColor: t.surface }} />
                    {i < all.length - 1 && <View style={{ flex: 1, width: 2, backgroundColor: t.line, marginTop: 2 }} />}
                  </View>
                  <View style={{ flex: 1, minWidth: 0, paddingBottom: 14 }}>
                    <Text style={{ fontFamily: fonts.mono, fontSize: 12, fontWeight: "600", color: t.ink3 }}>
                      {formatDisplayDate(d.document_date ?? d.uploaded_at)}
                    </Text>
                    <Text numberOfLines={1} style={{ fontFamily: fonts.body, fontSize: 14.5, fontWeight: "700", color: t.ink }}>{d.original_filename}</Text>
                    <Text numberOfLines={1} style={{ fontFamily: fonts.body, fontSize: 12.5, color: t.ink2 }}>
                      {d.category_label} · {d.hospital_name}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
        </Card>,
        7,
        5,
      )}

      {/* 6. LATEST HISTORY SUMMARY + ACCESS AND ACTIVITY */}
      {columns(
        <Card>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <Icon name="sparkles" size={15} color={t.brandText} />
            <Text
              style={{
                fontFamily: fonts.body,
                fontSize: 12,
                fontWeight: "700",
                color: t.brandText,
                letterSpacing: 0.4,
                textTransform: "uppercase",
              }}
            >
              Summary from your records
            </Text>
          </View>
          <CardHead
            title="Latest history summary"
            badge={
              summary ? (
                <Pill tone="brand">{summary.data.status ?? "ready"}</Pill>
              ) : undefined
            }
          />
          {!summary && (
            viewportWidth < 900 ? (
              <View
                style={{
                  paddingVertical: 12,
                  paddingHorizontal: 2,
                  gap: 6,
                }}
              >
                <Text
                  style={{
                    fontFamily: fonts.body,
                    fontSize: 14,
                    fontWeight: "600",
                    color: t.ink,
                  }}
                >
                  No summary opened yet
                </Text>
                <BodyText muted>
                  Open Summaries to review information from your uploaded records.
                </BodyText>
              </View>
            ) : (
              <EmptyState title="No active session summary">
                No summary has been opened in this session. Request one from the
                Summaries screen; it is built only from your uploaded reports.
              </EmptyState>
            )
          )}
          {!!summary && !summary.data.entries.length && (
            <BodyText muted>
              This summary has no completed source sections yet (status:{" "}
              {summary.data.status ?? "unavailable"}).
            </BodyText>
          )}
          {!!summary &&
            summary.data.entries.slice(0, 3).map((e) => (
              <View
                key={e.source_document_id}
                style={{
                  gap: 8,
                  padding: 12,
                  borderRadius: radius.md,
                  backgroundColor: t.surface2,
                  borderWidth: 1,
                  borderColor: t.line,
                }}
              >
                <BodyText>
                  {e.text ?? "Insufficient supported evidence."}
                </BodyText>
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={"Open source record from " + e.date}
                    onPress={() => onOpenRecord(e.source_document_id)}
                    style={(state) => [
                      {
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 6,
                        minHeight: 44,
                        paddingHorizontal: 12,
                        paddingVertical: 8,
                        borderRadius: 8,
                        borderWidth: 1,
                        borderColor: t.lineStrong,
                        backgroundColor: t.surface,
                      },
                      (state as { focused?: boolean }).focused && focusRing(t),
                    ]}
                  >
                    <Icon name="file" size={12} color={t.brandText} />
                    <Text
                      style={{
                        fontFamily: fonts.body,
                        fontSize: 12,
                        fontWeight: "600",
                        color: t.ink,
                      }}
                    >
                      Source · {formatDisplayDate(e.date)}
                    </Text>
                  </Pressable>
                </View>
              </View>
            ))}
          {!!summary && (
            <BodyText muted>
              Generated {formatDisplayDate(summary.at)}
              {summary.sourceCount
                ? ` from ${summary.sourceCount} ${summary.sourceCount === 1 ? "record" : "records"}`
                : ""}
              . Not a diagnosis.
            </BodyText>
          )}
          <Button
            title="Open full summary"
            variant="soft"
            icon="summaries"
            onPress={() => onNavigate("Summaries")}
          />
        </Card>,
        <Card>
          <CardHead
            title="Access and activity"
            icon="clock"
            badge={
              activeShares > 0 ? (
                <Pill tone="ok">{activeShares} active share{activeShares === 1 ? "" : "s"}</Pill>
              ) : undefined
            }
            link={
              <LinkButton
                title="Sharing"
                onPress={() => onNavigate("Sharing")}
              />
            }
          />
          {!ready && !data.grantsReady && <Skeleton lines={3} />}
          {(ready || data.grantsReady) && !feed.length && (
            <EmptyState>No activity yet.</EmptyState>
          )}
          {feed.slice(0, 6).map((a, i) => {
            const tonePair =
              a.tone === "ok"
                ? [t.okSoft, t.ok]
                : a.tone === "danger"
                  ? [t.dangerSoft, t.danger]
                  : a.tone === "high"
                    ? [t.highSoft, t.high]
                    : [t.brandSoft, t.brandText];
            return (
              <View
                key={a.at + a.title + i}
                style={{
                  flexDirection: "row",
                  gap: 12,
                  paddingTop: i ? 10 : 0,
                  alignItems: "flex-start",
                }}
              >
                <View
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: 10,
                    alignItems: "center",
                    justifyContent: "center",
                    backgroundColor: tonePair[0],
                    flexShrink: 0,
                  }}
                >
                  <Icon name={a.icon} size={18} color={tonePair[1]} />
                </View>
                <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                  <Text
                    numberOfLines={1}
                    style={{
                      fontFamily: fonts.body,
                      fontSize: 14,
                      fontWeight: "600",
                      color: t.ink,
                    }}
                  >
                    {a.title}
                  </Text>
                  <Text
                    style={{
                      fontFamily: fonts.body,
                      fontSize: 12.5,
                      color: t.ink3,
                    }}
                  >
                    {a.detail} · {formatDateTime(a.at)}
                  </Text>
                </View>
              </View>
            );
          })}
        </Card>,
        7,
        5,
      )}
    </>
  );
}
