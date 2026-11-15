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
import { focusRing, fonts, useTheme } from "./theme";
import { useWorkspaceData } from "./WorkspaceData";

type Preset = { category?: Category; search?: string };

function CardHead({
  title,
  subtitle,
  link,
}: {
  title: string;
  subtitle?: string;
  link?: ReactNode;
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
      <View style={{ flex: 1, gap: 2 }}>
        <Text
          accessibilityRole="header"
          style={{
            fontFamily: fonts.display,
            fontSize: 18,
            fontWeight: "600",
            color: t.ink,
          }}
        >
          {title}
        </Text>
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
          minHeight: 28,
        },
        (state as { focused?: boolean }).focused && focusRing(t),
      ]}
    >
      <Text
        style={{
          fontFamily: fonts.body,
          fontSize: 14,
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
function Fact({
  value,
  label,
  onPress,
}: {
  value: string;
  label: string;
  onPress: () => void;
}) {
  const t = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${value} ${label}`}
      onPress={onPress}
      style={(state) => {
        const h = state as { hovered?: boolean; focused?: boolean };
        return [
          {
            flexDirection: "row" as const,
            alignItems: "baseline" as const,
            gap: 6,
            paddingHorizontal: 12,
            paddingVertical: 6,
            borderRadius: 999,
            borderWidth: 1,
            borderColor: h.hovered ? t.brand : t.line,
            backgroundColor: t.surface,
          },
          h.focused && focusRing(t),
        ];
      }}
    >
      <Text
        style={{
          fontFamily: fonts.display,
          fontSize: 16,
          fontWeight: "600",
          color: t.ink,
        }}
      >
        {value}
      </Text>
      <Text style={{ fontFamily: fonts.body, fontSize: 14, color: t.ink2 }}>
        {label}
      </Text>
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
  const wide = useWindowDimensions().width >= 860;
  const look = categoryLook(t, d.category);
  const formattedDate = formatDisplayDate(d.document_date ?? d.uploaded_at);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={"Open " + d.original_filename}
      onPress={onOpen}
      style={(state) => {
        const h = state as { hovered?: boolean; focused?: boolean };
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
              <Text
                numberOfLines={1}
                style={{ fontFamily: fonts.body, fontSize: 13, color: t.ink2 }}
              >
                {formatDocSubtitle(d.content_type, d.size_bytes)}
              </Text>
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
          <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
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
  const wide = useWindowDimensions().width >= 1180;
  const data = useWorkspaceData();
  const docs = data.documents;
  const ready = data.documentsReady;
  const plus = data.documentsMore ? "+" : "";
  const count = (n: number) =>
    ready ? String(n) + (n === docs.length ? plus : "") : "–";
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
  type Activity = { at: string; icon: IconName; title: string; detail: string };
  const feed: Activity[] = [];
  const now = Date.now();
  for (const d of docs)
    feed.push({
      at: d.uploaded_at,
      icon: "upload",
      title: d.original_filename,
      detail: "Uploaded · " + d.processing_status,
    });
  for (const s of data.summaries)
    feed.push({
      at: s.at,
      icon: "summaries",
      title: "History summary",
      detail: "Opened in this session",
    });
  for (const g of data.grants) {
    const kind = g.sharing_method === "qr_code" ? "QR share" : "Link share";
    feed.push({
      at: g.created_at,
      icon: "share",
      title: kind + " created",
      detail: "Expires " + formatDisplayDate(g.expires_at),
    });
    if (g.revoked_at)
      feed.push({
        at: g.revoked_at,
        icon: "x",
        title: kind + " revoked",
        detail: "Access ended",
      });
    else if (Date.parse(g.expires_at) <= now)
      feed.push({
        at: g.expires_at,
        icon: "clock2",
        title: kind + " expired",
        detail: "Access ended",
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
      <View
        style={{
          flexDirection: "row",
          flexWrap: "wrap",
          alignItems: "flex-end",
          justifyContent: "space-between",
          gap: 16,
        }}
      >
        <View style={{ flex: 1, minWidth: 260, gap: 6 }}>
          <Text
            style={{
              fontFamily: fonts.body,
              fontSize: 13,
              fontWeight: "600",
              color: t.ink3,
              letterSpacing: 0.2,
            }}
          >
            {longDate()}
          </Text>
          <Title>
            {firstName ? `${greeting()}, ${firstName}` : greeting()}
          </Title>
          <View
            style={{
              flexDirection: "row",
              flexWrap: "wrap",
              gap: 8,
              marginTop: 6,
            }}
          >
            <Fact
              value={count(docs.length)}
              label={docs.length === 1 && !data.documentsMore ? "record" : "records"}
              onPress={() => onNavigate("Records")}
            />
            <Fact
              value={count(labs)}
              label={labs === 1 ? "lab report" : "lab reports"}
              onPress={() => onNavigate("Records", { category: "lab_report" })}
            />
            <Fact
              value={count(prescriptions)}
              label={prescriptions === 1 ? "prescription" : "prescriptions"}
              onPress={() =>
                onNavigate("Records", { category: "prescription" })
              }
            />
            <Fact
              value={ready ? String(hospitals) : "–"}
              label={hospitals === 1 ? "hospital or lab" : "hospitals and labs"}
              onPress={() => onNavigate("Records")}
            />
            <Fact
              value={data.grantsReady ? String(activeShares) : "–"}
              label={activeShares === 1 ? "active share" : "active shares"}
              onPress={() => onNavigate("Sharing")}
            />
          </View>
        </View>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
          <Button
            title="Ask your records"
            variant="secondary"
            icon="ask"
            onPress={() => onNavigate("Ask records")}
          />
          <Button
            title="Upload a record"
            icon="upload"
            onPress={() => onNavigate("Upload")}
          />
        </View>
      </View>

      {row(
        <Card>
          <CardHead
            title="Recent reports"
            subtitle="Your newest processed reports. Numeric lab values need structured extraction, which is not available yet."
          />
          {!ready && <Skeleton lines={3} />}
          {ready && !processed.length && (
            <EmptyState title="No processed reports yet">
              Upload a report; once it has been read it appears here.
            </EmptyState>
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
                style={(state) => [
                  {
                    gap: 6,
                    paddingTop: 12,
                    borderTopWidth: 1,
                    borderColor: t.line,
                  },
                  (state as { focused?: boolean }).focused && focusRing(t),
                ]}
              >
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 10,
                    justifyContent: "space-between",
                  }}
                >
                  <Text
                    numberOfLines={1}
                    style={{
                      flex: 1,
                      fontFamily: fonts.body,
                      fontSize: 15,
                      fontWeight: "700",
                      color: t.ink,
                    }}
                  >
                    {d.original_filename}
                  </Text>
                  <RecordBadge category={d.category} />
                </View>
                <BodyText muted>
                  {d.hospital_name} ·{" "}
                  {formatDisplayDate(d.document_date ?? d.uploaded_at)} ·{" "}
                  {d.processing_status}
                </BodyText>
                {!!highlight && <BodyText>{highlight}</BodyText>}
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
            <Icon name="summaries" size={15} color={t.brandText} />
            <Text
              style={{
                fontFamily: fonts.body,
                fontSize: 12,
                fontWeight: "700",
                color: t.brandText,
              }}
            >
              Summary from your records
            </Text>
          </View>
          <CardHead title="Latest history summary" />
          {!summary && (
            <BodyText muted>
              No summary has been opened in this session. Request one from the
              Summaries screen; it is built only from your uploaded reports.
            </BodyText>
          )}
          {!!summary && !summary.data.entries.length && (
            <BodyText muted>
              This summary has no completed source sections yet (status:{" "}
              {summary.data.status ?? "unavailable"}).
            </BodyText>
          )}
          {!!summary &&
            summary.data.entries.slice(0, 3).map((e) => (
              <View key={e.source_document_id} style={{ gap: 6 }}>
                <BodyText>
                  {e.text ?? "Insufficient supported evidence."}
                </BodyText>
                <View style={{ flexDirection: "row" }}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={"Open source record from " + e.date}
                    onPress={() => onOpenRecord(e.source_document_id)}
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 4,
                      paddingHorizontal: 8,
                      paddingVertical: 3,
                      borderRadius: 6,
                      borderWidth: 1,
                      borderColor: t.line,
                      backgroundColor: t.surface2,
                    }}
                  >
                    <Icon name="file" size={12} color={t.ink2} />
                    <Text
                      style={{
                        fontFamily: fonts.body,
                        fontSize: 12,
                        fontWeight: "600",
                        color: t.ink2,
                      }}
                    >
                      {formatDisplayDate(e.date)}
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
            onPress={() => onNavigate("Summaries")}
          />
        </Card>,
      )}

      {row(
        <Card>
          <CardHead
            title="Records overview"
            subtitle="How your uploads are spread across record types."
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
              return (
                <View key={label} style={{ gap: 6 }}>
                  <View
                    style={{
                      flexDirection: "row",
                      justifyContent: "space-between",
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
                      {label}
                    </Text>
                    <Text
                      style={{
                        fontFamily: fonts.body,
                        fontSize: 14,
                        color: t.ink2,
                      }}
                    >
                      {n}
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
                        width: `${Math.round((n / docs.length) * 100)}%`,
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
          {feed.slice(0, 6).map((a, i) => (
            <View
              key={a.at + a.title + i}
              style={{ flexDirection: "row", gap: 12, paddingTop: i ? 10 : 0 }}
            >
              <View
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 10,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: t.surface2,
                }}
              >
                <Icon name={a.icon} size={18} color={t.ink2} />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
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
          ))}
        </Card>,
      )}

      <Card flush>
        <View style={{ padding: 20, paddingBottom: 12 }}>
          <CardHead
            title="Recently added"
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
        {newest.slice(0, 4).map((d, i) => (
          <DocRow
            key={d.id}
            d={d}
            first={i === 0}
            onOpen={() => onOpenRecord(d.id)}
          />
        ))}
      </Card>
    </>
  );
}
