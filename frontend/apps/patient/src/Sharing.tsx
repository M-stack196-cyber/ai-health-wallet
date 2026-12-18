// Sprint 2 "Sharing" screen. Plain words about what a share really does, taken from the sharing backend:
// - Selected records: exactly the records the patient ticks (1 to 20).
// - All records now ("full"): the server lists every record that is available at the moment of creation and fixes that list.
//   Records uploaded later are NOT added. Nothing here says otherwise.
// - Allergies and family history are separate, off by default, and only shared when ticked.
// Share links and QR codes are held in memory on this screen only. They are never logged or stored in the browser.
import { useEffect, useState } from "react";
import { Alert, Pressable, ScrollView, Share, Text, View, useWindowDimensions } from "react-native";
import * as Clipboard from "expo-clipboard";
import { SvgXml } from "react-native-svg";
import {
  InputError,
  grantState,
  searchLoaded,
  type CreatedGrant,
  type Grant,
  type MedicalDocument,
} from "@health-wallet/api";
import {
  BodyText,
  Button,
  Card,
  Choices,
  Detail,
  EmptyState,
  Eyebrow,
  Field,
  PageHeader,
  Pill,
  RecordBadge,
  Skeleton,
} from "./ui";
import { Icon } from "./Icon";
import { focusRing, fonts, radius, touchTarget, useTheme } from "./theme";
import { formatDateTime, formatDisplayDate } from "./format";
import { useWorkspaceData } from "./WorkspaceData";
import type { Context } from "./Workspace";

const COPIED = "Link copied. Keep your clipboard private; expiry and revocation remain enforced by the backend.";
const EXPIRED = "This share has expired. Create a new share.";
const EXPIRY_TEXT: Record<string, string> = { "3600": "1 hour", "86400": "24 hours", "259200": "3 days", "604800": "7 days" };

function confirmAction(title: string, message: string, confirmText: string, action: () => void, destructive = false) {
  Alert.alert(title, message, [
    { text: "Cancel", style: "cancel" },
    { text: confirmText === "Confirm" ? "Confirm" : confirmText, style: destructive ? "destructive" : "default", onPress: action },
  ]);
}

/** A tick box with its own explanation. Reads as a checkbox to assistive technology and has a 44px target. */
function Consent({
  checked,
  onChange,
  title,
  detail,
  disabled,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  title: string;
  detail: string;
  disabled?: boolean;
}) {
  const t = useTheme();
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={title}
      accessibilityHint={detail}
      aria-checked={checked}
      accessibilityState={{ checked, disabled: !!disabled }}
      disabled={disabled}
      onPress={() => onChange(!checked)}
      style={(state) => {
        const h = state as { hovered?: boolean; focused?: boolean };
        return [
          {
            flexDirection: "row" as const,
            alignItems: "flex-start" as const,
            gap: 12,
            minHeight: touchTarget,
            padding: 12,
            borderRadius: radius.md,
            borderWidth: 1,
            borderColor: checked ? t.brand : t.line,
            backgroundColor: checked ? t.brandSoft : h.hovered ? t.surface2 : t.surface,
          },
          h.focused && focusRing(t),
        ];
      }}
    >
      <View
        aria-hidden
        style={{
          width: 24,
          height: 24,
          borderRadius: 6,
          borderWidth: 1.5,
          borderColor: checked ? t.brand : t.lineStrong,
          backgroundColor: checked ? t.brand : t.surface,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {checked && <Icon name="check" size={15} color={t.brandInk} />}
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text style={{ fontFamily: fonts.body, fontSize: 15, fontWeight: "600", color: t.ink }}>{title}</Text>
        <Text style={{ fontFamily: fonts.body, fontSize: 13, lineHeight: 19, color: t.ink2 }}>{detail}</Text>
      </View>
    </Pressable>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: t.brandSoft, alignItems: "center", justifyContent: "center" }}>
          <Text aria-hidden style={{ fontFamily: fonts.mono, fontSize: 13, fontWeight: "700", color: t.brandText }}>{n}</Text>
        </View>
        <Text accessibilityRole="header" style={{ fontFamily: fonts.display, fontSize: 17, fontWeight: "700", color: t.ink }}>
          {title}
        </Text>
      </View>
      {children}
    </View>
  );
}

const grantTitle = (g: Grant) => (g.label?.trim() ? g.label.trim() : g.sharing_method === "qr_code" ? "QR share" : "Online link");
/** A name that tells two shares apart: the note (if any) and the exact time it was created. */
const grantRef = (g: Grant) => `${g.label?.trim() ? g.label.trim() + ", " : ""}created ${formatDateTime(g.created_at)}`;

export function SharingPanelV2({ api, run, busy, live }: Context) {
  const t = useTheme();
  const wide = useWindowDimensions().width >= 1180;
  const data = useWorkspaceData();
  const [records, setRecords] = useState<MedicalDocument[]>([]),
    [loaded, setLoaded] = useState(false),
    [selected, setSelected] = useState<string[]>([]),
    [grants, setGrants] = useState<Grant[]>([]),
    [created, setCreated] = useState<CreatedGrant>(),
    [shareUrls, setShareUrls] = useState<Record<string, string>>({}),
    [scope, setScope] = useState("restricted"),
    [allergies, setAllergies] = useState(false),
    [family, setFamily] = useState(false),
    [method, setMethod] = useState("unique_link"),
    [expiry, setExpiry] = useState("86400"),
    [recipientNote, setRecipientNote] = useState(""),
    [filter, setFilter] = useState(""),
    [more, setMore] = useState(false),
    [now, setNow] = useState(Date.now());
  async function load() {
    setSelected([]);
    setCreated(undefined);
    const [r, g] = await Promise.all([api.records({ limit: 100 }), api.grants()]);
    if (live()) {
      setRecords(r.documents);
      setMore(r.pagination.has_more);
      setGrants(g.grants);
      setLoaded(true);
    }
  }
  useEffect(() => {
    void run(load);
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (created && grantState(created.grant, now) !== "Active") setCreated(undefined);
  }, [created, now]);

  const full = scope === "full";
  const over = selected.length > 20;
  const visible = searchLoaded(records, filter);
  const active = grants.filter((g) => grantState(g, now) === "Active");
  const ended = grants.filter((g) => grantState(g, now) !== "Active");
  const ready = full ? records.length > 0 : selected.length > 0 && !over;
  const clinical = [allergies && "allergies", family && "family history"].filter(Boolean) as string[];

  const create = () => {
    setCreated(undefined);
    void run(async () => {
      const expiryNum = Number(expiry);
      const labelTrim = recipientNote.trim();
      const extra = {
        ...(expiryNum !== 86400 ? { expires_in_seconds: expiryNum } : {}),
        ...(labelTrim ? { label: labelTrim } : {}),
        ...(allergies ? { include_allergies: true } : {}),
        ...(family ? { include_family_history: true } : {}),
      };
      const kind = method as "qr_code" | "unique_link";
      const grant = await (full
        ? api.shareFull(kind, extra)
        : Object.keys(extra).length
          ? api.share([...selected], kind, extra)
          : api.share([...selected], kind));
      if (live()) {
        setCreated(grant);
        setShareUrls((prev) => ({ ...prev, [grant.grant.id]: grant.share_url }));
        setSelected([]);
        setRecipientNote("");
        setGrants((await api.grants()).grants);
        data.refresh();
      }
    });
  };
  const pressCreate = () => {
    if (!full) return create();
    confirmAction(
      "Share all your records?",
      `Everyone with this ${method === "qr_code" ? "QR code" : "link"} will be able to open every record you have right now, for ${EXPIRY_TEXT[expiry]}. Records you upload later are not included. You can end access at any time.`,
      "Share all records",
      create,
    );
  };
  const copy = (url: string, g: Grant) =>
    void run(async () => {
      if (grantState(g) !== "Active") {
        setCreated(undefined);
        throw new InputError(EXPIRED);
      }
      if (!(await Clipboard.setStringAsync(url))) throw new InputError("The link could not be copied on this device.");
    }, COPIED);

  const summaryLine = [
    full ? "All records available now" : `${selected.length} selected ${selected.length === 1 ? "record" : "records"}`,
    method === "qr_code" ? "QR code" : "Link",
    `Ends after ${EXPIRY_TEXT[expiry]}`,
    clinical.length ? `Also shares: ${clinical.join(" and ")}` : "Allergies and family history not shared",
  ].join(" · ");

  return (
    <>
      <PageHeader
        title="Sharing"
        subtitle="Give a doctor or family member access to the records you choose. You can end access at any time."
      />
      <View style={{ flexDirection: wide ? "row" : "column", gap: 16, alignItems: "flex-start" }}>
        <View style={{ flex: wide ? 1.25 : undefined, width: wide ? undefined : "100%", minWidth: 0 }}>
          <Card>
            <Eyebrow>NEW SHARE</Eyebrow>
            <Text accessibilityRole="header" style={{ fontFamily: fonts.display, fontSize: 20, fontWeight: "700", color: t.ink, marginTop: -4 }}>
              Choose exactly what to share
            </Text>
            <BodyText muted>Nothing is shared until you create a share. Nothing is selected by default.</BodyText>

            <Step n={1} title="Which records">
              <Choices
                label="Records to include"
                variant="segmented"
                value={scope}
                values={{ restricted: "Selected records", full: "All records now" }}
                onChange={(v) => {
                  setCreated(undefined);
                  setScope(v);
                }}
              />
              {full ? (
                <View style={{ gap: 8, padding: 14, borderRadius: radius.md, backgroundColor: t.highSoft, borderWidth: 1, borderColor: t.line }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <Icon name="alertCircle" size={18} color={t.high} />
                    <Text style={{ fontFamily: fonts.body, fontSize: 14.5, fontWeight: "700", color: t.ink }}>Broad access: every record you have now</Text>
                  </View>
                  <BodyText>
                    When you create the share, the server takes every record you can share at that moment and fixes that list for this share. Up to 500 records are allowed.
                  </BodyText>
                  <BodyText>Records you upload after that are not added. Create a new share to include them.</BodyText>
                  <BodyText muted>If you want to limit what a doctor sees, choose Selected records instead.</BodyText>
                </View>
              ) : (
                <>
                  <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" }}>
                    <Text style={{ fontFamily: fonts.body, fontSize: 14, fontWeight: "700", color: t.ink }}>Records</Text>
                    <Text style={{ fontFamily: fonts.body, fontSize: 13, fontWeight: "600", color: over ? t.danger : t.ink2 }}>
                      {selected.length} selected of 20 max
                    </Text>
                  </View>
                  <Field label="Filter records" hideLabel placeholder="Filter records" leadingIcon="search" value={filter} onChange={setFilter} />
                  {!records.length && busy && <Skeleton lines={4} />}
                  {!records.length && !busy && <EmptyState>No available records to share.</EmptyState>}
                  {!!records.length && (
                    <ScrollView nestedScrollEnabled style={{ maxHeight: 380, borderWidth: 1, borderColor: t.line, borderRadius: radius.md }}>
                      {visible.map((d, i) => {
                        const on = selected.includes(d.id);
                        return (
                          <Pressable
                            key={d.id}
                            accessibilityRole="button"
                            accessibilityLabel={`${on ? "✓ " : ""}${d.original_filename}`}
                            accessibilityState={{ selected: on, disabled: busy }}
                            disabled={busy}
                            onPress={() => {
                              setCreated(undefined);
                              setSelected((ids) => (ids.includes(d.id) ? ids.filter((x) => x !== d.id) : [...ids, d.id]));
                            }}
                            style={(state) => {
                              const h = state as { hovered?: boolean; focused?: boolean };
                              return [
                                {
                                  flexDirection: "row" as const,
                                  alignItems: "center" as const,
                                  gap: 12,
                                  minHeight: 56,
                                  padding: 12,
                                  borderTopWidth: i ? 1 : 0,
                                  borderColor: t.line,
                                  backgroundColor: on ? t.brandSoft : h.hovered ? t.surface2 : "transparent",
                                },
                                h.focused && focusRing(t, -3),
                              ];
                            }}
                          >
                            <View
                              aria-hidden
                              style={{
                                width: 22,
                                height: 22,
                                borderRadius: 6,
                                borderWidth: 1.5,
                                borderColor: on ? t.brand : t.lineStrong,
                                backgroundColor: on ? t.brand : t.surface,
                                alignItems: "center",
                                justifyContent: "center",
                              }}
                            >
                              {on && <Icon name="check" size={14} color={t.brandInk} />}
                            </View>
                            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                              <Text numberOfLines={1} style={{ fontFamily: fonts.body, fontSize: 15, fontWeight: "600", color: t.ink }}>
                                {d.original_filename}
                              </Text>
                              <Text numberOfLines={1} style={{ fontFamily: fonts.body, fontSize: 13, color: t.ink2 }}>
                                {d.hospital_name} · {formatDisplayDate(d.document_date ?? d.uploaded_at)}
                              </Text>
                            </View>
                            <RecordBadge category={d.category} />
                          </Pressable>
                        );
                      })}
                      {!visible.length && <EmptyState>No loaded records match this filter.</EmptyState>}
                    </ScrollView>
                  )}
                  {more && (
                    <View style={{ flexDirection: "row" }}>
                      <Button
                        title="Load more selectable records"
                        secondary
                        disabled={busy}
                        onPress={() =>
                          void run(async () => {
                            const r = await api.records({ limit: 100, offset: records.length });
                            setRecords([...records, ...r.documents]);
                            setMore(r.pagination.has_more);
                          })
                        }
                      />
                    </View>
                  )}
                </>
              )}
              <Text style={{ position: "absolute", width: 1, height: 1, opacity: 0, overflow: "hidden" }}>
                {selected.length} records selected (maximum 20)
              </Text>
            </Step>

            <Step n={2} title="Clinical profile (separate choice)">
              <BodyText muted>
                These are details you typed into your profile yourself. They are not checked by a doctor. They are never part of a share unless you tick them here.
              </BodyText>
              <Consent
                checked={allergies}
                onChange={setAllergies}
                title="Include my allergies"
                detail="The person with the link can read the allergies listed in your profile for as long as the share lasts."
              />
              <Consent
                checked={family}
                onChange={setFamily}
                title="Include my family history"
                detail="The person with the link can read the family history listed in your profile for as long as the share lasts."
              />
            </Step>

            <Step n={3} title="How and for how long">
              <Choices
                label="Share as"
                variant="segmented"
                value={method}
                values={{ unique_link: "Link", qr_code: "QR code" }}
                icons={{ unique_link: "link", qr_code: "qr" }}
                onChange={setMethod}
              />
              <Choices
                label="Expires after"
                variant="segmented"
                value={expiry}
                values={EXPIRY_TEXT}
                onChange={setExpiry}
              />
              <BodyText muted>Access ends automatically at that time. The shortest is 1 hour and the longest is 7 days.</BodyText>
              <Field
                label="Who is this for? (optional)"
                placeholder="e.g. Dr. Sana Malik, cardiology visit"
                value={recipientNote}
                maxLength={120}
                onChange={setRecipientNote}
              />
            </Step>

            <Step n={4} title="Review and create">
              <View accessibilityLabel={`Share summary: ${summaryLine}`} style={{ padding: 14, borderRadius: radius.md, backgroundColor: t.surface2, borderWidth: 1, borderColor: t.line, gap: 4 }}>
                <Text style={{ fontFamily: fonts.body, fontSize: 14, fontWeight: "700", color: t.ink }}>This share will give access to</Text>
                <BodyText>{summaryLine}</BodyText>
                <BodyText muted>Anyone who has the {method === "qr_code" ? "QR code" : "link"} can use it until it expires or you revoke it.</BodyText>
              </View>
              <View style={{ gap: 12 }}>
                <Button
                  title="Clear selection"
                  variant="ghost"
                  disabled={busy || !selected.length}
                  onPress={() => {
                    setCreated(undefined);
                    setSelected([]);
                  }}
                />
                <Button
                  title={full ? "Create full-access share" : "Create selected-record share"}
                  icon="share"
                  disabled={busy || !ready}
                  onPress={pressCreate}
                />
              </View>
            </Step>
          </Card>
        </View>
        <View style={{ flex: wide ? 1 : undefined, width: wide ? undefined : "100%", minWidth: 0, gap: 16 }}>
          {created && (
            <Card edge={t.brand}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Icon name="checkCircle" size={18} color={t.ok} />
                <BodyText>Share created · expires {formatDisplayDate(created.grant.expires_at)}</BodyText>
              </View>
              {created.qr_svg && (
                // A QR code is always drawn on white, even in dark mode, so cameras can read it.
                <View style={{ alignSelf: "flex-start", padding: 12, borderRadius: radius.md, backgroundColor: "#FFFFFF" }}>
                  <SvgXml xml={created.qr_svg} width={200} height={200} accessibilityLabel="Backend-generated selected-record share QR code" />
                </View>
              )}
              <Detail label="Link" value={created.share_url} mono />
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
                <Button
                  title="Copy link" accessibilityLabel="Copy link for the share you just created"
                  secondary
                  icon="copy"
                  disabled={busy}
                  onPress={() => copy(created.share_url, created.grant)}
                />
                <Button
                  title="Share link" accessibilityLabel="Share link for the share you just created"
                  secondary
                  onPress={() =>
                    void run(async () => {
                      if (grantState(created.grant) !== "Active") {
                        setCreated(undefined);
                        throw new InputError(EXPIRED);
                      }
                      await Share.share({ message: created.share_url });
                    })
                  }
                />
              </View>
              <BodyText muted>
                The link is held only on this screen until you copy or share it. Once you leave, it cannot be shown again; create a new share if you need one. Copies outside this app are not under its control.
              </BodyText>
            </Card>
          )}
          <Card flush>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, paddingHorizontal: 20, paddingVertical: 14 }}>
              <Text accessibilityRole="header" style={{ fontFamily: fonts.display, fontSize: 18, fontWeight: "600", color: t.ink }}>
                Your shares
              </Text>
              <Pill tone={active.length ? "ok" : "muted"}>
                {active.length === 1 ? "1 active share" : `${active.length} active`}
              </Pill>
            </View>
            {!loaded && busy && (
              <View style={{ padding: 20 }}>
                <Skeleton lines={3} />
              </View>
            )}
            {[...active, ...ended].map((g) => {
              const state = grantState(g, now);
              const url = shareUrls[g.id];
              const isFull = g.mode === "full";
              return (
                <View key={g.id} style={{ gap: 10, padding: 20, borderTopWidth: 1, borderColor: t.line, opacity: state === "Active" ? 1 : 0.85 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                    <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                      <Text numberOfLines={1} style={{ fontFamily: fonts.body, fontSize: 15, fontWeight: "700", color: t.ink }}>{grantTitle(g)}</Text>
                      <Text style={{ fontFamily: fonts.body, fontSize: 12.5, color: t.ink2 }}>
                        {g.sharing_method === "qr_code" ? "QR code" : "Link"}
                        {typeof g.document_count === "number" ? ` · ${g.document_count} ${g.document_count === 1 ? "record" : "records"}` : ""}
                        {typeof g.view_count === "number" ? ` · ${g.view_count} ${g.view_count === 1 ? "view" : "views"}` : ""}
                      </Text>
                    </View>
                    <Pill tone={state === "Active" ? "ok" : state === "Revoked" ? "danger" : "muted"} icon={state === "Active" ? "checkCircle" : state === "Revoked" ? "ban" : "clock"}>
                      {state}
                    </Pill>
                  </View>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                    {isFull && <Pill tone="high">All records at creation</Pill>}
                    {g.mode === "restricted" && <Pill tone="brand">Selected records</Pill>}
                    {g.include_allergies && <Pill tone="brand">Allergies shared</Pill>}
                    {g.include_family_history && <Pill tone="brand">Family history shared</Pill>}
                  </View>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                    <Icon name="calendar" size={14} color={t.ink3} />
                    <BodyText muted>
                      Created {formatDateTime(g.created_at)} ·{" "}
                      {state === "Revoked" && g.revoked_at
                        ? `Revoked ${formatDateTime(g.revoked_at)}`
                        : state === "Expired"
                          ? `Expired ${formatDateTime(g.expires_at)}`
                          : `Expires ${formatDateTime(g.expires_at)}`}
                    </BodyText>
                  </View>
                  {state !== "Active" && (
                    <BodyText muted>
                      {state === "Revoked" ? "This share was ended by you. The link and QR code no longer open anything." : "This share ran out of time. The link and QR code no longer open anything."}
                    </BodyText>
                  )}
                  {state === "Active" && (
                    <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
                      {!!url && (
                        <Button title="Copy link" accessibilityLabel={`Copy link for share ${grantRef(g)}`} variant="secondary" icon="copy" disabled={busy} onPress={() => copy(url, g)} />
                      )}
                      <Button
                        title="Revoke share"
                        accessibilityLabel={`Revoke share ${grantRef(g)}`}
                        variant="dangerGhost"
                        disabled={busy}
                        onPress={() =>
                          confirmAction(
                            "Revoke this share?",
                            "The doctor will lose access on the next request. Files already exported cannot be recalled.",
                            "Confirm",
                            () =>
                              void run(async () => {
                                await api.revoke(g.id);
                                setCreated((prev) => (prev?.grant.id === g.id ? undefined : prev));
                                setShareUrls((prev) => {
                                  const next = { ...prev };
                                  delete next[g.id];
                                  return next;
                                });
                                setGrants((await api.grants()).grants);
                                data.refresh();
                              }, "Share revoked."),
                            true,
                          )
                        }
                      />
                    </View>
                  )}
                  {state === "Active" && !url && (
                    <BodyText muted>The link for this share is not kept after you leave the page. Revoke it and create a new one if you need the link again.</BodyText>
                  )}
                </View>
              );
            })}
            {!grants.length && !busy && <EmptyState>No sharing grants yet.</EmptyState>}
          </Card>
          <Card>
            <Text accessibilityRole="header" style={{ fontFamily: fonts.body, fontSize: 16, fontWeight: "700", color: t.ink }}>
              What the person you share with can do
            </Text>
            <BodyText muted>They can open the records in the share until it expires or you revoke it. They cannot change your records. This screen does not show when or whether a doctor opened a share, other than the view count the server reports.</BodyText>
          </Card>
        </View>
      </View>
    </>
  );
}
