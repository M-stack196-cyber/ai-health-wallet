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
  Eyebrow,
  Pill,
  RecordBadge,
  Skeleton,
  Title,
} from "./ui";
import {
  categoryLook,
  fileKind,
  formatBytes,
  formatDateTime,
  formatDisplayDate,
  formatDocSubtitle,
  greeting,
  longDate,
} from "./format";
import { focusRing, fonts, radius, shadow, useTheme } from "./theme";
import { useWorkspaceData } from "./WorkspaceData";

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
function StatCard({
  value,
  label,
  subtitle,
  icon,
  tone = "brand",
  basis,
  onPress,
}: {
  value: string;
  label: string;
  subtitle?: string;
  icon: IconName;
  tone?: "brand" | "ok" | "high" | "low";
  basis?: string;
  onPress: () => void;
}) {
  const t = useTheme();
  const toneBg =
    tone === "ok" ? t.okSoft : tone === "high" ? t.highSoft : tone === "low" ? t.lowSoft : t.brandSoft;
  const toneFg =
    tone === "ok" ? t.ok : tone === "high" ? t.high : tone === "low" ? t.low : t.brandText;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${value} ${label}`}
      onPress={onPress}
      style={(state) => {
        const h = state as { hovered?: boolean; focused?: boolean; pressed?: boolean };
        return [
          {
            flexGrow: 1,
            flexShrink: 1,
            flexBasis: basis ?? "46%",
            minWidth: 130,
            minHeight: 130,
            padding: 16,
            borderRadius: radius.lg,
            borderWidth: 1,
            borderColor: h.hovered ? t.brand : t.line,
            backgroundColor: h.hovered ? t.surface2 : t.surface,
            gap: 12,
            justifyContent: "space-between",
            transform: [{ scale: h.pressed ? 0.98 : 1 }],
          },
          shadow(t, "sm"),
          h.focused && focusRing(t),
        ];
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <View
          style={{
            width: 36,
            height: 36,
            borderRadius: 11,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: toneBg,
          }}
        >
          <Icon name={icon} size={16} color={toneFg} />
        </View>
        <Icon name="arrowUpRight" size={14} color={t.ink3} />
      </View>
      <View style={{ gap: 2 }}>
        <Text
          style={{
            fontFamily: fonts.display,
            fontSize: 28,
            lineHeight: 34,
            fontWeight: "700",
            color: t.ink,
            letterSpacing: -0.5,
          }}
        >
          {value}
        </Text>
        <Text
          numberOfLines={1}
          style={{
            fontFamily: fonts.body,
            fontSize: 13,
            fontWeight: "600",
            color: t.ink2,
          }}
        >
          {label}
        </Text>
        {!!subtitle && (
          <Text
            numberOfLines={1}
            style={{
              fontFamily: fonts.body,
              fontSize: 11.5,
              color: t.ink3,
            }}
          >
            {subtitle}
          </Text>
        )}
      </View>
    </Pressable>
  );
}

function DocRow({
  d,
  first,
  onOpen,
}: {
  d: MedicalDocument;
  first: boolean;
  onOpen: () => void;
}) {
  const t = useTheme();
  const wide = useWindowDimensions().width >= 1060;
  const look = categoryLook(t, d.category);
  const formattedDate = formatDisplayDate(d.document_date ?? d.uploaded_at);
  const isCompleted = d.processing_status === "completed";
  const isFailed = d.processing_status === "failed";

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={"Open " + d.original_filename}
      onPress={onOpen}
      style={(state) => {
        const h = state as { hovered?: boolean; focused?: boolean; pressed?: boolean };
        return [
          {
            flexDirection: "row" as const,
            alignItems: "center" as const,
            gap: 16,
            paddingVertical: 14,
            paddingHorizontal: 20,
            borderTopWidth: first ? 0 : 1,
            borderColor: t.line,
            backgroundColor: h.hovered ? t.surface2 : "transparent",
            transform: [{ scale: h.pressed ? 0.995 : 1 }],
          },
          h.focused && focusRing(t, -3),
        ];
      }}
    >
      {wide ? (
        <>
          {/* 1: Category Icon + Title & file metadata */}
          <View
            style={{
              flex: 1.5,
              minWidth: 0,
              flexDirection: "row",
              alignItems: "center",
              gap: 14,
            }}
          >
            <View
              style={{
                width: 44,
                height: 44,
                borderRadius: 12,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: look.box,
                flexShrink: 0,
              }}
            >
              <Icon name={look.icon} size={20} color={look.ink} />
            </View>
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <Text
                numberOfLines={1}
                style={{
                  fontFamily: fonts.body,
                  fontSize: 15,
                  fontWeight: "700",
                  color: t.ink,
                }}
              >
                {d.original_filename}
              </Text>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Text
                  numberOfLines={1}
                  style={{ fontFamily: fonts.body, fontSize: 13, color: t.ink2 }}
                >
                  {formatDocSubtitle(d.content_type, d.size_bytes)}
                </Text>
                {isCompleted ? (
                  <Pill tone="ok" icon="checkCircle">Processed</Pill>
                ) : isFailed ? (
                  <Pill tone="danger" icon="alertCircle">Needs review</Pill>
                ) : (
                  <Pill tone="high" icon="clock">Processing</Pill>
                )}
              </View>
            </View>
          </View>

          {/* 2: Hospital / Lab name */}
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text
              numberOfLines={1}
              style={{ fontFamily: fonts.body, fontSize: 13.5, color: t.ink2 }}
            >
              {d.hospital_name}
            </Text>
          </View>

          {/* 3 & 4: Category badge pill + Formatted Date + Chevron */}
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 14,
              flexShrink: 0,
            }}
          >
            <RecordBadge category={d.category} />
            <Text
              style={{
                fontFamily: fonts.body,
                fontSize: 13,
                color: t.ink2,
                minWidth: 85,
                textAlign: "right",
              }}
            >
              {formattedDate}
            </Text>
            <Icon name="chevron" size={16} color={t.ink3} />
          </View>
        </>
      ) : (
        <>
          <View
            style={{
              width: 44,
              height: 44,
              borderRadius: 12,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: look.box,
            }}
          >
            <Icon name={look.icon} size={20} color={look.ink} />
          </View>
          <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
            <Text
              numberOfLines={1}
              style={{
                fontFamily: fonts.body,
                fontSize: 15,
                fontWeight: "700",
                color: t.ink,
              }}
            >
              {d.original_filename}
            </Text>
            <Text
              numberOfLines={1}
              style={{ fontFamily: fonts.body, fontSize: 13, color: t.ink2 }}
            >
              {[formatDocSubtitle(d.content_type, d.size_bytes), d.hospital_name]
                .filter(Boolean)
                .join(" · ")}
            </Text>
            <View
              style={{
                flexDirection: "row",
                flexWrap: "wrap",
                gap: 6,
                alignItems: "center",
              }}
            >
              <RecordBadge category={d.category} />
              {isCompleted ? (
                <Pill tone="ok" icon="checkCircle">Processed</Pill>
              ) : isFailed ? (
                <Pill tone="danger" icon="alertCircle">Needs review</Pill>
              ) : (
                <Pill tone="high" icon="clock">Processing</Pill>
              )}
              <Text
                style={{ fontFamily: fonts.body, fontSize: 13, color: t.ink2 }}
              >
                {formattedDate}
              </Text>
            </View>
          </View>
          <Icon name="chevron" size={18} color={t.ink3} />
        </>
      )}
    </Pressable>
  );
}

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
  const compactPhone = viewportWidth < 360;
  const phoneGrid = viewportWidth >= 360 && viewportWidth < 900;
  const statBasis = wide
    ? "18%"
    : phoneGrid
      ? "47%"
      : compactPhone
        ? "100%"
        : "30%";
  const data = useWorkspaceData();
  const docs = data.documents;
  const ready = data.documentsReady;
  const plus = data.documentsMore ? "+" : "";
  // Counts are based on the currently loaded document set.
  // Mark every category as potentially incomplete when more pages exist.
  const count = (n: number) =>
    ready ? String(n) + plus : "–";
  const labs = docs.filter((d) => d.category === "lab_report").length;
  const prescriptions = docs.filter(
    (d) => d.category === "prescription",
  ).length;
  const others = docs.length - labs - prescriptions;
  const hospitals = new Set(docs.map((d) => d.hospital_name)).size;
  const activeShares = data.grants.filter(
    (g) => grantState(g) === "Active",
  ).length;
  const firstName = data.profile?.full_name.split(/\s+/)[0];
  const newest = [...docs].sort((a, b) =>
    b.uploaded_at.localeCompare(a.uploaded_at),
  );
  const summary = data.summaries[0];
  const highlightFor = (id: string) =>
    summary?.data.entries.find((e) => e.source_document_id === id)?.text;
  const processed = newest
    .filter((d) => d.processing_status === "completed")
    .slice(0, 3);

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
    feed.push({
      at: s.at,
      icon: "summaries",
      title: "History summary",
      detail: "Opened in this session",
      tone: "brand",
    });
  for (const g of data.grants) {
    const kind = g.sharing_method === "qr_code" ? "QR share" : "Link share";
    feed.push({
      at: g.created_at,
      icon: "share",
      title: kind + " created",
      detail: "Expires " + formatDisplayDate(g.expires_at),
      tone: "brand",
    });
    if (g.revoked_at)
      feed.push({
        at: g.revoked_at,
        icon: "x",
        title: kind + " revoked",
        detail: "Access ended",
        tone: "danger",
      });
    else if (Date.parse(g.expires_at) <= now)
      feed.push({
        at: g.expires_at,
        icon: "clock2",
        title: kind + " expired",
        detail: "Access ended",
        tone: "high",
      });
  }
  feed.sort((a, b) => b.at.localeCompare(a.at));

  const row = (left: ReactNode, right: ReactNode) => (
    <View
      style={{
        flexDirection: wide ? "row" : "column",
        gap: 16,
        alignItems: "flex-start",
      }}
    >
      <View
        style={{
          flex: wide ? 7 : undefined,
          width: wide ? undefined : "100%",
          minWidth: 0,
        }}
      >
        {left}
      </View>
      <View
        style={{
          flex: wide ? 5 : undefined,
          width: wide ? undefined : "100%",
          minWidth: 0,
        }}
      >
        {right}
      </View>
    </View>
  );

  return (
    <>
      {/* 1. HERO & GREETING HEADER */}
      <View
        style={[
          {
            borderRadius: radius.xl,
            borderWidth: 1,
            borderColor: t.lineStrong,
            backgroundColor: t.panelBg,
            padding: wide ? 28 : compactPhone ? 14 : viewportWidth < 900 ? 16 : 20,
            gap: viewportWidth < 900 ? 14 : 20,
            overflow: "hidden",
            position: "relative",
          },
          shadow(t, "lg"),
        ]}
      >
        {/* Subtle decorative glow element */}
        <View
          aria-hidden
          style={{
            position: "absolute",
            top: -40,
            right: -40,
            width: 180,
            height: 180,
            borderRadius: 90,
            backgroundColor: t.brand,
            opacity: t.dark ? 0.12 : 0.08,
          }}
        />

        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            alignItems: "flex-start",
            justifyContent: "space-between",
            gap: 16,
          }}
        >
          <View style={{ flex: 1, minWidth: 0, gap: 8 }}>
            <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
              <View
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: 4,
                  backgroundColor: t.ok,
                }}
              />
              <Text
                style={{
                  fontFamily: fonts.mono,
                  fontSize: 12,
                  fontWeight: "600",
                  color: t.panelInk2,
                  letterSpacing: 0.5,
                  textTransform: "uppercase",
                }}
              >
                {longDate()}
              </Text>
              <Pill tone="ok" icon="shield">Encrypted Vault</Pill>
            </View>
            <Text
              accessibilityRole="header"
              style={{
                fontFamily: fonts.display,
                fontSize: wide ? 32 : compactPhone ? 22 : 26,
                lineHeight: wide ? 38 : compactPhone ? 28 : 32,
                fontWeight: "700",
                color: t.panelInk,
                letterSpacing: -0.6,
              }}
            >
              {firstName ? `${greeting()}, ${firstName}` : greeting()}
            </Text>
            <Text
              style={{
                fontFamily: fonts.body,
                fontSize: 14.5,
                lineHeight: 22,
                color: t.panelInk2,
                maxWidth: 620,
              }}
            >
              Keep your health records organized and choose exactly what to share.
            </Text>
          </View>
          <View
            style={{
              flexDirection: compactPhone ? "column" : "row",
              flexWrap: "wrap",
              gap: 10,
              width: wide ? undefined : "100%",
              alignSelf: wide ? "flex-start" : "stretch",
            }}
          >
            <View style={{ flexGrow: wide ? 0 : 1, minWidth: compactPhone ? undefined : 148 }}>
              <Button
                title="Ask your records"
                variant="secondary"
                icon="ask"
                onPress={() => onNavigate("Ask records")}
              />
            </View>
            <View style={{ flexGrow: wide ? 0 : 1, minWidth: compactPhone ? undefined : 148 }}>
              <Button
                title="Upload a record"
                icon="upload"
                onPress={() => onNavigate("Upload")}
              />
            </View>
          </View>
        </View>

        {/* 2. STATS & METRICS GRID */}
        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            gap: 12,
            marginTop: 4,
          }}
        >
          <StatCard
            value={count(docs.length)}
            label={docs.length === 1 && !data.documentsMore ? "record" : "records"}
            subtitle="Originals saved"
            icon="records"
            tone="brand"
            basis={statBasis}
            onPress={() => onNavigate("Records")}
          />
          <StatCard
            value={count(labs)}
            label={labs === 1 ? "lab report" : "lab reports"}
            subtitle="Diagnostics & labs"
            icon="test-tube"
            tone="ok"
            basis={statBasis}
            onPress={() => onNavigate("Records", { category: "lab_report" })}
          />
          <StatCard
            value={count(prescriptions)}
            label={prescriptions === 1 ? "prescription" : "prescriptions"}
            subtitle="Medication slips"
            icon="pill"
            tone="high"
            basis={statBasis}
            onPress={() => onNavigate("Records", { category: "prescription" })}
          />
          <StatCard
            value={count(hospitals)}
            label={hospitals === 1 ? "hospital or lab" : "hospitals and labs"}
            subtitle="Healthcare entities"
            icon="hospital"
            tone="low"
            basis={statBasis}
            onPress={() => onNavigate("Records")}
          />
          <StatCard
            value={data.grantsReady ? String(activeShares) : "–"}
            label={activeShares === 1 ? "active share" : "active shares"}
            subtitle="Doctor consult links"
            icon="share"
            tone={activeShares > 0 ? "ok" : "brand"}
            basis={phoneGrid ? "100%" : statBasis}
            onPress={() => onNavigate("Sharing")}
          />
        </View>
      </View>

      {/* DOCUMENT PROCESSING OVERVIEW: loaded backend records only */}
      <Card>
        <CardHead
          title="Document processing"
          subtitle="Track the processing status of your uploaded records."
          icon="records"
        />
        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            gap: 10,
          }}
        >
          {([
            ["queued", "Queued", "clock", t.ink2],
            ["processing", "Processing", "clock", t.high],
            ["completed", "Completed", "checkCircle", t.ok],
            ["failed", "Failed", "alertCircle", t.danger],
          ] as const).map(([status, label, icon, color]) => (
            <View
              key={status}
              style={{
                flexGrow: 1,
                flexShrink: 1,
                flexBasis: viewportWidth < 900 ? "45%" : "20%",
                minWidth: 120,
                padding: 14,
                gap: 8,
                borderRadius: radius.md,
                backgroundColor: t.surface2,
              }}
            >
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 7,
                }}
              >
                <Icon name={icon} size={16} color={color} />
                <BodyText muted>{label}</BodyText>
              </View>
              <Text
                style={{
                  fontFamily: fonts.display,
                  fontSize: 25,
                  fontWeight: "700",
                  color: t.ink,
                }}
              >
                {ready
                  ? docs.filter((d) => d.processing_status === status).length
                  : "–"}
              </Text>
            </View>
          ))}
        </View>
        <BodyText muted>
          These counts reflect loaded records only.
          {data.documentsMore
            ? " More records exist beyond the currently loaded list."
            : ""}
          {" "}Completion refers to overall document processing, not
          necessarily text extraction or AI summary readiness.
        </BodyText>
      </Card>

      {/* 5. RECENTLY ADDED ALL RECORDS CARD */}
      <Card flush>
        <View style={{ padding: 20, paddingBottom: 14 }}>
          <CardHead
            title="Recently added"
            icon="records"
            subtitle="Latest uploads across all categories with direct inspection links"
            link={
              <LinkButton
                title={
                  ready
                    ? `All ${docs.length}${plus} ${docs.length === 1 && !plus ? "record" : "records"}`
                    : "All records"
                }
                onPress={() => onNavigate("Records")}
              />
            }
          />
        </View>
        {!ready && (
          <View style={{ padding: 20 }}>
            <Skeleton lines={3} />
          </View>
        )}
        {ready && !docs.length && (
          <EmptyState title="No records yet">
            Upload your first record to see it here.
          </EmptyState>
        )}
        {newest.slice(0, 5).map((d, i) => (
          <DocRow
            key={d.id}
            d={d}
            first={i === 0}
            onOpen={() => onOpenRecord(d.id)}
          />
        ))}
      </Card>
      {/* Patient quick actions: uses existing navigation and no new endpoints. */}
      <Card>
        <View style={{ gap: 6 }}>
          <Eyebrow>YOUR HEALTH WORKSPACE</Eyebrow>
          <Text
            accessibilityRole="header"
            style={{
              fontFamily: fonts.display,
              fontSize: wide ? 22 : 19,
              fontWeight: "700",
              color: t.ink,
            }}
          >
            What would you like to do?
          </Text>
          <BodyText muted>
            Your health records, organized around what matters to you.
          </BodyText>
        </View>
        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            gap: 12,
          }}
        >
          {([
            ["upload", "Upload a record", "Add a new medical report", "Upload"],
            ["records", "My records", "Browse your saved files", "Records"],
            ["ask", "Ask records", "Explore information in your reports", "Ask records"],
            ["share", "Share securely", "Manage record access", "Sharing"],
          ] as [IconName, string, string, string][]).map(
            ([icon, title, description, destination]) => (
              <Pressable
                key={destination}
                accessibilityRole="button"
                accessibilityLabel={title}
                onPress={() => onNavigate(destination)}
                style={(state) => {
                  const h = state as {
                    hovered?: boolean;
                    focused?: boolean;
                    pressed?: boolean;
                  };
                  return [
                    {
                      flexGrow: 1,
                      flexShrink: 1,
                      flexBasis: wide ? "22%" : viewportWidth < 360 ? "100%" : viewportWidth < 900 ? "46%" : "45%",
                      minWidth: 0,
                      minHeight: viewportWidth < 900 ? 96 : 112,
                      padding: viewportWidth < 900 ? 12 : 16,
                      gap: viewportWidth < 900 ? 6 : 8,
                      borderRadius: radius.lg,
                      borderWidth: 1,
                      borderColor: h.hovered ? t.brand : t.line,
                      backgroundColor: h.hovered ? t.brandSoft : t.surface2,
                      transform: [{ scale: h.pressed ? 0.99 : 1 }],
                    },
                    h.focused && focusRing(t),
                  ];
                }}
              >
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                  <Icon name={icon} size={20} color={t.brandText} />
                  <Icon name="arrowUpRight" size={14} color={t.ink3} />
                </View>
                <Text style={{ fontFamily: fonts.body, fontWeight: "700", fontSize: 14, color: t.ink }}>
                  {title}
                </Text>
                <Text style={{ fontFamily: fonts.body, fontSize: 12, color: t.ink2 }}>
                  {description}
                </Text>
              </Pressable>
            ),
          )}
        </View>
      </Card>

      {/* 3. RECENT REPORTS (LEFT) & LATEST HISTORY SUMMARY (RIGHT) */}
      {row(
        <Card>
          <CardHead
            title="Completed documents"
            subtitle="Documents whose overall processing is complete. Text extraction and AI summaries have separate statuses."
            icon="records"
            badge={
              processed.length > 0 ? (
                <Pill tone="ok">{processed.length} completed</Pill>
              ) : undefined
            }
          />
          {!ready && <Skeleton lines={3} />}
          {ready && !processed.length && (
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
                  No fully processed documents yet
                </Text>
                <BodyText muted>
                  Check Records for the latest processing status.
                </BodyText>
              </View>
            ) : (
              <EmptyState title="No completed documents yet">
                Documents appear here when the backend confirms overall processing is complete.
              </EmptyState>
            )
          )}
          {processed.map((d) => {
            const highlight = highlightFor(d.id);
            const look = categoryLook(t, d.category);
            return (
              <Pressable
                key={d.id}
                accessibilityRole="button"
                accessibilityLabel={"Open " + d.original_filename}
                onPress={() => onOpenRecord(d.id)}
                style={(state) => {
                  const h = state as { hovered?: boolean; focused?: boolean; pressed?: boolean };
                  return [
                    {
                      gap: 8,
                      padding: 14,
                      borderRadius: radius.md,
                      borderWidth: 1,
                      borderColor: h.hovered ? t.brand : t.line,
                      backgroundColor: h.hovered ? t.surface2 : t.surface,
                      transform: [{ scale: h.pressed ? 0.995 : 1 }],
                    },
                    h.focused && focusRing(t),
                  ];
                }}
              >
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 12,
                    justifyContent: "space-between",
                  }}
                >
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 10, flex: 1, minWidth: 0 }}>
                    <View
                      style={{
                        width: 36,
                        height: 36,
                        borderRadius: 10,
                        backgroundColor: look.box,
                        alignItems: "center",
                        justifyContent: "center",
                        flexShrink: 0,
                      }}
                    >
                      <Icon name={look.icon} size={18} color={look.ink} />
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text
                        numberOfLines={1}
                        style={{
                          fontFamily: fonts.body,
                          fontSize: 15,
                          fontWeight: "700",
                          color: t.ink,
                        }}
                      >
                        {d.original_filename}
                      </Text>
                      <Text
                        numberOfLines={1}
                        style={{
                          fontFamily: fonts.body,
                          fontSize: 13,
                          color: t.ink2,
                        }}
                      >
                        {d.hospital_name} · {formatDisplayDate(d.document_date ?? d.uploaded_at)}
                      </Text>
                    </View>
                  </View>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexShrink: 0 }}>
                    <RecordBadge category={d.category} />
                    <Icon name="chevron" size={16} color={t.ink3} />
                  </View>
                </View>
                {!!highlight && (
                  <View
                    style={{
                      padding: 10,
                      borderRadius: 8,
                      backgroundColor: t.surface2,
                      borderLeftWidth: 3,
                      borderLeftColor: t.brand,
                    }}
                  >
                    <BodyText>{highlight}</BodyText>
                  </View>
                )}
              </Pressable>
            );
          })}
          <View
            style={{
              flexDirection: "row",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 8,
              paddingTop: 4,
            }}
          >
            <BodyText muted>
              Values and summaries come from your uploaded reports.
            </BodyText>
            <LinkButton
              title="See timeline"
              onPress={() => onNavigate("Timeline")}
            />
          </View>
        </Card>,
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
      )}

      {/* 4. RECORDS OVERVIEW & ACCESS/ACTIVITY LOG */}
      {row(
        <Card>
          <CardHead
            title="Records overview"
            subtitle={
              data.documentsMore
                ? "Breakdown of loaded records only. More documents are available."
                : "How your uploaded records are distributed by category."
            }
            icon="sliders"
          />
          {!ready && <Skeleton lines={3} />}
          {ready && !docs.length && (
            <EmptyState>Nothing uploaded yet.</EmptyState>
          )}
          {ready &&
            !!docs.length &&
            (
              [
                ["Lab reports", labs, "lab_report"],
                ["Prescriptions", prescriptions, "prescription"],
                ["Other", others, "other_medical_document"],
              ] as [string, number, Category][]
            ).map(([label, n, category]) => {
              const look = categoryLook(t, category);
              const pct = Math.round((n / docs.length) * 100);
              return (
                <View key={label} style={{ gap: 6 }}>
                  <View
                    style={{
                      flexDirection: "row",
                      justifyContent: "space-between",
                      alignItems: "center",
                    }}
                  >
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                      <View
                        style={{
                          width: 10,
                          height: 10,
                          borderRadius: 3,
                          backgroundColor: look.ink,
                        }}
                      />
                      <Text
                        style={{
                          fontFamily: fonts.body,
                          fontSize: 14,
                          fontWeight: "600",
                          color: t.ink,
                        }}
                      >
                        {label}
                      </Text>
                    </View>
                    <Text
                      style={{
                        fontFamily: fonts.mono,
                        fontSize: 13,
                        fontWeight: "600",
                        color: t.ink2,
                      }}
                    >
                      {n} <Text style={{ color: t.ink3, fontWeight: "400" }}>({pct}%)</Text>
                    </Text>
                  </View>
                  <View
                    aria-hidden
                    style={{
                      height: 8,
                      borderRadius: 4,
                      backgroundColor: t.surface3,
                      overflow: "hidden",
                    }}
                  >
                    <View
                      style={{
                        width: `${pct}%`,
                        height: 8,
                        borderRadius: 4,
                        backgroundColor: look.ink,
                      }}
                    />
                  </View>
                </View>
              );
            })}
          <BodyText muted>
            Trend charts for individual tests will appear once lab values are
            available in structured form. Today the backend returns the report
            as a document, not as numbers.
          </BodyText>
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
      )}

    </>
  );
}
