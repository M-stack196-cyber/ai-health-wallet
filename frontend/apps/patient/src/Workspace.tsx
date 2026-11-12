import React, { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Alert,
  Platform,
  Pressable,
  ScrollView,
  Share,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import * as Clipboard from "expo-clipboard";
import * as DocumentPicker from "expo-document-picker";
import { File } from "expo-file-system";
import { SvgXml } from "react-native-svg";
import {
  PatientSession,
  patientApi,
  ApiError,
  categories,
  DELETION_CONFIRMATION,
  medicalNotice,
  safeMessage,
  InputError,
  validateFile,
  searchLoaded,
  grantState,
  type Profile,
  type Guardian,
  type DeletionRequestResult,
  type MedicalDocument,
  type Category,
  type Processing,
  type Summary,
  type History,
  type Timeline,
  type TimelineEntry,
  type RagResult,
  type Grant,
  type CreatedGrant,
} from "@health-wallet/api";
import { presentOriginal, pickedForm } from "./platform";
import { normalizeDate, checkDate } from "./dates";
import {
  Button,
  Card,
  Field,
  BodyText,
  Eyebrow,
  Notice,
  Choices,
  Detail,
  EmptyState,
  Pill,
  Section,
  SideSheet,
  Skeleton,
  Title,
  useStyles,
} from "./ui";
import { Icon } from "./Icon";
import { focusRing, fonts, radius, useTheme } from "./theme";
import { AppShell, type NavGroup, type NavItem } from "./Shell";
// Screen names are unchanged; they only gained an icon and a group for the new navigation.
const navRecords: NavItem = {
  key: "Records",
  label: "Records",
  icon: "records",
};
const navUpload: NavItem = { key: "Upload", label: "Upload", icon: "upload" };
const navTimeline: NavItem = {
  key: "Timeline",
  label: "Timeline",
  icon: "timeline",
};
const navSummaries: NavItem = {
  key: "Summaries",
  label: "Summaries",
  icon: "summaries",
};
const navAsk: NavItem = {
  key: "Ask records",
  label: "Ask records",
  icon: "ask",
};
const navSharing: NavItem = { key: "Sharing", label: "Sharing", icon: "share" };
const navProfile: NavItem = {
  key: "Profile",
  label: "Profile",
  icon: "profile",
};
const navGroups: NavGroup[] = [
  { label: "Library", items: [navRecords, navUpload, navTimeline] },
  { label: "Insights", items: [navSummaries, navAsk] },
  { label: "Sharing & account", items: [navSharing, navProfile] },
];
// Phone tab bar: the five most used screens. Summaries and Sharing stay one tap away in the menu.
const navTabs: NavItem[] = [
  navRecords,
  navUpload,
  navTimeline,
  navAsk,
  navProfile,
];
export function PatientWorkspace({ session }: { session: PatientSession }) {
  const [tab, setTab] = useState("Records");
  const [notice, setNotice] = useState("");
  return (
    <AppShell
      groups={navGroups}
      tabs={navTabs}
      active={tab}
      onSelect={(key) => {
        setNotice("");
        setTab(key);
      }}
      onLogout={() =>
        void session.logout().catch(() => {
          session.clear();
        })
      }
    >
      <Title>{tab}</Title>
      <Notice message={notice} />
      <Panel key={tab} session={session}>
        {(context) =>
          tab === "Profile" ? (
            <ProfilePanel {...context} />
          ) : tab === "Upload" ? (
            <UploadPanel
              {...context}
              onUploaded={() => {
                setTab("Records");
                setNotice(
                  "Original uploaded. Extraction and AI completion are separate.",
                );
              }}
            />
          ) : tab === "Records" ? (
            <RecordsPanel {...context} />
          ) : tab === "Timeline" ? (
            <TimelinePanel {...context} />
          ) : tab === "Summaries" ? (
            <HistoryPanel {...context} />
          ) : tab === "Ask records" ? (
            <RagPanel {...context} />
          ) : (
            <SharingPanel {...context} />
          )
        }
      </Panel>
      <BodyText muted>{medicalNotice}</BodyText>
    </AppShell>
  );
}
type Context = {
  api: ReturnType<typeof patientApi>;
  session: PatientSession;
  run: (fn: () => Promise<void>, success?: string) => Promise<void>;
  busy: boolean;
  /** The latest result or error message of the panel. Optional so older callers and tests need not pass it. */
  message?: string;
  setMessage: (s: string) => void;
  live: () => boolean;
};
// Picked files are copied to a cache folder on native only; on web there is nothing on disk to delete.
function discardPicked(uri: string) {
  if (Platform.OS === "web") {
    // Release the browser's temporary blob: URL for the picked file.
    if (uri.startsWith("blob:")) URL.revokeObjectURL(uri);
    return;
  }
  const f = new File(uri);
  if (f.exists) f.delete();
}
function Panel({
  session,
  children,
}: {
  session: PatientSession;
  children: (context: Context) => ReactNode;
}) {
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState(""),
    [reset, setReset] = useState(0);
  const mounted = useRef(true),
    lock = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  async function run(fn: () => Promise<void>, success = "") {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setMessage("");
    try {
      await fn();
      if (mounted.current) setMessage(success);
    } catch (e) {
      if (mounted.current) {
        if (e instanceof ApiError && e.status === 404) setReset((v) => v + 1);
        setMessage(safeMessage(e));
      }
    } finally {
      lock.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  return (
    <>
      <Notice message={message} busy={busy} />
      <View key={reset} style={{ gap: 16 }}>
        {children({
          api: patientApi(session),
          session,
          run,
          busy,
          message,
          setMessage,
          live: () => mounted.current && session.authorized,
        })}
      </View>
    </>
  );
}
// Colour of the small status label for a document's processing state. The words themselves always carry the meaning.
const statusTone = (status: string) =>
  status === "completed" ? "ok" : status === "failed" ? "danger" : "muted";
function confirm(title: string, message: string, action: () => void) {
  Alert.alert(title, message, [
    { text: "Cancel", style: "cancel" },
    { text: "Confirm", style: "destructive", onPress: action },
  ]);
}
export function ProfilePanel({ api, run, busy, session }: Context) {
  const [profile, setProfile] = useState<Profile>(),
    [guardian, setGuardian] = useState<Guardian>(),
    [name, setName] = useState(""),
    [dob, setDob] = useState(""),
    [dobError, setDobError] = useState(""),
    [phone, setPhone] = useState(""),
    [sex, setSex] = useState(""),
    [guardianEmail, setGuardianEmail] = useState("");
  const loadGuardian = async () => setGuardian((await api.guardian()).guardian);
  useEffect(() => {
    void run(async () => {
      const p = (await api.profile()).patient;
      setProfile(p);
      setName(p.full_name);
      setDob(p.date_of_birth ?? "");
      setPhone(p.phone_number ?? "");
      setSex(p.sex_gender ?? "");
      await loadGuardian();
    });
  }, []);
  const t = useTheme();
  const wide = useWindowDimensions().width >= 1180;
  const initials = (profile?.full_name ?? "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join("");
  const guardianOpen =
    !!guardian && ["PENDING", "ACTIVE"].includes(guardian.status);
  const guardianTone =
    guardian?.status === "ACTIVE"
      ? "ok"
      : guardian?.status === "PENDING"
        ? "high"
        : guardian?.status === "REVOKED" || guardian?.status === "EXPIRED"
          ? "danger"
          : "muted";
  return (
    <View
      style={{
        flexDirection: wide ? "row" : "column",
        gap: 16,
        alignItems: "flex-start",
      }}
    >
      <View
        style={{
          flex: wide ? 1 : undefined,
          width: wide ? undefined : "100%",
          minWidth: 0,
        }}
      >
        <Card>
          <Eyebrow>YOUR PROFILE</Eyebrow>
          {profile && (
            <View
              style={{ flexDirection: "row", alignItems: "center", gap: 14 }}
            >
              <View
                style={{
                  width: 56,
                  height: 56,
                  borderRadius: 28,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: t.brandSoft,
                }}
              >
                <Text
                  style={{
                    fontFamily: fonts.display,
                    fontSize: 20,
                    fontWeight: "600",
                    color: t.brandText,
                  }}
                >
                  {initials}
                </Text>
              </View>
              <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                <Text
                  numberOfLines={1}
                  style={{
                    fontFamily: fonts.display,
                    fontSize: 20,
                    fontWeight: "600",
                    color: t.ink,
                  }}
                >
                  {profile.full_name}
                </Text>
                <BodyText muted>
                  {profile.email} · email cannot be edited here
                </BodyText>
              </View>
            </View>
          )}
          <Field label="Full name" value={name} onChange={setName} />
          <Field
            label="Date of birth (e.g. 2026-11-09 or 9/11/2026)"
            value={dob}
            onChange={(v) => {
              setDob(v);
              setDobError("");
            }}
            error={dobError}
          />
          <Field
            label="Phone (optional)"
            value={phone}
            onChange={setPhone}
            keyboard="phone-pad"
          />
          <Choices
            label="Sex / gender"
            variant="segmented"
            value={sex}
            values={{
              "": "Not provided",
              female: "Female",
              male: "Male",
              other: "Other",
              prefer_not_to_say: "Prefer not to say",
            }}
            onChange={setSex}
          />
          <View style={{ flexDirection: "row" }}>
            <Button
              title="Save profile"
              disabled={busy || !profile}
              onPress={() => {
                const birth = checkDate(dob, "birth");
                setDobError(birth.error);
                if (birth.error) return;
                void run(async () => {
                  setProfile(
                    (
                      await api.updateProfile({
                        full_name: name,
                        date_of_birth: birth.value || null,
                        phone_number: phone || null,
                        sex_gender: sex || null,
                      })
                    ).patient,
                  );
                }, "Profile updated.");
              }}
            />
          </View>
        </Card>
      </View>
      <View
        style={{
          flex: wide ? 1 : undefined,
          width: wide ? undefined : "100%",
          minWidth: 0,
          gap: 16,
        }}
      >
        <Card>
          <Eyebrow>GUARDIAN</Eyebrow>
          <View
            style={{
              flexDirection: "row",
              flexWrap: "wrap",
              alignItems: "center",
              gap: 10,
            }}
          >
            <Pill tone={guardianTone}>
              {"Status: " + (guardian?.status ?? "Loading")}
            </Pill>
            {!!guardian?.email && <BodyText>{guardian.email}</BodyText>}
          </View>
          <BodyText muted>
            Replacement requires new consent. Guardian medical notifications
            remain separately gated.
          </BodyText>
          <Field
            label="Guardian email"
            value={guardianEmail}
            onChange={setGuardianEmail}
            keyboard="email-address"
          />
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
            <Button
              title={guardianOpen ? "Replace guardian" : "Add guardian"}
              disabled={busy || !guardian || !guardianEmail}
              onPress={() => {
                const replacement = guardianOpen;
                const perform = () =>
                  void run(async () => {
                    await api.setGuardian(guardianEmail, replacement);
                    setGuardianEmail("");
                    await loadGuardian();
                  }, "Guardian invitation pending acceptance.");
                if (replacement)
                  confirm(
                    "Replace guardian?",
                    "The previous guardian loses access immediately. New acceptance is required.",
                    perform,
                  );
                else perform();
              }}
            />
            {guardian?.status === "PENDING" && (
              <Button
                title="Resend guardian invitation"
                disabled={busy}
                secondary
                onPress={() =>
                  void run(async () => {
                    await api.resendGuardian();
                    await loadGuardian();
                  }, "Invitation resend requested. Wait before requesting another.")
                }
              />
            )}
            {guardianOpen && (
              <Button
                title="Remove guardian"
                disabled={busy}
                variant="dangerGhost"
                onPress={() =>
                  confirm(
                    "Remove guardian?",
                    "Their current consent will be revoked.",
                    () =>
                      void run(async () => {
                        await api.removeGuardian();
                        await loadGuardian();
                      }, "Guardian removed."),
                  )
                }
              />
            )}
            <Button
              title="Refresh guardian status"
              disabled={busy}
              variant="ghost"
              onPress={() => void run(loadGuardian)}
            />
          </View>
        </Card>
        <Card>
          <Eyebrow>SESSION</Eyebrow>
          <BodyText muted>Sign out of Health Wallet on this device.</BodyText>
          <View style={{ flexDirection: "row" }}>
            <Button
              title="Log out"
              secondary
              disabled={busy}
              onPress={() =>
                void session.logout().catch(() => {
                  session.clear();
                })
              }
            />
          </View>
        </Card>
        <DeletionRequestCard
          api={api}
          session={session}
          run={run}
          busy={busy}
        />
      </View>
    </View>
  );
}
function DeletionRequestCard({
  api,
  session,
  run,
  busy,
}: Pick<Context, "api" | "session" | "run" | "busy">) {
  const t = useTheme();
  const [open, setOpen] = useState(false),
    [password, setPassword] = useState(""),
    [confirmation, setConfirmation] = useState(""),
    [result, setResult] = useState<DeletionRequestResult>();
  // A soft red edge marks this as the serious part of the page.
  const dangerEdge = t.danger + "59";
  if (result)
    return (
      <Card edge={dangerEdge}>
        <Eyebrow>DELETION REQUESTED</Eyebrow>
        <View style={{ flexDirection: "row" }}>
          <Pill
            tone={
              result.deletion_request.state === "blocked_legal_hold"
                ? "danger"
                : "high"
            }
          >
            {result.deletion_request.state.replaceAll("_", " ")}
          </Pill>
        </View>
        <BodyText>
          Your request was received. Access to this account has ended: every
          sign-in, doctor share and guardian link was stopped.
        </BodyText>
        <BodyText muted>
          Nothing has been permanently deleted yet. The rules for how long data
          is kept and when it is erased are still waiting for a legal decision.
          {result.deletion_request.state === "blocked_legal_hold"
            ? " A legal hold is active, so deletion stays blocked until it is released."
            : ""}
        </BodyText>
        <View style={{ flexDirection: "row" }}>
          <Button
            title="Sign out"
            onPress={() =>
              void session.logout().catch(() => {
                session.clear();
              })
            }
          />
        </View>
      </Card>
    );
  const ready = password.length > 0 && confirmation === DELETION_CONFIRMATION;
  return (
    <Card edge={dangerEdge}>
      <Eyebrow>PRIVACY & ACCOUNT</Eyebrow>
      <BodyText>Request account deletion</BodyText>
      <BodyText muted>
        If you continue, your access ends right away: you are signed out
        everywhere, doctor shares stop and your guardian link is removed. You
        cannot undo this from the app. Nothing is permanently deleted yet,
        because the deletion and retention rules are still waiting for a legal
        decision. Individual document access can be removed from the record
        library.
      </BodyText>
      {!open ? (
        <View style={{ flexDirection: "row" }}>
          <Button
            title="Start deletion request"
            variant="dangerGhost"
            disabled={busy}
            onPress={() => setOpen(true)}
          />
        </View>
      ) : (
        <>
          <Field
            label="Current password"
            value={password}
            onChange={setPassword}
            secret
          />
          <Field
            label={"Type " + DELETION_CONFIRMATION + " to confirm"}
            value={confirmation}
            onChange={setConfirmation}
          />
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
            <Button
              title="Submit deletion request"
              variant="danger"
              disabled={busy || !ready}
              onPress={() =>
                confirm(
                  "Request account deletion?",
                  "Your access ends immediately. This cannot be undone from the app.",
                  () =>
                    void run(async () => {
                      try {
                        setResult(
                          await api.requestAccountDeletion(
                            password,
                            confirmation,
                          ),
                        );
                      } finally {
                        setPassword("");
                      }
                    }),
                )
              }
            />
            <Button
              title="Cancel"
              variant="ghost"
              disabled={busy}
              onPress={() => {
                setOpen(false);
                setPassword("");
                setConfirmation("");
              }}
            />
          </View>
        </>
      )}
    </Card>
  );
}
export function UploadPanel({
  api,
  run,
  busy,
  live,
  onUploaded,
}: Context & { onUploaded: () => void }) {
  const [asset, setAsset] = useState<DocumentPicker.DocumentPickerAsset>(),
    [category, setCategory] = useState<Category>("lab_report"),
    [hospital, setHospital] = useState(""),
    [date, setDate] = useState(""),
    [dateError, setDateError] = useState("");
  async function pick() {
    const result = await DocumentPicker.getDocumentAsync({
      type: ["application/pdf", "image/jpeg", "image/png"],
      copyToCacheDirectory: true,
      multiple: false,
    });
    if (result.canceled) return;
    const next = result.assets[0];
    if (!live()) {
      discardPicked(next.uri);
      return;
    }
    try {
      validateFile(next.name, next.mimeType ?? "");
      if (asset) discardPicked(asset.uri);
      setAsset(next);
    } catch (e) {
      discardPicked(next.uri);
      throw e;
    }
  }
  const assetRef = useRef(asset);
  assetRef.current = asset;
  useEffect(
    () => () => {
      if (assetRef.current) discardPicked(assetRef.current.uri);
    },
    [],
  );
  async function upload() {
    if (!asset) throw new InputError("Choose a file first.");
    validateFile(asset.name, asset.mimeType ?? "");
    if (!hospital.trim()) throw new InputError("Enter the hospital name.");
    // Checked before sending; the message is shown under the date field, not in the banner.
    const checked = checkDate(date, "document");
    setDateError(checked.error);
    if (checked.error) return;
    await api.upload(
      await pickedForm(asset, {
        category,
        hospital_name: hospital.trim(),
        ...(checked.value ? { document_date: checked.value } : {}),
      }),
    );
    if (live()) onUploaded();
  }
  const t = useTheme();
  const wide = useWindowDimensions().width >= 1180;
  const steps: [string, string][] = [
    [
      "Upload",
      "The server checks size, format, signature and integrity before it confirms.",
    ],
    [
      "Extraction",
      "Reading the text from the file is a separate step and finishes later.",
    ],
    [
      "Summary and questions",
      "These use the extracted text, so they work once extraction is ready.",
    ],
  ];
  return (
    <View
      style={{
        flexDirection: wide ? "row" : "column",
        gap: 16,
        alignItems: "flex-start",
      }}
    >
      <View
        style={{
          flex: wide ? 1.6 : undefined,
          width: wide ? undefined : "100%",
        }}
      >
        <Card>
          <BodyText muted>
            Your original is preserved privately. The server validates size,
            format, signature and integrity.
          </BodyText>
          {/* File selection area. It opens the same file picker as before; nothing is dragged or sent from here. */}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              asset ? "Choose a different file" : "Choose PDF, JPG, JPEG or PNG"
            }
            accessibilityState={{ disabled: busy }}
            disabled={busy}
            onPress={() => void run(pick)}
            style={(state) => {
              const h = state as { hovered?: boolean; focused?: boolean };
              return [
                {
                  alignItems: "center" as const,
                  gap: 8,
                  paddingVertical: 32,
                  paddingHorizontal: 20,
                  borderWidth: 2,
                  borderStyle: "dashed" as const,
                  borderRadius: radius.lg,
                  borderColor: h.hovered ? t.brand : t.lineStrong,
                  backgroundColor: h.hovered ? t.brandSoft : t.surface2,
                },
                h.focused && focusRing(t, -3),
                busy && { opacity: 0.45 },
              ];
            }}
          >
            <View
              style={{
                width: 56,
                height: 56,
                borderRadius: 16,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: t.surface,
              }}
            >
              <Icon name="upload" size={26} color={t.brandText} />
            </View>
            <Text
              style={{
                fontFamily: fonts.display,
                fontSize: 18,
                fontWeight: "600",
                color: t.ink,
              }}
            >
              {asset ? "Choose a different file" : "Choose a file"}
            </Text>
            <View style={{ flexDirection: "row", gap: 6 }}>
              {["PDF", "JPG", "JPEG", "PNG"].map((type) => (
                <Pill key={type}>{type}</Pill>
              ))}
            </View>
          </Pressable>
          {asset && (
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 12,
                padding: 12,
                borderRadius: radius.md,
                borderWidth: 1,
                borderColor: t.line,
                backgroundColor: t.surface,
              }}
            >
              <Icon name="file" size={22} color={t.brandText} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <BodyText>
                  {asset.name} · {asset.size ?? "Unknown"} bytes
                </BodyText>
              </View>
            </View>
          )}
          <Choices
            label="Category"
            value={category}
            values={categories}
            onChange={(v) => setCategory(v as Category)}
          />
          <Field
            label="Hospital name"
            value={hospital}
            onChange={setHospital}
          />
          <Field
            label="Document date (e.g. 2026-11-09 or 9/11/2026, optional)"
            value={date}
            onChange={(v) => {
              setDate(v);
              setDateError("");
            }}
            error={dateError}
          />
          <Button
            title={busy ? "Uploading / validating…" : "Upload original"}
            disabled={busy || !asset}
            onPress={() => void run(upload)}
          />
          <BodyText muted>
            Upload activity is indeterminate; completion is shown only after
            server confirmation.
          </BodyText>
        </Card>
      </View>
      <View
        style={{ flex: wide ? 1 : undefined, width: wide ? undefined : "100%" }}
      >
        <Card>
          <Eyebrow>WHAT HAPPENS NEXT</Eyebrow>
          {steps.map(([title, text], index) => (
            <View key={title} style={{ flexDirection: "row", gap: 12 }}>
              <View
                style={{
                  width: 28,
                  height: 28,
                  borderRadius: 14,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: t.brandSoft,
                }}
              >
                <Text
                  style={{
                    fontFamily: fonts.body,
                    fontSize: 13,
                    fontWeight: "700",
                    color: t.brandText,
                  }}
                >
                  {index + 1}
                </Text>
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text
                  style={{
                    fontFamily: fonts.body,
                    fontSize: 15,
                    fontWeight: "700",
                    color: t.ink,
                  }}
                >
                  {title}
                </Text>
                <BodyText muted>{text}</BodyText>
              </View>
            </View>
          ))}
        </Card>
      </View>
    </View>
  );
}
export function RecordsPanel(context: Context) {
  const { api, run, busy, live } = context;
  const [records, setRecords] = useState<MedicalDocument[]>([]),
    [more, setMore] = useState(false),
    [search, setSearch] = useState(""),
    [category, setCategory] = useState(""),
    [hospital, setHospital] = useState(""),
    [from, setFrom] = useState(""),
    [to, setTo] = useState(""),
    [detail, setDetail] = useState<MedicalDocument>(),
    [filtersOpen, setFiltersOpen] = useState(false);
  async function load(append = false) {
    const r = await api.records({
      limit: 20,
      offset: append ? records.length : 0,
      category: (category as Category) || undefined,
      hospital: hospital || undefined,
      uploaded_from: normalizeDate(from) || undefined,
      uploaded_to: normalizeDate(to) || undefined,
    });
    if (live()) {
      setRecords(append ? [...records, ...r.documents] : r.documents);
      setMore(r.pagination.has_more);
    }
  }
  useEffect(() => {
    void run(() => load());
  }, []);
  const styles = useStyles();
  const t = useTheme();
  const shown = searchLoaded(records, search);
  // Hospital and date filters are tucked away; this tells the person when some are still applied.
  const hidden = [hospital, from, to].filter(Boolean).length;
  return (
    <>
      <Card>
        <Field
          label="Search loaded records"
          value={search}
          onChange={setSearch}
        />
        <Choices
          label="Category filter"
          value={category}
          values={{ "": "All", ...categories }}
          onChange={setCategory}
        />
        {filtersOpen && (
          <>
            <Field
              label="Hospital filter"
              value={hospital}
              onChange={setHospital}
            />
            <Field
              label="Uploaded from (e.g. 2026-11-09)"
              value={from}
              onChange={setFrom}
            />
            <Field
              label="Uploaded to (e.g. 2026-11-09)"
              value={to}
              onChange={setTo}
            />
          </>
        )}
        <View style={styles.row}>
          <Button
            title="Apply filters / refresh"
            secondary
            disabled={busy}
            onPress={() => {
              setDetail(undefined);
              setRecords([]);
              void run(() => load());
            }}
          />
          <Button
            title={
              filtersOpen
                ? "Hide filters"
                : hidden
                  ? `More filters (${hidden} set)`
                  : "More filters"
            }
            variant="ghost"
            onPress={() => setFiltersOpen((open) => !open)}
          />
        </View>
        <BodyText muted>
          Search matches the loaded page. Load more for additional results.
        </BodyText>
      </Card>
      {!records.length && busy && (
        <Card flush>
          {[0, 1, 2].map((i) => (
            <View
              key={i}
              style={{
                padding: 20,
                gap: 8,
                borderTopWidth: i ? 1 : 0,
                borderColor: t.line,
              }}
            >
              <View
                style={{
                  height: 12,
                  width: "45%",
                  borderRadius: 6,
                  backgroundColor: t.surface3,
                }}
              />
              <View
                style={{
                  height: 10,
                  width: "30%",
                  borderRadius: 5,
                  backgroundColor: t.surface2,
                }}
              />
            </View>
          ))}
        </Card>
      )}
      {!!records.length && (
        <Card flush>
          <View style={{ paddingHorizontal: 20, paddingVertical: 12 }}>
            <BodyText muted>
              {shown.length} shown · {records.length} loaded
            </BodyText>
          </View>
          {shown.map((d) => (
            <RecordRow
              key={d.id}
              d={d}
              busy={busy}
              onOpen={() =>
                void run(async () => {
                  setDetail(undefined);
                  setDetail((await api.record(d.id)).document);
                })
              }
            />
          ))}
          {!shown.length && (
            <EmptyState>No loaded records match this search.</EmptyState>
          )}
        </Card>
      )}
      {!records.length && !busy && (
        <Card>
          <EmptyState title="No records">
            No available records match the filters.
          </EmptyState>
        </Card>
      )}
      {more && (
        <Button
          title="Load more records"
          disabled={busy}
          onPress={() => void run(() => load(true))}
        />
      )}
      {detail && (
        <SideSheet
          visible
          title={detail.original_filename}
          onClose={() => setDetail(undefined)}
        >
          {/* The page behind the drawer is covered, so results and errors are repeated here. */}
          <Notice message={context.message ?? ""} busy={busy} />
          <RecordDetail
            key={detail.id}
            {...context}
            document={detail}
            onRemoved={() => {
              setRecords((previous) =>
                previous.filter((record) => record.id !== detail.id),
              );
              setDetail(undefined);
            }}
          />
        </SideSheet>
      )}
    </>
  );
}
/** One document in the library list. The whole row opens the record. */
function RecordRow({
  d,
  busy,
  onOpen,
}: {
  d: MedicalDocument;
  busy: boolean;
  onOpen: () => void;
}) {
  const t = useTheme();
  const [box, ink, tone] =
    d.category === "lab_report"
      ? [t.brandSoft, t.brandText, "brand" as const]
      : d.category === "prescription"
        ? [t.lowSoft, t.low, "low" as const]
        : [t.surface3, t.ink2, "muted" as const];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={"Open " + d.original_filename}
      accessibilityState={{ disabled: busy }}
      disabled={busy}
      onPress={onOpen}
      style={(state) => {
        const h = state as { hovered?: boolean; focused?: boolean };
        return [
          {
            flexDirection: "row" as const,
            alignItems: "center" as const,
            gap: 14,
            paddingVertical: 14,
            paddingHorizontal: 20,
            borderTopWidth: 1,
            borderColor: t.line,
            backgroundColor: h.hovered ? t.surface2 : "transparent",
          },
          h.focused && focusRing(t, -3),
        ];
      }}
    >
      <View
        style={{
          width: 44,
          height: 44,
          borderRadius: 12,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: box,
        }}
      >
        <Icon name="records" size={20} color={ink} />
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
        <Text style={{ fontFamily: fonts.body, fontSize: 13, color: t.ink2 }}>
          {d.hospital_name} · {d.document_date ?? d.uploaded_at.slice(0, 10)}
        </Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          <Pill tone={tone}>{d.category_label}</Pill>
          <Pill tone={statusTone(d.processing_status)}>
            {d.processing_status}
          </Pill>
        </View>
      </View>
      <Icon name="chevron" size={18} color={t.ink3} />
    </Pressable>
  );
}
export function RecordDetail({
  api,
  run,
  busy,
  live,
  document: d,
  onRemoved,
}: { document: MedicalDocument; onRemoved: () => void } & Context) {
  const [processing, setProcessing] = useState<Processing>(),
    [summary, setSummary] = useState<Summary>(),
    [job, setJob] = useState<{ id: string; status: string }>(),
    [hospital, setHospital] = useState(d.hospital_name),
    [date, setDate] = useState(d.document_date ?? ""),
    [dateError, setDateError] = useState(""),
    [category, setCategory] = useState<Category>(d.category),
    [removed, setRemoved] = useState(false);
  useEffect(() => {
    void run(async () =>
      setProcessing((await api.processing(d.id)).processing),
    );
  }, []);
  if (removed)
    return (
      <Card>
        <BodyText>
          Record access removed. Retention policy remains pending; original
          erasure is not claimed.
        </BodyText>
      </Card>
    );
  const t = useTheme();
  const status = processing?.status ?? d.processing_status;
  return (
    <View style={{ gap: 22 }}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        <Pill tone="brand">{d.category_label}</Pill>
        <Pill tone={statusTone(status)}>{status}</Pill>
      </View>
      <Section title="Details">
        <Detail label="File name" value={d.original_filename} />
        <Detail label="Hospital" value={d.hospital_name} />
        <Detail
          label="Document date"
          value={d.document_date ?? "Not provided"}
        />
        <Detail
          label="Uploaded"
          value={new Date(d.uploaded_at).toLocaleString()}
        />
        <Detail label="File type" value={d.content_type} />
        <Detail label="Size" value={d.size_bytes + " bytes"} />
        <Detail label="SHA-256" value={d.sha256} mono />
      </Section>
      <Section title="Processing">
        <BodyText>
          Extraction: {processing?.status ?? "Not loaded"}
          {processing?.failure_code
            ? ` · ${processing.failure_code.replaceAll("_", " ")}`
            : ""}
        </BodyText>
        <BodyText muted>
          Extraction readiness does not imply OCR/AI completion.
        </BodyText>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
          <Button
            title="Refresh processing status"
            secondary
            disabled={busy}
            onPress={() =>
              void run(async () =>
                setProcessing((await api.processing(d.id)).processing),
              )
            }
          />
          {processing?.retry_allowed && (
            <Button
              title="Retry extraction"
              disabled={busy}
              onPress={() =>
                void run(async () => {
                  await api.retry(d.id);
                  setProcessing((await api.processing(d.id)).processing);
                }, "Retry accepted by backend.")
              }
            />
          )}
        </View>
        {!processing?.retry_allowed && (
          <BodyText muted>
            Retry is not currently approved or available for this source.
          </BodyText>
        )}
      </Section>
      <Section title="Original file">
        <BodyText muted>
          Opening or saving a copy happens outside this app's control.
        </BodyText>
        <View style={{ flexDirection: "row" }}>
          <Button
            title="View / download original"
            disabled={busy}
            onPress={() =>
              confirm(
                "Open original?",
                "You may view or export this file using the device share sheet. Exported copies remain outside app control.",
                () =>
                  void run(async () => {
                    const blob = await api.original(d.id);
                    if (live()) await presentOriginal(blob, d, live);
                  }),
              )
            }
          />
        </View>
      </Section>
      <Section title="Edit details">
        <Choices
          label="Document category"
          value={category}
          values={categories}
          onChange={(v) => setCategory(v as Category)}
        />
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
                await api.metadata(d.id, {
                  category,
                  hospital_name: hospital,
                  document_date: checked.value || null,
                });
                setSummary(undefined);
              }, "Metadata updated. Refresh the record library for current dates.");
            }}
          />
        </View>
      </Section>
      <Section title="Report summary">
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
          <Button
            title="Load report summary"
            secondary
            disabled={busy}
            onPress={() => {
              setSummary(undefined);
              void run(async () =>
                setSummary((await api.summary(d.id)).summary),
              );
            }}
          />
          <Button
            title="Request report summary"
            secondary
            disabled={busy}
            onPress={() =>
              void run(async () => setJob((await api.requestSummary(d.id)).job))
            }
          />
        </View>
        {job && (
          <View style={{ gap: 10 }}>
            <BodyText>Summary job: {job.status}</BodyText>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
              <Button
                title="Refresh summary job"
                secondary
                disabled={busy}
                onPress={() =>
                  void run(async () =>
                    setJob((await api.summaryJob(job.id)).job),
                  )
                }
              />
              {job.status === "failed" && (
                <Button
                  title="Retry summary job"
                  secondary
                  disabled={busy}
                  onPress={() =>
                    void run(async () => {
                      await api.retrySummary(job.id);
                      setJob((await api.summaryJob(job.id)).job);
                    })
                  }
                />
              )}
            </View>
          </View>
        )}
        {summary && <SummaryCard summary={summary} />}
      </Section>
      <View
        style={{
          borderTopWidth: 1,
          borderColor: t.line,
          paddingTop: 18,
          gap: 10,
        }}
      >
        <BodyText muted>
          Removing access restricts the record. It does not confirm that the
          original file is erased.
        </BodyText>
        <View style={{ flexDirection: "row" }}>
          <Button
            title="Delete record access"
            variant="dangerGhost"
            disabled={busy}
            onPress={() =>
              confirm(
                "Remove this record?",
                "Access will be restricted and current sharing may be revoked. This does not confirm original-file erasure.",
                () =>
                  void run(async () => {
                    await api.remove(d.id);
                    setSummary(undefined);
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
function SummaryCard({ summary }: { summary: Summary }) {
  const t = useTheme();
  return (
    <View
      style={{
        gap: 10,
        padding: 16,
        borderRadius: radius.md,
        backgroundColor: t.surface2,
        borderWidth: 1,
        borderColor: t.line,
      }}
    >
      <Eyebrow>INFORMATIONAL · {summary.mode}</Eyebrow>
      <BodyText>{summary.text || "Insufficient supported evidence."}</BodyText>
      <BodyText muted>
        Generated {new Date(summary.generated_at).toLocaleString()} ·{" "}
        {summary.provider ?? "Provider unspecified"} ·{" "}
        {summary.model ?? "Model unspecified"}
      </BodyText>
      {summary.limitations.map((l) => (
        <BodyText key={l} muted>
          {l}
        </BodyText>
      ))}
    </View>
  );
}
// "2026-03-01" -> "Mar 1". The date is read as UTC, the same way the server dates timeline entries.
const shortDate = (iso: string) => {
  const d = new Date(iso + "T00:00:00Z");
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
        timeZone: "UTC",
      });
};
export function TimelinePanel(context: Context) {
  const { api, run, busy } = context;
  const t = useTheme();
  const [timeline, setTimeline] = useState<Timeline>(),
    [source, setSource] = useState<MedicalDocument>();
  async function load(append = false) {
    const r = await api.timeline({
      limit: 20,
      offset: append ? (timeline?.entries.length ?? 0) : 0,
    });
    setTimeline(
      append && timeline
        ? { ...r, entries: [...timeline.entries, ...r.entries] }
        : r,
    );
  }
  useEffect(() => {
    void run(() => load());
  }, []);
  // Group by year (taken from event_date), keeping the server's newest-first order.
  const years: { year: string; entries: TimelineEntry[] }[] = [];
  for (const e of timeline?.entries ?? []) {
    const year = e.event_date.slice(0, 4);
    const last = years[years.length - 1];
    if (last && last.year === year) last.entries.push(e);
    else years.push({ year, entries: [e] });
  }
  return (
    <>
      <BodyText muted>
        Newest first · document date, otherwise UTC upload date. Deleted and
        restricted sources are excluded by the backend.
      </BodyText>
      {/* Legend for the two kinds of dot on the timeline. */}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 18 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <TimelineDot confirmed />
          <BodyText muted>Document date</BodyText>
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <TimelineDot confirmed={false} />
          <BodyText muted>Upload date fallback</BodyText>
        </View>
      </View>
      <View style={{ flexDirection: "row" }}>
        <Button
          title="Refresh timeline"
          disabled={busy}
          secondary
          onPress={() => {
            setTimeline(undefined);
            setSource(undefined);
            void run(() => load());
          }}
        />
      </View>
      {!timeline && busy && (
        <Card>
          <Skeleton lines={4} />
        </Card>
      )}
      {years.map(({ year, entries }) => (
        <View key={year} style={{ gap: 4 }}>
          <View
            style={{
              flexDirection: "row",
              alignItems: "baseline",
              gap: 10,
              paddingVertical: 6,
            }}
          >
            <Text
              accessibilityRole="header"
              style={{
                fontFamily: fonts.display,
                fontSize: 22,
                fontWeight: "600",
                color: t.ink,
              }}
            >
              {year}
            </Text>
            <Text
              style={{ fontFamily: fonts.body, fontSize: 13, color: t.ink3 }}
            >
              {entries.length} {entries.length === 1 ? "record" : "records"}
            </Text>
          </View>
          {entries.map((e, i) => (
            <View
              key={e.source_document_id}
              style={{ flexDirection: "row", gap: 14 }}
            >
              {/* The rail: a dot for the entry and a line down to the next one. */}
              <View style={{ width: 28, alignItems: "center" }}>
                <View
                  aria-hidden
                  style={{
                    position: "absolute",
                    top: 0,
                    left: 13,
                    width: 2,
                    backgroundColor: t.line,
                    ...(i === entries.length - 1
                      ? { height: 24 }
                      : { bottom: 0 }),
                  }}
                />
                <View style={{ marginTop: 18 }}>
                  <TimelineDot confirmed={e.date_source === "document_date"} />
                </View>
              </View>
              <View style={{ flex: 1, minWidth: 0, paddingBottom: 12 }}>
                <Card>
                  <View
                    style={{
                      flexDirection: "row",
                      flexWrap: "wrap",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 8,
                    }}
                  >
                    <Text
                      style={{
                        fontFamily: fonts.display,
                        fontSize: 20,
                        fontWeight: "600",
                        color: t.ink,
                      }}
                    >
                      {shortDate(e.event_date)}
                    </Text>
                    <Pill tone="brand">{e.document.category_label}</Pill>
                  </View>
                  <BodyText>{e.document.original_filename}</BodyText>
                  <BodyText muted>
                    {e.date_source === "document_date"
                      ? "Document date"
                      : "Upload date fallback"}{" "}
                    · {e.document.processing_status}
                  </BodyText>
                  <View style={{ flexDirection: "row" }}>
                    <Button
                      title="Open timeline source"
                      secondary
                      disabled={busy}
                      onPress={() =>
                        void run(async () =>
                          setSource(
                            (await api.record(e.source_document_id)).document,
                          ),
                        )
                      }
                    />
                  </View>
                </Card>
              </View>
            </View>
          ))}
        </View>
      ))}
      {timeline && !timeline.entries.length && (
        <Card>
          <EmptyState title="Nothing on the timeline yet">
            No available timeline records.
          </EmptyState>
        </Card>
      )}
      {timeline?.pagination.has_more && (
        <Button
          title="Load more timeline entries"
          disabled={busy}
          onPress={() => void run(() => load(true))}
        />
      )}
      {source && (
        <SideSheet
          visible
          title={source.original_filename}
          onClose={() => setSource(undefined)}
        >
          {/* The page behind the drawer is covered, so results and errors are repeated here. */}
          <Notice message={context.message ?? ""} busy={busy} />
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            <Pill tone="brand">{source.category_label}</Pill>
            <Pill tone={statusTone(source.processing_status)}>
              {source.processing_status}
            </Pill>
          </View>
          <Section title="Source record">
            <Detail label="Hospital" value={source.hospital_name} />
            <Detail
              label="Document date"
              value={source.document_date ?? "Not provided"}
            />
            <Detail label="Uploaded" value={source.uploaded_at} />
          </Section>
        </SideSheet>
      )}
    </>
  );
}
/** The dot on the timeline: filled with a tick for a date taken from the document, dashed for the upload-date fallback. */
function TimelineDot({ confirmed }: { confirmed: boolean }) {
  const t = useTheme();
  return (
    <View
      aria-hidden
      style={{
        width: 28,
        height: 28,
        borderRadius: 14,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: confirmed ? t.brand : t.surface,
        borderWidth: 2,
        borderStyle: confirmed ? "solid" : "dashed",
        borderColor: confirmed ? t.brand : t.high,
      }}
    >
      {confirmed && <Icon name="check" size={14} color={t.brandInk} />}
    </View>
  );
}
export function HistoryPanel(context: Context) {
  const { api, run, busy } = context;
  const t = useTheme();
  const [id, setId] = useState(""),
    [history, setHistory] = useState<History>();
  return (
    <>
      <Card>
        <Text
          accessibilityRole="header"
          style={{
            fontFamily: fonts.display,
            fontSize: 20,
            fontWeight: "600",
            color: t.ink,
          }}
        >
          Longitudinal summary
        </Text>
        <BodyText muted>
          Available lab evidence is summarized in separate source sections.
          Unsupported or contradictory evidence is not inferred.
        </BodyText>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
          <Button
            title="Request history summary"
            disabled={busy}
            onPress={() => {
              setHistory(undefined);
              void run(async () => {
                const result = await api.requestHistory();
                setId(result.history.id);
                setHistory((await api.history(result.history.id)).history);
              });
            }}
          />
          {!!id && (
            <Button
              title="Refresh history summary"
              secondary
              disabled={busy}
              onPress={() =>
                void run(async () =>
                  setHistory((await api.history(id)).history),
                )
              }
            />
          )}
        </View>
      </Card>
      {!history && busy && (
        <Card>
          <Skeleton lines={5} />
        </Card>
      )}
      {history && (
        <Card>
          <View
            style={{
              flexDirection: "row",
              flexWrap: "wrap",
              alignItems: "center",
              gap: 10,
            }}
          >
            <BodyText>Status: {history.status ?? "Unavailable"}</BodyText>
            {!!history.status && (
              <Pill tone={statusTone(history.status)}>{history.status}</Pill>
            )}
          </View>
          {history.status === "failed" && (
            <BodyText>
              Summary processing failed. No completed history is available.
            </BodyText>
          )}
          {history.entries.map((e) => (
            <View
              key={e.source_document_id}
              style={{
                gap: 8,
                paddingTop: 14,
                borderTopWidth: 1,
                borderColor: t.line,
              }}
            >
              <Eyebrow>
                {e.date} · {e.date_source}
              </Eyebrow>
              <BodyText>
                {e.text ?? "Insufficient supported evidence."}
              </BodyText>
              <View style={{ flexDirection: "row" }}>
                <Button
                  title="Check history source"
                  variant="soft"
                  disabled={busy}
                  onPress={() =>
                    void run(async () => {
                      const record = (await api.record(e.source_document_id))
                        .document;
                      Alert.alert(
                        "Source record",
                        record.original_filename + " · " + record.hospital_name,
                      );
                    })
                  }
                />
              </View>
            </View>
          ))}
          {!history.entries.length && (
            <BodyText>No completed source sections yet.</BodyText>
          )}
          {!!history.limitations?.length && (
            <View
              style={{
                gap: 6,
                padding: 14,
                borderRadius: radius.md,
                backgroundColor: t.surface2,
              }}
            >
              <Text
                style={{
                  fontFamily: fonts.body,
                  fontSize: 14,
                  fontWeight: "700",
                  color: t.ink,
                }}
              >
                Limitations
              </Text>
              {history.limitations.map((l) => (
                <BodyText key={l} muted>
                  {l}
                </BodyText>
              ))}
            </View>
          )}
        </Card>
      )}
    </>
  );
}
export function RagPanel({ api, run, busy }: Context) {
  const t = useTheme();
  const wide = useWindowDimensions().width >= 1180;
  const [question, setQuestion] = useState(""),
    // The question that was actually sent, so the conversation does not change while you type the next one.
    [asked, setAsked] = useState(""),
    [result, setResult] = useState<RagResult>();
  const insufficient = result?.status === "insufficient";
  return (
    <View
      style={{
        flexDirection: wide ? "row" : "column",
        gap: 16,
        alignItems: "flex-start",
      }}
    >
      <View
        style={{
          flex: wide ? 1 : undefined,
          width: wide ? undefined : "100%",
          minWidth: 0,
        }}
      >
        <Card>
          <BodyText muted>
            Ask a factual question grounded in your available records. This tool
            cannot diagnose or recommend treatment.
          </BodyText>
          {!!asked && (
            <View
              style={{
                alignSelf: "flex-end",
                maxWidth: "90%",
                padding: 12,
                borderRadius: 18,
                borderBottomRightRadius: 6,
                backgroundColor: t.brand,
              }}
            >
              <Text
                style={{
                  fontFamily: fonts.body,
                  fontSize: 15,
                  lineHeight: 22,
                  color: t.brandInk,
                }}
              >
                {asked}
              </Text>
            </View>
          )}
          {!!asked && busy && !result && (
            <BodyText muted>Searching your records…</BodyText>
          )}
          {result && (
            <View style={{ flexDirection: "row", gap: 12 }}>
              <View
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 12,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: t.brandSoft,
                }}
              >
                <Icon name="ask" size={18} color={t.brandText} />
              </View>
              <View style={{ flex: 1, minWidth: 0, gap: 12 }}>
                <View
                  style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}
                >
                  <Pill tone={insufficient ? "high" : "ok"}>
                    {insufficient
                      ? "INSUFFICIENT EVIDENCE"
                      : "GROUNDED RESPONSE"}
                  </Pill>
                  <Pill>{"Mode: " + result.mode}</Pill>
                </View>
                <View
                  style={
                    insufficient
                      ? {
                          gap: 6,
                          padding: 14,
                          borderRadius: radius.md,
                          backgroundColor: t.highSoft,
                        }
                      : undefined
                  }
                >
                  <BodyText>{result.answer}</BodyText>
                  {insufficient && (
                    <BodyText muted>
                      The records did not support an answer, so none is given.
                    </BodyText>
                  )}
                </View>
                {result.citations.map((c) => (
                  <View
                    key={c.id}
                    style={{
                      gap: 6,
                      padding: 14,
                      borderRadius: radius.md,
                      backgroundColor: t.surface2,
                      borderWidth: 1,
                      borderColor: t.line,
                    }}
                  >
                    <BodyText>
                      {c.id} · {c.document_name}
                    </BodyText>
                    <BodyText muted>
                      {c.document_date ?? c.upload_date?.slice(0, 10)} ·{" "}
                      {c.page === null ? "Page unavailable" : `Page ${c.page}`}
                    </BodyText>
                    <BodyText>“{c.quote}”</BodyText>
                    <View style={{ flexDirection: "row" }}>
                      <Button
                        title={"Check citation " + c.id}
                        variant="soft"
                        disabled={busy}
                        onPress={() =>
                          void run(async () => {
                            const record = (await api.record(c.document_id))
                              .document;
                            Alert.alert(
                              "Citation source",
                              record.original_filename +
                                " · " +
                                record.hospital_name,
                            );
                          })
                        }
                      />
                    </View>
                  </View>
                ))}
                {!result.citations.length && (
                  <BodyText>No supporting citations available.</BodyText>
                )}
              </View>
            </View>
          )}
          <Field
            label="Question about your records"
            value={question}
            onChange={setQuestion}
            multiline
          />
          <View style={{ flexDirection: "row" }}>
            <Button
              title="Ask my records"
              disabled={busy || !question.trim()}
              onPress={() => {
                setResult(undefined);
                setAsked(question);
                void run(async () =>
                  setResult((await api.ask(question)).result),
                );
              }}
            />
          </View>
        </Card>
      </View>
      <View
        style={{
          flex: wide ? undefined : undefined,
          width: wide ? 300 : "100%",
        }}
      >
        <Card>
          <Eyebrow>WHAT THIS TOOL WILL NOT DO</Eyebrow>
          {[
            "Diagnose a condition",
            "Recommend treatment",
            "Answer when your records do not support it",
          ].map((line) => (
            <View key={line} style={{ flexDirection: "row", gap: 10 }}>
              <View
                style={{
                  width: 6,
                  height: 6,
                  borderRadius: 3,
                  marginTop: 9,
                  backgroundColor: t.danger,
                }}
              />
              <View style={{ flex: 1 }}>
                <BodyText muted>{line}</BodyText>
              </View>
            </View>
          ))}
        </Card>
      </View>
    </View>
  );
}
export function SharingPanel({ api, run, busy, live }: Context) {
  const t = useTheme();
  const wide = useWindowDimensions().width >= 1180;
  const [records, setRecords] = useState<MedicalDocument[]>([]),
    [selected, setSelected] = useState<string[]>([]),
    [grants, setGrants] = useState<Grant[]>([]),
    [created, setCreated] = useState<CreatedGrant>(),
    [method, setMethod] = useState("unique_link"),
    [more, setMore] = useState(false),
    [now, setNow] = useState(Date.now());
  async function load() {
    setSelected([]);
    setCreated(undefined);
    const [r, g] = await Promise.all([
      api.records({ limit: 100 }),
      api.grants(),
    ]);
    if (live()) {
      setRecords(r.documents);
      setMore(r.pagination.has_more);
      setGrants(g.grants);
    }
  }
  useEffect(() => {
    void run(load);
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (created && grantState(created.grant, now) !== "Active")
      setCreated(undefined);
  }, [created, now]);
  const over = selected.length > 20;
  return (
    <View
      style={{
        flexDirection: wide ? "row" : "column",
        gap: 16,
        alignItems: "flex-start",
      }}
    >
      <View
        style={{
          flex: wide ? 1.25 : undefined,
          width: wide ? undefined : "100%",
          minWidth: 0,
        }}
      >
        <Card>
          <Eyebrow>CHOOSE EXACTLY WHAT TO SHARE</Eyebrow>
          <BodyText muted>
            Nothing is selected by default. Each grant includes only the records
            you select.
          </BodyText>
          {!records.length && busy && <Skeleton lines={4} />}
          {!records.length && !busy && (
            <EmptyState>No available records to share.</EmptyState>
          )}
          {!!records.length && (
            <ScrollView
              nestedScrollEnabled
              style={{
                maxHeight: 380,
                borderWidth: 1,
                borderColor: t.line,
                borderRadius: radius.md,
              }}
            >
              {records.map((d, i) => {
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
                      setSelected((ids) =>
                        ids.includes(d.id)
                          ? ids.filter((i) => i !== d.id)
                          : [...ids, d.id],
                      );
                    }}
                    style={(state) => {
                      const h = state as {
                        hovered?: boolean;
                        focused?: boolean;
                      };
                      return [
                        {
                          flexDirection: "row" as const,
                          alignItems: "center" as const,
                          gap: 12,
                          padding: 12,
                          borderTopWidth: i ? 1 : 0,
                          borderColor: t.line,
                          backgroundColor: on
                            ? t.brandSoft
                            : h.hovered
                              ? t.surface2
                              : "transparent",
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
                      <Text
                        numberOfLines={1}
                        style={{
                          fontFamily: fonts.body,
                          fontSize: 15,
                          fontWeight: "600",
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
                        {d.hospital_name} ·{" "}
                        {d.document_date ?? d.uploaded_at.slice(0, 10)}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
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
                    const r = await api.records({
                      limit: 100,
                      offset: records.length,
                    });
                    setRecords([...records, ...r.documents]);
                    setMore(r.pagination.has_more);
                  })
                }
              />
            </View>
          )}
          <Text
            style={{
              fontFamily: fonts.body,
              fontSize: 15,
              fontWeight: "700",
              color: over ? t.danger : t.ink,
            }}
          >
            {selected.length} records selected (maximum 20)
          </Text>
          <Choices
            label="Sharing method"
            variant="segmented"
            value={method}
            values={{ unique_link: "Online link", qr_code: "QR code" }}
            onChange={setMethod}
          />
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
            <Button
              title="Create selected-record share"
              disabled={busy || !selected.length || selected.length > 20}
              onPress={() => {
                setCreated(undefined);
                void run(async () => {
                  const grant = await api.share(
                    [...selected],
                    method as "qr_code" | "unique_link",
                  );
                  if (live()) {
                    setCreated(grant);
                    setSelected([]);
                    setGrants((await api.grants()).grants);
                  }
                });
              }}
            />
            <Button
              title="Refresh shares & selection"
              variant="ghost"
              disabled={busy}
              onPress={() => void run(load)}
            />
          </View>
        </Card>
      </View>
      <View
        style={{
          flex: wide ? 1 : undefined,
          width: wide ? undefined : "100%",
          minWidth: 0,
          gap: 16,
        }}
      >
        {created && (
          <Card>
            <BodyText>
              Share created · expires{" "}
              {new Date(created.grant.expires_at).toLocaleString()}
            </BodyText>
            {created.qr_svg && (
              // A QR code is always drawn on white, even in dark mode, so cameras can read it.
              <View
                style={{
                  alignSelf: "flex-start",
                  padding: 12,
                  borderRadius: radius.md,
                  backgroundColor: "#FFFFFF",
                }}
              >
                <SvgXml
                  xml={created.qr_svg}
                  width={200}
                  height={200}
                  accessibilityLabel="Backend-generated selected-record share QR code"
                />
              </View>
            )}
            <Detail label="Link" value={created.share_url} mono />
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
              <Button
                title="Copy link"
                secondary
                disabled={busy}
                onPress={() =>
                  void run(async () => {
                    if (grantState(created.grant) !== "Active") {
                      setCreated(undefined);
                      throw new InputError(
                        "This share has expired. Create a new share.",
                      );
                    }
                    if (!(await Clipboard.setStringAsync(created.share_url)))
                      throw new InputError(
                        "The link could not be copied on this device.",
                      );
                  }, "Link copied. Keep your clipboard private; expiry and revocation remain enforced by the backend.")
                }
              />
              <Button
                title="Share link"
                secondary
                onPress={() =>
                  void run(async () => {
                    if (grantState(created.grant) !== "Active") {
                      setCreated(undefined);
                      throw new InputError(
                        "This share has expired. Create a new share.",
                      );
                    }
                    await Share.share({ message: created.share_url });
                  })
                }
              />
            </View>
            <BodyText muted>
              The opaque link is held only on this screen until copied or shared
              explicitly. Clipboard and exported copies remain outside app
              control.
            </BodyText>
          </Card>
        )}
        <Card flush>
          <View style={{ paddingHorizontal: 20, paddingVertical: 14 }}>
            <Text
              accessibilityRole="header"
              style={{
                fontFamily: fonts.display,
                fontSize: 18,
                fontWeight: "600",
                color: t.ink,
              }}
            >
              Your shares
            </Text>
          </View>
          {grants.map((g) => {
            const state = grantState(g, now);
            return (
              <View
                key={g.id}
                style={{
                  gap: 10,
                  padding: 20,
                  borderTopWidth: 1,
                  borderColor: t.line,
                  opacity: state === "Active" ? 1 : 0.8,
                }}
              >
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 10,
                  }}
                >
                  <Text
                    style={{
                      fontFamily: fonts.body,
                      fontSize: 15,
                      fontWeight: "700",
                      color: t.ink,
                    }}
                  >
                    {g.sharing_method === "qr_code"
                      ? "QR share"
                      : "Online link"}
                  </Text>
                  <Pill
                    tone={
                      state === "Active"
                        ? "ok"
                        : state === "Revoked"
                          ? "danger"
                          : "muted"
                    }
                  >
                    {state}
                  </Pill>
                </View>
                <BodyText muted>
                  Created {new Date(g.created_at).toLocaleString()} · expires{" "}
                  {new Date(g.expires_at).toLocaleString()}
                </BodyText>
                {state === "Active" && (
                  <View style={{ flexDirection: "row" }}>
                    <Button
                      title="Revoke share"
                      variant="dangerGhost"
                      disabled={busy}
                      onPress={() =>
                        confirm(
                          "Revoke this share?",
                          "The doctor will lose access on the next request. Files already exported cannot be recalled.",
                          () =>
                            void run(async () => {
                              await api.revoke(g.id);
                              setCreated(undefined);
                              setGrants((await api.grants()).grants);
                            }, "Share revoked."),
                        )
                      }
                    />
                  </View>
                )}
              </View>
            );
          })}
          {!grants.length && !busy && (
            <EmptyState>No sharing grants yet.</EmptyState>
          )}
        </Card>
      </View>
    </View>
  );
}
