import React, {
  useEffect,
  useRef,
  useState,
  type ComponentRef,
  type ReactNode,
} from "react";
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
  type ErasurePolicy,
  type SupportAccess,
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
import { presentOriginal, pickedForm, previewCitationOriginal, closeCitationPreview } from "./platform";
import { normalizeDate, checkDate } from "./dates";
import {
  Button,
  Card,
  CardTitle,
  Field,
  BodyText,
  CanList,
  Eyebrow,
  Notice,
  Choices,
  Detail,
  EmptyState,
  PageHeader,
  Pill,
  RecordBadge,
  Section,
  SideSheet,
  Skeleton,
  useStyles,
} from "./ui";
import { Icon, type IconName } from "./Icon";
import { focusRing, fonts, radius, useTheme } from "./theme";
import {
  categoryLook,
  dayMonth,
  fileKind,
  formatBytes,
  formatDateTime,
  formatDisplayDate,
  formatDocSubtitle,
  initialsOf,
} from "./format";
import { AppShell, type NavGroup, type NavItem } from "./Shell";
import { HomePanel } from "./Home";
import { WorkspaceDataProvider, useWorkspaceData } from "./WorkspaceData";
import { UpdatesPanel } from "./Updates";
// Screen names are unchanged; the navigation only gained Home, grouping and icons.
const navHome: NavItem = { key: "Home", label: "Home", icon: "home" };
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
const navUpdates: NavItem = { key: "Updates", label: "Updates", icon: "clock" };
const navSharing: NavItem = { key: "Sharing", label: "Sharing", icon: "share" };
const navProfile: NavItem = {
  key: "Profile",
  label: "Profile",
  icon: "profile",
};
const navGroups: NavGroup[] = [
  { items: [navHome] },
  { label: "Records", items: [navRecords, navUpload, navTimeline] },
  { label: "Understand", items: [navSummaries, navUpdates, navAsk] },
  { label: "Control", items: [navSharing, navProfile] },
];
// Phone tab bar: the five most used screens. The rest stay one tap away in the menu.
const navTabs: NavItem[] = [
  navHome,
  { ...navRecords, label: "Records" },
  navUpload,
  navAsk,
  navProfile,
];
/** Where a link from another screen should land: an optional category or search for the Records screen. */
type Preset = { category?: Category; search?: string; question?: string };
type Navigate = (tab: string, preset?: Preset) => void;
export function PatientWorkspace({ session }: { session: PatientSession }) {
  return (
    <WorkspaceDataProvider session={session}>
      <WorkspaceBody session={session} />
    </WorkspaceDataProvider>
  );
}
function WorkspaceBody({ session }: { session: PatientSession }) {
  const t = useTheme();
  const [tab, setTab] = useState("Home");
  const [notice, setNotice] = useState("");
  // The preset is applied when a screen opens; the counter makes a new preset reopen the same screen.
  const [preset, setPreset] = useState<Preset & { nonce: number }>({
    nonce: 0,
  });
  // A record opened from Home (the Records and Timeline screens keep their own drawer).
  const [sheet, setSheet] = useState<MedicalDocument>();
  const go: Navigate = (key, next) => {
    setNotice("");
    setSheet(undefined);
    setPreset((previous) => ({
      ...(next ?? {}),
      nonce: next ? previous.nonce + 1 : previous.nonce,
    }));
    setTab(key);
  };
  return (
    <AppShell
      groups={navGroups}
      tabs={navTabs}
      active={tab}
      onSelect={(key) => go(key)}
      onSearch={(query) => go("Records", { search: query })}
      onLogout={() =>
        void session.logout().catch(() => {
          session.clear();
        })
      }
    >
      <Notice message={notice} />
      <Panel key={tab + ":" + preset.nonce} session={session}>
        {(context) => (
          <>
            {tab === "Home" ? (
              <HomePanel
                onNavigate={go}
                onOpenRecord={(id) =>
                  void context.run(async () =>
                    setSheet((await context.api.record(id)).document),
                  )
                }
              />
            ) : tab === "Profile" ? (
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
              <RecordsPanel
                {...context}
                onNavigate={go}
                initialCategory={preset.category}
                initialSearch={preset.search}
              />
            ) : tab === "Timeline" ? (
              <TimelinePanel {...context} />
            ) : tab === "Summaries" ? (
              <HistoryPanel {...context} onNavigate={go} />
            ) : tab === "Updates" ? (
              <UpdatesPanel
                api={context.api}
                run={context.run}
                busy={context.busy}
                onOpenReport={(filename) => go("Records", { search: filename })}
              />
            ) : tab === "Ask records" ? (
              <RagPanel {...context} initialQuestion={preset.question} />
            ) : (
              <SharingPanel {...context} />
            )}
            {sheet && (
              <RecordSheet
                context={context}
                document={sheet}
                onClose={() => setSheet(undefined)}
              />
            )}
          </>
        )}
      </Panel>
      <View
        style={{
          flexDirection: "row",
          alignItems: "flex-start",
          gap: 8,
          paddingTop: 8,
        }}
      >
        <Icon name="info" size={15} color={t.ink3} />
        <View style={{ flex: 1 }}>
          <BodyText muted>{medicalNotice}</BodyText>
        </View>
      </View>
    </AppShell>
  );
}
/** The record detail drawer, shared by Home, Records and Timeline. */
function RecordSheet({
  context,
  document: d,
  onClose,
  onRemoved,
}: {
  context: Context;
  document: MedicalDocument;
  onClose: () => void;
  onRemoved?: () => void;
}) {
  const data = useWorkspaceData();
  return (
    <SideSheet visible title={d.original_filename} onClose={onClose}>
      {/* The page behind the drawer is covered, so results and errors are repeated here. */}
      <Notice message={context.message ?? ""} busy={context.busy} />
      <RecordDetail
        key={d.id}
        {...context}
        document={d}
        onRemoved={() => {
          onRemoved?.();
          data.refresh();
          onClose();
        }}
      />
    </SideSheet>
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
  const data = useWorkspaceData();
  const [saved, setSaved] = useState("");
  const [activeSection, setActiveSection] = useState("Personal details");
  // Anchors for the section list on the left (web: smooth scroll to the card).
  const personalRef = useRef<ComponentRef<typeof View>>(null);
  const guardianRef = useRef<ComponentRef<typeof View>>(null);
  const devicesRef = useRef<ComponentRef<typeof View>>(null);
  const dataRef = useRef<ComponentRef<typeof View>>(null);
  const jump = (label: string, _ref: { current: unknown }) => {
    setActiveSection(label);

  };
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
  const sections: [string, typeof personalRef, IconName][] = [
    ["Personal details", personalRef, "user"],
    ["Guardian", guardianRef, "users"],
    ["Sign-in and devices", devicesRef, "lock"],
    ["Your data", dataRef, "download"],
  ];
  return (
    <>
      <PageHeader
        title="Profile"
        subtitle="Your details, who can act for you, and how you are signed in."
      />
      <View
        style={{
          flexDirection: wide ? "row" : "column",
          gap: 24,
          alignItems: "flex-start",
        }}
      >
        {wide && (
          <View style={{ width: 220, gap: 2 }}>
            {sections.map(([label, ref, icon]) => {
              const active = activeSection === label;
              const colour = active ? t.brandText : t.ink2;
              return (
                <Pressable
                  key={label}
                  accessibilityRole="button"
                  accessibilityLabel={"Go to " + label}
                  accessibilityState={{ selected: active }}
                  onPress={() => jump(label, ref)}
                  style={(state) => [
                    {
                      minHeight: 42,
                      flexDirection: "row" as const,
                      alignItems: "center" as const,
                      gap: 10,
                      paddingHorizontal: 12,
                      borderRadius: 10,
                      backgroundColor: active
                        ? t.brandSoft
                        : (state as { hovered?: boolean }).hovered
                          ? t.surface2
                          : "transparent",
                    },
                    (state as { focused?: boolean }).focused && focusRing(t),
                  ]}
                >
                  <Icon name={icon} size={18} color={colour} />
                  <Text
                    style={{
                      fontFamily: fonts.body,
                      fontSize: 14.5,
                      fontWeight: "600",
                      color: colour,
                    }}
                  >
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        )}
        <View
          style={{
            flex: wide ? 1 : undefined,
            width: wide ? undefined : "100%",
            maxWidth: 760,
            minWidth: 0,
            gap: 16,
          }}
        >
          {!wide && (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              accessibilityRole="tablist"
              style={{ width: "100%", flexGrow: 0, marginBottom: 4 }}
              contentContainerStyle={{
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
                paddingRight: 16,
              }}
            >
              {sections.map(([label, ref]) => {
                const active = activeSection === label;
                return (
                  <Pressable
                    key={label}
                    accessibilityRole="tab"
                    accessibilityLabel={label}
                    accessibilityState={{ selected: active }}
                    onPress={() => jump(label, ref)}
                    style={{
                      borderRadius: 10,
                      paddingHorizontal: 14,
                      paddingVertical: 11,
                      backgroundColor: active ? t.brandSoft : t.surface2,
                    }}
                  >
                    <Text
                      style={{
                        fontFamily: fonts.body,
                        fontSize: 13,
                        fontWeight: active ? "700" : "500",
                        color: active ? t.brandText : t.ink2,
                      }}
                    >
                      {label}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          )}

          <View ref={personalRef} style={{ display: activeSection === "Personal details" ? "flex" : "none" }}>
            <Card>
              <Eyebrow>YOUR PROFILE</Eyebrow>
              {profile && (
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 16,
                  }}
                >
                  <View
                    style={{
                      width: 64,
                      height: 64,
                      borderRadius: 32,
                      alignItems: "center",
                      justifyContent: "center",
                      backgroundColor: t.brandSoft,
                    }}
                  >
                    <Text
                      style={{
                        fontFamily: fonts.display,
                        fontSize: 22,
                        fontWeight: "600",
                        color: t.brandText,
                      }}
                    >
                      {initialsOf(profile.full_name)}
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
                    <BodyText muted>{profile.email}</BodyText>
                  </View>
                </View>
              )}
              <Field
                label="Full name"
                value={name}
                onChange={(v) => {
                  setName(v);
                  setSaved("");
                }}
              />
              <Field
                label="Email"
                value={profile?.email ?? ""}
                onChange={() => { }}
                readOnly
              />
              <BodyText muted>Email cannot be edited here.</BodyText>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
                <View style={{ flex: 1, minWidth: 220 }}>
                  <Field
                    label="Date of birth (e.g. 2026-11-09 or 9/11/2026)"
                    trailingIcon="calendar"
                    value={dob}
                    onChange={(v) => {
                      setDob(v);
                      setDobError("");
                      setSaved("");
                    }}
                    error={dobError}
                  />
                </View>
                <View style={{ flex: 1, minWidth: 220 }}>
                  <Field
                    label="Phone (optional)"
                    value={phone}
                    onChange={(v) => {
                      setPhone(v);
                      setSaved("");
                    }}
                    keyboard="phone-pad"
                  />
                </View>
              </View>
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
                onChange={(v) => {
                  setSex(v);
                  setSaved("");
                }}
              />
              <BodyText muted>
                Some labs print different reference ranges by sex. This helps match them.
              </BodyText>
              {(() => {
                const isDirty =
                  !!profile &&
                  (name.trim() !== profile.full_name ||
                    dob.trim() !== (profile.date_of_birth ?? "") ||
                    phone.trim() !== (profile.phone_number ?? "") ||
                    sex !== (profile.sex_gender ?? ""));
                return (
                  <View
                    style={{
                      flexDirection: "row",
                      flexWrap: "wrap",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 12,
                      borderTopWidth: 1,
                      borderColor: t.line,
                      paddingTop: 16,
                      marginTop: 6,
                    }}
                  >
                    <BodyText muted>
                      {isDirty ? "Unsaved changes" : saved || "All changes saved"}
                    </BodyText>
                    <Button
                      title="Save changes"
                      disabled={busy || !profile || !isDirty || !name.trim()}
                      onPress={() => {
                        const birth = checkDate(dob, "birth");
                        setDobError(birth.error);
                        if (birth.error) return;
                        setSaved("");
                        void run(async () => {
                          const updated = (
                            await api.updateProfile({
                              full_name: name.trim(),
                              date_of_birth: birth.value || null,
                              phone_number: phone.trim() || null,
                              sex_gender: sex || null,
                            })
                          ).patient;
                          setProfile(updated);
                          setName(updated.full_name);
                          setDob(updated.date_of_birth ?? "");
                          setPhone(updated.phone_number ?? "");
                          setSex(updated.sex_gender ?? "");
                          setSaved(
                            "Profile updated · " + new Date().toLocaleTimeString(),
                          );
                          data.refresh();
                        });
                      }}
                    />
                  </View>
                );
              })()}
            </Card>
          </View>
          <View ref={guardianRef} style={{ display: activeSection === "Guardian" ? "flex" : "none" }}>
            <Card>
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: 12,
                }}
              >
                <View
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: 12,
                    backgroundColor: t.brandSoft,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Icon name="users" size={21} color={t.brandText} />
                </View>
                <View style={{ flex: 1, minWidth: 160, gap: 3 }}>
                  <CardTitle>Guardian Management</CardTitle>
                  <BodyText muted>
                    Manage your trusted guardian relationship.
                  </BodyText>
                </View>
                <Pill tone={guardianTone}>
                  {"Status: " + (guardian?.status ?? "Loading")}
                </Pill>
              </View>
              {!!guardian?.email && (
                <View
                  style={{
                    padding: 14,
                    borderRadius: 12,
                    backgroundColor: t.surface2,
                    gap: 5,
                  }}
                >
                  <BodyText muted>Guardian email</BodyText>
                  <BodyText>{guardian.email}</BodyText>
                </View>
              )}
              <BodyText muted>
                {guardian?.status === "ACTIVE"
                  ? "Your guardian has accepted the invitation. This relationship does not automatically grant access to your medical records."
                  : guardian?.status === "PENDING"
                    ? "Your invitation is awaiting acceptance. The guardian relationship is not active yet."
                    : guardian?.status === "REVOKED"
                      ? "This guardian relationship has been revoked. The previous guardian no longer has permission through this relationship."
                      : guardian?.status === "EXPIRED"
                        ? "The invitation has expired. You can invite a guardian again."
                        : guardian?.status === "NONE"
                          ? "No guardian is currently linked to your account."
                          : "Loading guardian relationship status."}
              </BodyText>
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "flex-start",
                  gap: 12,
                  padding: 14,
                  borderRadius: 12,
                  backgroundColor: t.surface2,
                }}
              >
                <Icon name="shield" size={20} color={t.brandText} />
                <View style={{ flex: 1, gap: 5 }}>
                  <BodyText>Medical data permissions</BodyText>
                  <BodyText muted>
                    A guardian relationship does not automatically grant access
                    to medical records. Record sharing and medical notifications
                    require separate authorization.
                  </BodyText>
                  <BodyText muted>
                    Replacing a guardian requires new consent.
                  </BodyText>
                </View>
              </View>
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
          </View>
          <View ref={devicesRef} style={{ display: activeSection === "Sign-in and devices" ? "flex" : "none" }}>
            <Card>
              <View style={{ gap: 6 }}>
                <CardTitle>Sign-in and devices</CardTitle>
                <BodyText muted>
                  Review your current session and protect your account.
                </BodyText>
              </View>
              <View
                style={{
                  padding: 14,
                  borderRadius: 12,
                  backgroundColor: t.surface2,
                  gap: 12,
                }}
              >
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 10,
                  }}
                >
                  <Icon name="shield" size={20} color={t.brandText} />
                  <View style={{ flex: 1 }}>
                    <Text
                      style={{
                        fontFamily: fonts.body,
                        fontSize: 15,
                        fontWeight: "700",
                        color: t.ink,
                      }}
                    >
                      {Platform.OS === "web"
                        ? "Current browser session"
                        : "This device"}
                    </Text>
                  </View>
                </View>
                <View style={{ flexDirection: "row" }}>
                  <Pill tone="ok">Active now</Pill>
                </View>
                <BodyText muted>
                  {Platform.OS === "web"
                    ? "Your sign-in is kept in memory only and ends when you reload or close this page."
                    : "Your sign-in is kept in secure storage on this device."}
                </BodyText>
              </View>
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
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "flex-start",
                  gap: 12,
                  padding: 14,
                  borderRadius: 12,
                  backgroundColor: t.surface2,
                }}
              >
                <Icon name="lock" size={20} color={t.brandText} />
                <View style={{ flex: 1, gap: 6 }}>
                  <BodyText>Password security</BodyText>
                  <BodyText muted>
                    To change a forgotten password, select "Recover password"
                    on the sign-in screen. After resetting your password,
                    previous sessions are invalidated.
                  </BodyText>
                </View>
              </View>
            </Card>
          </View>
          <View ref={dataRef} style={{ gap: 16, display: activeSection === "Your data" ? "flex" : "none" }}>
            <Card>
              <CardTitle>Your data</CardTitle>
              <BodyText>
                Download a complete archive of your profile, audit records, and
                uploaded documents.
              </BodyText>
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 10,
                  padding: 12,
                  borderRadius: radius.md,
                  backgroundColor: t.surface2,
                }}
              >
                <Icon name="info" size={18} color={t.ink2} />
                <View style={{ flex: 1 }}>
                  <BodyText muted>
                    Full data archive ZIP export is pending asynchronous server
                    implementation. Individual records can be downloaded in
                    Records.
                  </BodyText>
                </View>
              </View>
              <View style={{ flexDirection: "row", paddingTop: 4 }}>
                <Button
                  title="Request export"
                  icon="download"
                  variant="secondary"
                  disabled={busy}
                  onPress={() =>
                    Alert.alert(
                      "Data Export",
                      "Asynchronous account export packaging is pending backend implementation. Individual records can be inspected and downloaded from Records.",
                    )
                  }
                />
              </View>
            </Card>

            <SupportAccessCard api={api} run={run} busy={busy} />

            <DeletionRequestCard
              api={api}
              session={session}
              run={run}
              busy={busy}
            />
          </View>
        </View>
      </View>
    </>
  );
}
/** Wording comes from what the server says is switched on. A scheduled erasure is an owner-decided demo policy, never an approval. */
function erasureSentence(erasure?: ErasurePolicy): string {
  return erasure?.scheduled
    ? "Permanent erasure of your data is scheduled " +
        (erasure.grace_days === 0 ? "to start right away" : "after " + erasure.grace_days + " days") +
        ". A legal hold can pause it, and erased data is not removed from backups. This is an owner-decided demo policy and has not had legal or privacy approval."
    : "Permanent erasure is not switched on yet. The rules for how long data is kept are still waiting for a legal decision.";
}
/** C7: the patient allows or ends a status-only support look. It lasts at most one hour. Owner-decided demo value, not an approval. */
function SupportAccessCard({ api, run, busy }: Pick<Context, "api" | "run" | "busy">) {
  const [access, setAccess] = useState<SupportAccess>();
  useEffect(() => {
    let live = true;
    // If the call fails the card simply says nothing is open.
    void api.supportAccess?.().then((r) => { if (live) setAccess(r.support_access); }, () => undefined);
    return () => { live = false; };
    // Read once (see DeletionRequestCard): `api` is rebuilt on every render, and a repeat call after an account-deletion request
    // answers 401 because the server ends all sessions, which signed the patient out before they could read the confirmation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const open = !!access?.active;
  const looks = (access?.events ?? []).filter((e) => e.event === "viewed").length;
  return (
    <Card>
      <CardTitle>Support access</CardTitle>
      <BodyText muted>
        If you ask for help, you can let a support person see the status of your account for up to one hour. They see
        counts and states only, for example how many records failed to process. They never see your records, file
        names, text, values or summaries. You can end it at any time, and every look is listed here.
      </BodyText>
      <BodyText>
        {open
          ? "Support access is open until " + new Date(access!.active!.expires_at).toLocaleTimeString() + "."
          : "Support access is closed."}
      </BodyText>
      {looks > 0 ? <BodyText muted>{"Support looked at your account status " + looks + (looks === 1 ? " time." : " times.")}</BodyText> : null}
      <View style={{ flexDirection: "row" }}>
        {open ? (
          <Button
            title="End support access"
            variant="ghost"
            disabled={busy}
            onPress={() => void run(async () => { setAccess((await api.endSupportAccess!()).support_access); })}
          />
        ) : (
          <Button
            title="Allow support access for 1 hour"
            icon="shield"
            disabled={busy}
            onPress={() => void run(async () => { setAccess((await api.allowSupportAccess!()).support_access); })}
          />
        )}
      </View>
    </Card>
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
    [result, setResult] = useState<DeletionRequestResult>(),
    [policy, setPolicy] = useState<ErasurePolicy>();
  useEffect(() => {
    let live = true;
    // The wording is optional extra truth: if the call fails the careful default text stays.
    void api.deletionPolicy?.().then((r) => { if (live) setPolicy(r.erasure); }, () => undefined);
    return () => { live = false; };
    // Read once. `api` is rebuilt on every render, and a repeat call after the request succeeds would answer 401 (the server ends all sessions),
    // which signed the patient out before the "Deletion requested" confirmation could be read.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // A soft red edge marks this as the serious part of the page.
  const dangerEdge = t.danger + "59";
  if (result)
    return (
      <Card edge={dangerEdge}>
        <CardTitle color={t.danger}>Deletion requested</CardTitle>
        <Text style={{ position: "absolute", opacity: 0, width: 1, height: 1 }}>DELETION REQUESTED</Text>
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
          Nothing has been permanently deleted yet.{" "}
          {result.erasure?.scheduled
            ? erasureSentence(result.erasure)
            : "The rules for how long data is kept and when it is erased are still waiting for a legal decision."}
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
      <CardTitle color={t.danger}>Delete account</CardTitle>
      <BodyText>Request account deletion</BodyText>
      <View style={{ gap: 12 }}>
        <View
          style={{
            padding: 14,
            borderRadius: 12,
            backgroundColor: t.surface2,
            gap: 6,
          }}
        >
          <BodyText>1. Immediate access changes</BodyText>
          <BodyText muted>
            Your sessions end, doctor sharing stops, and your guardian link
            is removed immediately after a successful deletion request.
          </BodyText>
        </View>
        <View
          style={{
            padding: 14,
            borderRadius: 12,
            backgroundColor: t.surface2,
            gap: 6,
          }}
        >
          <BodyText>2. What happens to your data</BodyText>
          <BodyText muted>
            Medical records are not permanently erased the moment you submit
            this request. {erasureSentence(policy)} You can manage individual
            document access from the Records library.
          </BodyText>
        </View>
        <View
          style={{
            padding: 14,
            borderRadius: 12,
            backgroundColor: t.surface2,
            gap: 6,
          }}
        >
          <BodyText>3. Before you continue</BodyText>
          <BodyText muted>
            You cannot reverse the account access revocation from this app.
            To submit a request, enter your current password and the exact
            confirmation phrase.
          </BodyText>
        </View>
      </View>
      {!open ? (
        <View style={{ flexDirection: "row" }}>
          <Button
            title="Start deletion request"
            icon="trash"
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
  const t = useTheme();
  const data = useWorkspaceData();
  const wide = useWindowDimensions().width >= 1180;
  const [asset, setAsset] = useState<DocumentPicker.DocumentPickerAsset>(),
    [category, setCategory] = useState<Category>("lab_report"),
    [hospital, setHospital] = useState(""),
    [date, setDate] = useState(""),
    [dateError, setDateError] = useState(""),
    [dragging, setDragging] = useState(false);
  // The file is checked the same way whether it was chosen in the picker or dropped on the page.
  function accept(next: DocumentPicker.DocumentPickerAsset) {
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
  async function pick() {
    const result = await DocumentPicker.getDocumentAsync({
      type: ["application/pdf", "image/jpeg", "image/png"],
      copyToCacheDirectory: true,
      multiple: false,
    });
    if (result.canceled) return;
    accept(result.assets[0]);
  }
  const assetRef = useRef(asset);
  assetRef.current = asset;
  useEffect(
    () => () => {
      if (assetRef.current) discardPicked(assetRef.current.uri);
    },
    [],
  );
  // Web only: dropping a file on the zone. It feeds the same checks as the picker; nothing is sent until "Upload original".
  const zone = useRef<ComponentRef<typeof Pressable>>(null);
  // The browser's File type (the name "File" here is expo-file-system's).
  const dropped = useRef<(file: globalThis.File) => void>(() => { });
  dropped.current = (file) =>
    void run(async () =>
      accept({
        uri: URL.createObjectURL(file),
        name: file.name,
        mimeType: file.type,
        size: file.size,
        lastModified: file.lastModified,
        file,
      } as DocumentPicker.DocumentPickerAsset),
    );
  useEffect(() => {
    const el = zone.current as unknown as HTMLElement | null;
    if (Platform.OS !== "web" || !el?.addEventListener) return;
    const over = (e: DragEvent) => {
      e.preventDefault();
      setDragging(true);
    };
    const leave = () => setDragging(false);
    const drop = (e: DragEvent) => {
      e.preventDefault();
      setDragging(false);
      const file = e.dataTransfer?.files?.[0];
      if (file) dropped.current(file);
    };
    el.addEventListener("dragover", over);
    el.addEventListener("dragleave", leave);
    el.addEventListener("drop", drop);
    return () => {
      el.removeEventListener("dragover", over);
      el.removeEventListener("dragleave", leave);
      el.removeEventListener("drop", drop);
    };
  }, []);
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
    // Remember it for the "Uploads" card, and refresh the counts shown around the app.
    data.addUpload({ name: asset.name, size: asset.size });
    data.refresh();
    if (live()) onUploaded();
  }
  const steps: [IconName, string, string][] = [
    [
      "check",
      "Checked",
      "The server checks size, format, signature and integrity before it confirms.",
    ],
    [
      "shield",
      "Stored as the original",
      "Your original is preserved privately.",
    ],
    [
      "search",
      "Values read",
      "Reading the text from the file is a separate step and finishes later.",
    ],
    [
      "summaries",
      "Ready",
      "Summaries and questions work once the text has been read.",
    ],
  ];
  return (
    <>
      <PageHeader
        title="Upload a record"
        subtitle="Add a PDF or a photo of a report or prescription. Your original is preserved privately."
      />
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
            minWidth: 0,
          }}
        >
          <Card>
            {/* File selection area. It opens the file picker, and on the web a file can also be dropped here. */}
            <Pressable
              ref={zone}
              accessibilityRole="button"
              accessibilityLabel={
                asset
                  ? "Choose a different file"
                  : "Choose PDF, JPG, JPEG or PNG"
              }
              accessibilityState={{ disabled: busy }}
              disabled={busy}
              onPress={() => void run(pick)}
              style={(state) => {
                const h = state as { hovered?: boolean; focused?: boolean };
                const hot = h.hovered || dragging;
                return [
                  {
                    alignItems: "center" as const,
                    gap: 8,
                    paddingVertical: 32,
                    paddingHorizontal: 20,
                    borderWidth: 2,
                    borderStyle: "dashed" as const,
                    borderRadius: radius.lg,
                    borderColor: hot ? t.brand : t.lineStrong,
                    backgroundColor: hot ? t.brandSoft : t.surface2,
                  },
                  h.focused && focusRing(t),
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
                  textAlign: "center",
                }}
              >
                {asset
                  ? "Choose a different file"
                  : Platform.OS === "web"
                    ? "Drop a file here or choose one"
                    : "Choose a file"}
              </Text>
              <Text
                style={{
                  fontFamily: fonts.body,
                  fontSize: 13,
                  color: t.ink2,
                  textAlign: "center",
                }}
              >
                One file at a time. The server enforces a size limit.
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
              variant="segmented"
              value={category}
              values={{
                lab_report: "Lab report",
                prescription: "Prescription",
                other_medical_document: "Other",
              }}
              icons={{
                lab_report: "test-tube",
                prescription: "pill",
                other_medical_document: "file",
              }}
              onChange={(v) => setCategory(v as Category)}
            />
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
              <View style={{ flex: 1, minWidth: 220 }}>
                <Field
                  label="Hospital or lab"
                  accessibilityLabel="Hospital name"
                  placeholder="Where the report is from"
                  value={hospital}
                  onChange={setHospital}
                />
              </View>
              <View style={{ flex: 1, minWidth: 220 }}>
                <Field
                  label="Document date (optional)"
                  placeholder="e.g. 2026-11-09 or 9/11/2026"
                  trailingIcon="calendar"
                  value={date}
                  onChange={(v) => {
                    setDate(v);
                    setDateError("");
                  }}
                  error={dateError}
                />
              </View>
            </View>
            <View
              style={{
                flexDirection: "row",
                flexWrap: "wrap",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 12,
                borderTopWidth: 1,
                borderColor: t.line,
                paddingTop: 16,
                marginTop: 6,
              }}
            >
              <BodyText muted>
                Completion is shown only after the server confirms the upload.
              </BodyText>
              <Button
                title={busy ? "Uploading / validating…" : "Upload original"}
                icon="upload"
                disabled={busy || !asset}
                onPress={() => void run(upload)}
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
            <CardTitle>Uploads</CardTitle>
            {busy && asset && (
              <View
                style={{ flexDirection: "row", alignItems: "center", gap: 10 }}
              >
                <Icon name="file" size={18} color={t.ink2} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <BodyText>{asset.name}</BodyText>
                </View>
                <Pill tone="high">Uploading…</Pill>
              </View>
            )}
            {data.uploads.map((u) => (
              <View
                key={u.at + u.name}
                style={{ flexDirection: "row", alignItems: "center", gap: 10 }}
              >
                <Icon name="file" size={18} color={t.ink2} />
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
                    {u.name}
                  </Text>
                  <Text
                    style={{
                      fontFamily: fonts.body,
                      fontSize: 12.5,
                      color: t.ink3,
                    }}
                  >
                    {u.size ? formatBytes(u.size) + " · " : ""}
                    {new Date(u.at).toLocaleTimeString()}
                  </Text>
                </View>
                <Pill tone="ok">Saved</Pill>
              </View>
            ))}
            {!busy && !data.uploads.length && (
              <BodyText muted>
                Files you upload in this session appear here.
              </BodyText>
            )}
          </Card>
          <Card>
            <CardTitle>What happens next</CardTitle>
            {steps.map(([icon, title, text], index) => (
              <View key={title} style={{ flexDirection: "row", gap: 12 }}>
                <View style={{ alignItems: "center" }}>
                  <View
                    style={{
                      width: 32,
                      height: 32,
                      borderRadius: 16,
                      alignItems: "center",
                      justifyContent: "center",
                      backgroundColor: t.brandSoft,
                    }}
                  >
                    <Icon name={icon} size={16} color={t.brandText} />
                  </View>
                  {index < steps.length - 1 && (
                    <View
                      aria-hidden
                      style={{
                        width: 2,
                        flex: 1,
                        minHeight: 24,
                        backgroundColor: t.lineStrong,
                        opacity: 0.5,
                        marginVertical: 4,
                      }}
                    />
                  )}
                </View>
                <View
                  style={{
                    flex: 1,
                    gap: 2,
                    paddingBottom: index < steps.length - 1 ? 16 : 0,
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
                    {title}
                  </Text>
                  <BodyText muted>{text}</BodyText>
                </View>
              </View>
            ))}
          </Card>
        </View>
      </View>
    </>
  );
}
export function RecordsPanel(
  context: Context & {
    onNavigate?: Navigate;
    initialCategory?: Category;
    initialSearch?: string;
  },
) {
  const { api, run, busy, live, onNavigate } = context;
  const data = useWorkspaceData();
  const styles = useStyles();
  const t = useTheme();
  const viewportWidth = useWindowDimensions().width;
  const table = viewportWidth >= 1100;
  const compactSearch = viewportWidth < 600;
  const [records, setRecords] = useState<MedicalDocument[]>([]),
    [more, setMore] = useState(false),
    [search, setSearch] = useState(context.initialSearch ?? ""),
    // The category chips narrow the records already loaded; hospital and dates are asked of the server.
    [category, setCategory] = useState<string>(context.initialCategory ?? ""),
    [hospital, setHospital] = useState(""),
    [from, setFrom] = useState(""),
    [to, setTo] = useState(""),
    [detail, setDetail] = useState<MedicalDocument>(),
    [filtersOpen, setFiltersOpen] = useState(false);
  async function load(append = false) {
    const r = await api.records({
      limit: 20,
      offset: append ? records.length : 0,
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
  useEffect(() => {
    if (!data.documentsReady) return;
    // The documents API is authoritative for aggregate document status.
    // Extraction-job completion does not imply aggregate completion.
    const byId = new Map(data.documents.map((doc) => [doc.id, doc.processing_status]));
    setRecords((previous) => {
      let changed = false;
      const next = previous.map((record) => {
        const status = byId.get(record.id);
        if (status === undefined || status === record.processing_status) return record;
        changed = true;
        return { ...record, processing_status: status };
      });
      return changed ? next : previous;
    });
    setDetail((previous) => {
      if (!previous) return previous;
      const status = byId.get(previous.id);
      return status !== undefined && status !== previous.processing_status
        ? { ...previous, processing_status: status }
        : previous;
    });
  }, [data.documents, data.documentsReady]);
  // Hospital and date filters are tucked away; this tells the person when some are still applied.
  const hidden = [hospital, from, to].filter(Boolean).length;
  const count = (c: Category) => records.filter((d) => d.category === c).length;
  const shown = searchLoaded(records, search)
    .filter((d) => !category || d.category === category)
    .sort((a, b) => b.sort_date.localeCompare(a.sort_date));
  const columns = { icon: 44, gap: 14 };
  return (
    <>
      <PageHeader
        title="Records"
        subtitle="Every original you have uploaded. Open a record to see its details, source and integrity check."
      >
        <Button
          title="Upload"
          icon="upload"
          onPress={() => onNavigate?.("Upload")}
        />
      </PageHeader>
      <Card flush>
        <View style={{ padding: 20, gap: 14 }}>
          <View
            style={{
              flexDirection: compactSearch ? "column" : "row",
              flexWrap: "wrap",
              gap: 10,
              alignItems: compactSearch ? "stretch" : "center",
            }}
          >
            <View style={{
              flex: compactSearch ? undefined : 1,
              width: compactSearch ? "100%" : undefined,
              minWidth: compactSearch ? 0 : 180,
            }}>
              <Field
                label="Search loaded records"
                hideLabel
                placeholder="Search by test, medicine or hospital"
                leadingIcon="search"
                value={search}
                onChange={setSearch}
              />
            </View>
            <View style={{ flexShrink: 0 }}>
              <Button
                title={
                  filtersOpen
                    ? "Hide filters"
                    : hidden
                      ? `Filters · ${hidden}`
                      : "Filters"
                }
                variant="secondary"
                icon="sliders"
                onPress={() => setFiltersOpen((open) => !open)}
              />
            </View>
          </View>
          <Choices
            label="Category filter"
            hideLabel
            value={category}
            values={{
              "": `All ${records.length}`,
              lab_report: `Lab report ${count("lab_report")}`,
              prescription: `Prescription ${count("prescription")}`,
              other_medical_document: `Other ${count("other_medical_document")}`,
            }}
            onChange={setCategory}
          />
          {filtersOpen && (
            <View style={{ gap: 12 }}>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
                <View style={{ flex: 1, minWidth: 200 }}>
                  <Field
                    label="Hospital filter"
                    value={hospital}
                    onChange={setHospital}
                  />
                </View>
                <View style={{ flex: 1, minWidth: 150 }}>
                  <Field
                    label="Uploaded from (e.g. 2026-11-09)"
                    value={from}
                    onChange={setFrom}
                    trailingIcon="calendar"
                  />
                </View>
                <View style={{ flex: 1, minWidth: 150 }}>
                  <Field
                    label="Uploaded to (e.g. 2026-11-09)"
                    value={to}
                    onChange={setTo}
                    trailingIcon="calendar"
                  />
                </View>
              </View>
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
              </View>
            </View>
          )}
        </View>
        {!records.length && busy && (
          <View style={{ padding: 20, borderTopWidth: 1, borderColor: t.line }}>
            <Skeleton lines={4} />
          </View>
        )}
        {!!records.length && (
          <>
            <View
              style={{
                flexDirection: "row",
                flexWrap: "wrap",
                justifyContent: "space-between",
                gap: 8,
                paddingHorizontal: 20,
                paddingVertical: 12,
                borderTopWidth: 1,
                borderColor: t.line,
              }}
            >
              <BodyText muted>
                {shown.length} of {records.length}{" "}
                {records.length === 1 ? "record" : "records"}
              </BodyText>
              <BodyText muted>Newest document first</BodyText>
            </View>
            {table && (
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: columns.gap,
                  paddingHorizontal: 20,
                  paddingVertical: 10,
                  backgroundColor: t.surface2,
                  borderTopWidth: 1,
                  borderColor: t.line,
                }}
              >
                <View style={{ width: columns.icon }} />
                {(
                  [
                    ["RECORD", 2.4],
                    ["HOSPITAL OR LAB", 1.6],
                    ["TYPE", 1.1],
                    ["DOCUMENT DATE", 1.1],
                  ] as [string, number][]
                ).map(([label, flex]) => (
                  <View key={label} style={{ flex }}>
                    <Eyebrow strong>{label}</Eyebrow>
                  </View>
                ))}
                <View style={{ width: 18 }} />
              </View>
            )}
            {shown.map((d) => (
              <RecordRow
                key={d.id}
                d={d}
                busy={busy}
                table={table}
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
          </>
        )}
        {!records.length && !busy && (
          <EmptyState title="No records">
            No available records match the filters.
          </EmptyState>
        )}
      </Card>
      {more && (
        <View style={{ flexDirection: "row" }}>
          <Button
            title="Load more records"
            disabled={busy}
            onPress={() => void run(() => load(true))}
          />
        </View>
      )}
      {detail && (
        <RecordSheet
          context={context}
          document={detail}
          onClose={() => setDetail(undefined)}
          onRemoved={() =>
            setRecords((previous) =>
              previous.filter((record) => record.id !== detail.id),
            )
          }
        />
      )}
    </>
  );
}
/** One document in the library list. The whole row opens the record. Wide windows show it as table columns. */
function RecordRow({
  d,
  busy,
  table,
  onOpen,
}: {
  d: MedicalDocument;
  busy: boolean;
  table: boolean;
  onOpen: () => void;
}) {
  const t = useTheme();
  const look = categoryLook(t, d.category);
  const date = d.document_date
    ? formatDisplayDate(d.document_date)
    : formatDisplayDate(d.uploaded_at);
  const subtitle = formatDocSubtitle(d.content_type, d.size_bytes);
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
          backgroundColor: look.box,
        }}
      >
        <Icon name={look.icon} size={20} color={look.ink} />
      </View>
      {table ? (
        <>
          <View style={{ flex: 2.4, minWidth: 0, gap: 4 }}>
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
            <View
              style={{ flexDirection: "row", alignItems: "center", gap: 8 }}
            >
              <Text
                style={{ fontFamily: fonts.body, fontSize: 13, color: t.ink2 }}
              >
                {subtitle}
              </Text>
              {d.processing_status !== "completed" && (
                <Pill tone={statusTone(d.processing_status)}>
                  {d.processing_status}
                </Pill>
              )}
            </View>
          </View>
          <Text
            numberOfLines={1}
            style={{
              flex: 1.6,
              fontFamily: fonts.body,
              fontSize: 14,
              color: t.ink2,
            }}
          >
            {d.hospital_name}
          </Text>
          <View style={{ flex: 1.1, alignItems: "flex-start" }}>
            <RecordBadge category={d.category} />
          </View>
          <Text
            style={{
              flex: 1.1,
              fontFamily: fonts.body,
              fontSize: 14,
              color: t.ink2,
            }}
          >
            {date}
            {d.document_date ? "" : " (uploaded)"}
          </Text>
        </>
      ) : (
        <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
          <Text
            numberOfLines={2}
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
            numberOfLines={2}
            style={{
              fontFamily: fonts.body,
              fontSize: 13,
              lineHeight: 19,
              color: t.ink2,
            }}
          >
            {[subtitle, d.hospital_name].filter(Boolean).join(" · ")}
          </Text>
          <View
            style={{
              flexDirection: "row",
              flexWrap: "wrap",
              alignItems: "center",
              gap: 6,
            }}
          >
            <RecordBadge category={d.category} />
            {d.processing_status !== "completed" && (
              <Pill tone={statusTone(d.processing_status)}>
                {d.processing_status}
              </Pill>
            )}
            <Text
              style={{
                fontFamily: fonts.body,
                fontSize: 12.5,
                color: t.ink3,
              }}
            >
              {date}
            </Text>
          </View>
        </View>
      )}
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
}: {
  document: MedicalDocument;
  onRemoved: () => void;
} & Context) {
  const data = useWorkspaceData();
  const [processing, setProcessing] = useState<Processing>(),
    [summary, setSummary] = useState<Summary>(),
    [job, setJob] = useState<{ id: string; status: string }>(),
    [hospital, setHospital] = useState(d.hospital_name),
    [date, setDate] = useState(d.document_date ?? ""),
    [dateError, setDateError] = useState(""),
    [category, setCategory] = useState<Category>(d.category),
    [removed, setRemoved] = useState(false),
    [erasure, setErasure] = useState<ErasurePolicy>(),
    [editOpen, setEditOpen] = useState(false),
    [ragIndexResult, setRagIndexResult] = useState<{
      indexed_chunks: number;
      embedding_model: string;
      mode: string;
    }>(),
    [summaryOpen, setSummaryOpen] = useState(false),
    [technicalOpen, setTechnicalOpen] = useState(false);
  // Two independent server-owned states: aggregate document status and extraction-job status.
  const [documentStatus, setDocumentStatus] = useState(d.processing_status);
  useEffect(() => {
    setDocumentStatus(d.processing_status);
  }, [d.processing_status]);
  const syncExtractionStatus = async (explicitRefresh = false) => {
    const next = (await api.processing(d.id)).processing;
    if (!live()) return;
    setProcessing(next);
    if (explicitRefresh) {
      const freshDocument = (await api.record(d.id)).document;
      if (!live()) return;
      setDocumentStatus(freshDocument.processing_status);
      data.refreshDocuments();
    }
  };
  useEffect(() => {
    void run(() => syncExtractionStatus(false));
  }, []);
  if (removed)
    return (
      <Card>
        <BodyText>
          Record access removed.{" "}
          {erasure?.scheduled
            ? erasureSentence(erasure)
            : "Retention policy remains pending; original erasure is not claimed."}
        </BodyText>
      </Card>
    );
  const t = useTheme();
  // The document API owns this status; it is never inferred from extraction.
  const docStatus = documentStatus;
  return (
    <View style={{ gap: 22 }}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        <Pill tone="brand">{d.category_label}</Pill>
        <Pill tone={statusTone(docStatus)}>Document: {docStatus}</Pill>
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
      </Section>
      <View style={{ gap: 12 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            technicalOpen
              ? "Collapse Technical file information"
              : "Expand Technical file information"
          }
          accessibilityState={{ expanded: technicalOpen }}
          onPress={() => setTechnicalOpen((open) => !open)}
          style={({ pressed }) => ({
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            minHeight: 44,
            paddingVertical: 10,
            borderTopWidth: 1,
            borderColor: t.line,
            opacity: pressed ? 0.7 : 1,
          })}
        >
          <Text
            style={{
              fontFamily: fonts.body,
              fontSize: 14,
              fontWeight: "700",
              color: t.ink,
            }}
          >
            Technical file information
          </Text>
          <View
            aria-hidden
            pointerEvents="none"
            style={{
              transform: [
                { rotate: technicalOpen ? "90deg" : "0deg" },
              ],
            }}
          >
            <Icon name="chevron" size={18} color={t.ink2} />
          </View>
        </Pressable>
        {technicalOpen && (
          <View style={{ gap: 12 }}>
            <Detail label="File type" value={d.content_type} />
            <Detail label="Size" value={d.size_bytes + " bytes"} />
            <Detail label="SHA-256" value={d.sha256} mono />
          </View>
        )}
      </View>
      <Section title="Processing">
        <BodyText>
          Text extraction: {processing?.status ?? "Not loaded"}
          {processing?.failure_code
            ? ` · ${processing.failure_code.replaceAll("_", " ")}`
            : ""}
        </BodyText>
        <BodyText muted>
          Extraction completion does not mean overall document processing or AI summary generation is complete.
        </BodyText>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
          <Button
            title="Refresh processing status"
            secondary
            disabled={busy}
            onPress={() => void run(() => syncExtractionStatus(true))}
          />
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
        </View>
        {!processing?.retry_allowed && (
          <BodyText muted>
            Retry is not currently approved or available for this source.
          </BodyText>
        )}
      </Section>
      <Section title="AI Search">
        <BodyText muted>
          Prepare this document for evidence-based questions in Ask Records.
          Text extraction and AI search indexing are separate operations.
        </BodyText>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
          <Button
            title="Prepare for AI Search"
            secondary
            disabled={busy || processing?.status !== "completed"}
            onPress={() =>
              void run(async () => {
                setRagIndexResult(undefined);
                const response = await api.indexForRag(d.id);
                if (live()) setRagIndexResult(response.result);
              }, "Document prepared for AI search.")
            }
          />
        </View>
        {ragIndexResult && (
          <View style={{ gap: 6 }}>
            <BodyText>
              AI search indexing completed: {ragIndexResult.indexed_chunks} chunks.
            </BodyText>
            <BodyText muted>
              Embedding model: {ragIndexResult.embedding_model}
            </BodyText>
            <BodyText muted>
              Mode: {ragIndexResult.mode}
            </BodyText>
          </View>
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
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={editOpen ? "Collapse Edit details" : "Expand Edit details"}
        accessibilityState={{ expanded: editOpen }}
        onPress={() => setEditOpen((open) => !open)}
        style={{
          flexDirection: "row",
          justifyContent: "space-between",
          alignItems: "center",
          minHeight: 48,
          paddingVertical: 12,
          borderTopWidth: 1,
          borderColor: t.line,
        }}
      >
        <CardTitle>Edit details</CardTitle>
        <View style={{ transform: [{ rotate: editOpen ? "90deg" : "0deg" }] }}>
          <Icon name="chevron" size={18} color={t.ink2} />
        </View>
      </Pressable>
      {editOpen && (
      <View style={{ gap: 12 }}>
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
      </View>
      )}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={summaryOpen ? "Collapse Report summary" : "Expand Report summary"}
        accessibilityState={{ expanded: summaryOpen }}
        onPress={() => setSummaryOpen((open) => !open)}
        style={{
          flexDirection: "row",
          justifyContent: "space-between",
          alignItems: "center",
          minHeight: 48,
          paddingVertical: 12,
          borderTopWidth: 1,
          borderColor: t.line,
        }}
      >
        <CardTitle>Report summary</CardTitle>
        <View style={{ transform: [{ rotate: summaryOpen ? "90deg" : "0deg" }] }}>
          <Icon name="chevron" size={18} color={t.ink2} />
        </View>
      </Pressable>
      {summaryOpen && (
      <View style={{ gap: 12 }}>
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
      </View>
      )}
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
export function TimelinePanel(context: Context) {
  const { api, run, busy } = context;
  const t = useTheme();
  const viewportWidth = useWindowDimensions().width;
  const wide = viewportWidth >= 1180;
  const compactTimeline = viewportWidth < 600;
  const [timeline, setTimeline] = useState<Timeline>(),
    [source, setSource] = useState<MedicalDocument>(),
    [filter, setFilter] = useState("");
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
  const all = timeline?.entries ?? [];
  const entries = all.filter((e) => !filter || e.document.category === filter);
  // Group by year (taken from event_date), keeping the server's newest-first order.
  const years: { year: string; entries: TimelineEntry[] }[] = [];
  for (const e of entries) {
    const year = e.event_date.slice(0, 4);
    const last = years[years.length - 1];
    if (last && last.year === year) last.entries.push(e);
    else years.push({ year, entries: [e] });
  }
  const dates = all.map((e) => e.event_date).sort();
  const fallbacks = all.filter((e) => e.date_source !== "document_date").length;
  const hospitals = new Set(all.map((e) => e.document.hospital_name)).size;
  return (
    <>
      <PageHeader
        title="Timeline"
        subtitle="Your records in the order they happened, by document date."
      >
        <Choices
          label="Filter timeline"
          hideLabel
          value={filter}
          values={{
            "": "Everything",
            lab_report: "Lab report",
            prescription: "Prescription",
            other_medical_document: "Other",
          }}
          onChange={setFilter}
        />
      </PageHeader>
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
            minWidth: 0,
            gap: 4,
          }}
        >
          {!timeline && busy && (
            <Card>
              <Skeleton lines={4} />
            </Card>
          )}
          {years.map(({ year, entries: group }) => (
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
                  style={{
                    fontFamily: fonts.body,
                    fontSize: 13,
                    color: t.ink3,
                  }}
                >
                  {group.length} {group.length === 1 ? "record" : "records"}
                </Text>
              </View>
              {group.map((e, i) => {
                const look = categoryLook(t, e.document.category);
                const when = dayMonth(e.event_date);
                const fallback = e.date_source !== "document_date";
                const monthStart =
                  i === 0 ||
                  group[i - 1].event_date.slice(0, 7) !==
                    e.event_date.slice(0, 7);
                const monthLabel = new Date(
                  e.event_date.slice(0, 10) + "T00:00:00Z",
                ).toLocaleDateString("en-US", {
                  month: "long",
                  timeZone: "UTC",
                });
                return (
                  <React.Fragment key={e.source_document_id}>
                    {monthStart && (
                      <View
                        style={{
                          paddingTop: i === 0 ? 4 : 14,
                          paddingBottom: 6,
                          paddingLeft: compactTimeline ? 2 : 8,
                        }}
                      >
                        <Text
                          accessibilityRole="header"
                          style={{
                            fontFamily: fonts.body,
                            fontSize: 12,
                            fontWeight: "700",
                            letterSpacing: 1,
                            color: t.brandText,
                            textTransform: "uppercase",
                          }}
                        >
                          {monthLabel}
                        </Text>
                      </View>
                    )}
                    <View style={{ flexDirection: "row", gap: 12 }}>
                    <View
                      style={{
                        width: 44,
                        alignItems: "flex-end",
                        paddingTop: 14,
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
                        {when.day}
                      </Text>
                      <Text
                        style={{
                          fontFamily: fonts.body,
                          fontSize: 12,
                          color: t.ink3,
                        }}
                      >
                        {when.month}
                      </Text>
                    </View>
                    {/* The rail: a circle with the category icon, and a line down to the next entry. */}
                    <View style={{ width: 36, alignItems: "center" }}>
                      <View
                        aria-hidden
                        style={{
                          position: "absolute",
                          top: 0,
                          left: 17,
                          width: 2,
                          backgroundColor: t.line,
                          bottom: 0,
                        }}
                      />
                      <View
                        aria-hidden
                        style={{
                          marginTop: 12,
                          width: 36,
                          height: 36,
                          borderRadius: 18,
                          alignItems: "center",
                          justifyContent: "center",
                          backgroundColor: look.box,
                          borderWidth: 2,
                          borderColor: t.surface,
                        }}
                      >
                        <Icon name={look.icon} size={16} color={look.ink} />
                      </View>
                    </View>
                    <View style={{ flex: 1, minWidth: 0, paddingBottom: 12 }}>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Open timeline source"
                        accessibilityState={{ disabled: busy }}
                        disabled={busy}
                        onPress={() =>
                          void run(async () =>
                            setSource(
                              (await api.record(e.source_document_id)).document,
                            ),
                          )
                        }
                        style={(state) => {
                          const h = state as {
                            hovered?: boolean;
                            focused?: boolean;
                          };
                          return [
                            {
                              gap: 6,
                              padding: 16,
                              borderRadius: radius.md,
                              borderWidth: 1,
                              borderColor: h.hovered ? t.lineStrong : t.line,
                              backgroundColor: t.surface,
                            },
                            h.focused && focusRing(t),
                          ];
                        }}
                      >
                        <View
                          style={{
                            flexDirection: compactTimeline ? "column" : "row",
                            alignItems: "flex-start",
                            justifyContent: "space-between",
                            gap: 10,
                          }}
                        >
                          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                            <Text
                              numberOfLines={2}
                              style={{
                                fontFamily: fonts.body,
                                fontSize: 15,
                                lineHeight: 21,
                                fontWeight: "600",
                                color: t.ink,
                              }}
                            >
                              {e.document.original_filename}
                            </Text>
                            <Text
                              numberOfLines={2}
                              style={{
                                fontFamily: fonts.body,
                                fontSize: 13,
                                lineHeight: 19,
                                color: t.ink2,
                              }}
                            >
                              {e.document.hospital_name}
                            </Text>
                          </View>
                          <View style={{ alignSelf: "flex-start" }}>
                            <RecordBadge category={e.document.category} />
                          </View>
                        </View>
                        <BodyText muted>
                          {e.date_source === "document_date"
                            ? "Document date"
                            : "Upload date used"}{" "}
                          · {e.document.processing_status}
                        </BodyText>
                        {fallback && (
                          <View style={{ flexDirection: "row" }}>
                            <Pill tone="high">Upload date</Pill>
                          </View>
                        )}
                      </Pressable>
                    </View>
                    </View>
                  </React.Fragment>
                );
              })}
            </View>
          ))}
          {timeline && !entries.length && (
            <Card>
              <EmptyState title="Nothing on the timeline yet">
                {all.length
                  ? "No records of this type."
                  : "No available timeline records."}
              </EmptyState>
            </Card>
          )}
          {timeline?.pagination.has_more && (
            <View style={{ flexDirection: "row" }}>
              <Button
                title="Load more timeline entries"
                disabled={busy}
                onPress={() => void run(() => load(true))}
              />
            </View>
          )}
        </View>
        <View
          style={{
            flex: wide ? 1 : undefined,
            width: wide ? undefined : "100%",
            minWidth: 0,
          }}
        >
          <Card>
            <CardTitle>Chronology summary</CardTitle>
            {!timeline && <Skeleton lines={3} />}
            {!!timeline && !all.length && (
              <BodyText muted>Nothing to summarise yet.</BodyText>
            )}
            {!!all.length && (
              <>
                <BodyText>
                  {all.length} {all.length === 1 ? "record" : "records"}
                  {timeline?.pagination.has_more ? " loaded so far" : ""}, from{" "}
                  {formatDisplayDate(dates[0])} to{" "}
                  {formatDisplayDate(dates[dates.length - 1])}, across {hospitals}{" "}
                  {hospitals === 1 ? "hospital or lab" : "hospitals and labs"}.
                </BodyText>
                {!!fallbacks && (
                  <BodyText muted>
                    {fallbacks}{" "}
                    {fallbacks === 1 ? "record uses" : "records use"} the upload
                    date because no document date was given.
                  </BodyText>
                )}
              </>
            )}
            <BodyText muted>
              Trend lines for a single test will appear once lab values are
              available in structured form. Today your reports are stored as
              documents, not as numbers.
            </BodyText>
          </Card>
        </View>
      </View>
      {source && (
        <RecordSheet
          context={context}
          document={source}
          onClose={() => setSource(undefined)}
        />
      )}
    </>
  );
}
export function HistoryPanel(context: Context & { onNavigate?: Navigate }) {
  const { api, run, busy } = context;
  const t = useTheme();
  const wide = useWindowDimensions().width >= 1000;
  const data = useWorkspaceData();
  // The latest summary opened in this session is shown again when you come back to this screen.
  const latest = data.summaries[0];
  const [id, setId] = useState(latest?.id ?? ""),
    [history, setHistory] = useState<History | undefined>(latest?.data),
    [sourceCount, setSourceCount] = useState<number | undefined>(
      latest?.sourceCount,
    ),
    [openedAt, setOpenedAt] = useState<string | undefined>(latest?.at),
    [source, setSource] = useState<MedicalDocument>();
  const show = (summary: {
    id: string;
    data: History;
    sourceCount?: number;
    resetOpenedAt?: boolean;
  }) => {
    const resolvedSourceCount =
      summary.sourceCount ??
      data.summaries.find((s) => s.id === summary.id)?.sourceCount ??
      (summary.id === id ? sourceCount : undefined);
    setId(summary.id);
    setHistory(summary.data);
    setSourceCount(resolvedSourceCount);
    setOpenedAt((previous) =>
      summary.resetOpenedAt ? new Date().toISOString() : (previous ?? new Date().toISOString()),
    );
    data.saveSummary({
      id: summary.id,
      data: summary.data,
      sourceCount: resolvedSourceCount,
    });
  };
  return (
    <>
      <PageHeader
        title="Summaries"
        subtitle="A plain-language history built only from your uploaded reports."
      >
        {!!id && (
          <Button
            title="Refresh history summary"
            secondary
            disabled={busy}
            onPress={() =>
              void run(async () =>
                show({ id, data: (await api.history(id)).history }),
              )
            }
          />
        )}
        <Button
          title="Request history summary"
          icon="refresh"
          disabled={busy}
          onPress={() => {
            void run(async () => {
              const result = await api.requestHistory();
              const loaded = (await api.history(result.history.id)).history;
              show({
                id: result.history.id,
                data: loaded,
                sourceCount: result.history.source_count,
                resetOpenedAt: true,
              });
            });
          }}
        />
      </PageHeader>
      <View
        style={{
          flexDirection: wide ? "row" : "column",
          gap: 16,
          alignItems: "flex-start",
        }}
      >
        <View
          style={{
            flex: wide ? 1.7 : undefined,
            width: wide ? undefined : "100%",
            minWidth: 0,
            gap: 16,
          }}
        >
          {!history && busy && (
            <Card>
              <Skeleton lines={5} />
            </Card>
          )}
          {!history && !busy && (
            <Card>
              {wide ? (
                <EmptyState title="No summary yet">
                  Request a history summary to build one from your reports.
                </EmptyState>
              ) : (
                <View style={{ gap: 8, paddingVertical: 10 }}>
                  <Text
                    style={{
                      fontFamily: fonts.body,
                      fontSize: 16,
                      fontWeight: "600",
                      color: t.ink,
                    }}
                  >
                    No summary yet
                  </Text>
                  <BodyText muted>
                    Request a history summary using your uploaded medical
                    reports. Supported findings will link to their source records.
                  </BodyText>
                </View>
              )}
            </Card>
          )}
          {history && (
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
                History summary
              </Text>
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
                  <Pill tone={statusTone(history.status)}>
                    {history.status}
                  </Pill>
                )}
              </View>
              <BodyText muted>
                {openedAt
                  ? `Opened ${new Date(openedAt).toLocaleString()}`
                  : ""}
                {sourceCount ? ` · ${sourceCount} source records` : ""}
                {` · ${history.entries.length} ${history.entries.length === 1 ? "section" : "sections"}`}
              </BodyText>
              {history.status === "failed" && (
                <BodyText>
                  Summary processing failed. No completed history is available.
                </BodyText>
              )}
              {history.entries.map((e, index) => (
                <View
                  key={e.source_document_id}
                  style={{
                    gap: 10,
                    padding: 14,
                    borderRadius: radius.md,
                    backgroundColor: t.surface2,
                    borderWidth: 1,
                    borderColor: t.line,
                  }}
                >
                  <View
                    style={{
                      flexDirection: "row",
                      flexWrap: "wrap",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 6,
                    }}
                  >
                    <View style={{ gap: 5, flex: 1, minWidth: 0 }}>
                      <Text
                        accessibilityRole="header"
                        style={{
                          fontFamily: fonts.body,
                          fontSize: 14,
                          fontWeight: "700",
                          color: t.ink,
                        }}
                      >
                        {`Finding ${index + 1}`}
                      </Text>
                      <Text
                        style={{
                          fontFamily: fonts.body,
                          fontSize: 12,
                          color: t.ink2,
                        }}
                      >
                        {formatDisplayDate(e.date)} ·{" "}
                        {e.date_source === "document_date"
                          ? "Document date"
                          : "Upload date used"}
                      </Text>
                    </View>
                    <Pill tone="brand">Source Finding</Pill>
                  </View>
                  <View
                    style={{
                      paddingVertical: 10,
                      paddingHorizontal: 12,
                      borderLeftWidth: 3,
                      borderLeftColor: t.brand,
                      borderRadius: 6,
                      backgroundColor: t.surface,
                    }}
                  >
                    <BodyText>
                      {e.text ?? "Insufficient supported evidence."}
                    </BodyText>
                  </View>
                  <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "flex-start", paddingTop: 2 }}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Check history source [${index + 1}]`}
                      accessibilityState={{ disabled: busy }}
                      disabled={busy}
                      onPress={() =>
                        void run(async () => {
                          const record = (
                            await api.record(e.source_document_id)
                          ).document;
                          setSource(record);
                        })
                      }
                      style={(state) => {
                        const h = state as { hovered?: boolean; focused?: boolean; pressed?: boolean };
                        return [
                          {
                            flexDirection: "row" as const,
                            alignItems: "center" as const,
                            gap: 6,
                            minHeight: 36,
                            minWidth: 44,
                            paddingHorizontal: 12,
                            paddingVertical: 6,
                            borderRadius: radius.sm,
                            borderWidth: 1,
                            borderColor: h.hovered ? t.brand : t.lineStrong,
                            backgroundColor: h.hovered ? t.surface : t.surface,
                            transform: [{ scale: h.pressed ? 0.98 : 1 }],
                          },
                          h.focused && focusRing(t),
                        ];
                      }}
                    >
                      <Icon name="file" size={14} color={t.brandText} />
                      <Text
                        style={{
                          fontFamily: fonts.body,
                          fontSize: 13,
                          fontWeight: "600",
                          color: t.brandText,
                        }}
                      >
                        {`Source [${index + 1}]`}
                      </Text>
                    </Pressable>
                  </View>
                </View>
              ))}
              {!history.entries.length && (
                <BodyText>No completed source sections yet.</BodyText>
              )}
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "flex-start",
                  gap: 10,
                  padding: 14,
                  borderRadius: radius.md,
                  backgroundColor: t.surface2,
                  marginTop: 6,
                }}
              >
                <Icon name="info" size={18} color={t.brandText} />
                <View style={{ flex: 1, gap: 4 }}>
                  <Text
                    style={{
                      fontFamily: fonts.body,
                      fontSize: 14,
                      fontWeight: "700",
                      color: t.ink,
                    }}
                  >
                    Not inferred
                  </Text>
                  {history.limitations?.length ? (
                    history.limitations.map((l) => (
                      <BodyText key={l} muted>
                        {l}
                      </BodyText>
                    ))
                  ) : (
                    <BodyText muted>
                      Unsupported or contradictory evidence is not guessed or filled in.
                    </BodyText>
                  )}
                </View>
              </View>
            </Card>
          )}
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
            <CardTitle>How this is written</CardTitle>
            <CanList
              items={[
                { ok: true, text: "Repeats what your uploaded reports say." },
                {
                  ok: true,
                  text: "Links each point to the record it came from.",
                },
                {
                  ok: false,
                  text: "No guessing when the evidence is missing.",
                },
                { ok: false, text: "No diagnosis and no treatment advice." },
              ]}
            />
          </Card>
          <Card>
            <CardTitle>Earlier summaries</CardTitle>
            {!data.summaries.length && (
              <BodyText muted>
                Summaries you open in this session are listed here.
              </BodyText>
            )}
            {data.summaries.map((summary) => (
              <Pressable
                key={summary.id}
                accessibilityRole="button"
                accessibilityLabel={
                  "Open summary from " + formatDisplayDate(summary.at)
                }
                disabled={busy}
                onPress={() =>
                  void run(async () =>
                    show({
                      id: summary.id,
                      data: (await api.history(summary.id)).history,
                      sourceCount: summary.sourceCount,
                    }),
                  )
                }
                style={(state) => [
                  {
                    flexDirection: "row" as const,
                    alignItems: "center" as const,
                    justifyContent: "space-between" as const,
                    gap: 10,
                    padding: 10,
                    borderRadius: radius.md,
                    backgroundColor: (state as { hovered?: boolean }).hovered
                      ? t.surface2
                      : "transparent",
                  },
                ]}
              >
                <View style={{ flex: 1 }}>
                  <Text
                    style={{
                      fontFamily: fonts.body,
                      fontSize: 14,
                      fontWeight: "600",
                      color: t.ink,
                    }}
                  >
                    {formatDisplayDate(summary.at)}
                  </Text>
                  <Text
                    style={{
                      fontFamily: fonts.body,
                      fontSize: 12.5,
                      color: t.ink3,
                    }}
                  >
                    {summary.data.entries.length}{" "}
                    {summary.data.entries.length === 1 ? "section" : "sections"}
                    {summary.sourceCount
                      ? ` · ${summary.sourceCount} ${summary.sourceCount === 1 ? "record" : "records"}`
                      : ""}
                  </Text>
                </View>
                {summary.id === id && <Pill tone="ok">Current</Pill>}
              </Pressable>
            ))}
          </Card>
        </View>
      </View>
      {source && (
        <RecordSheet
          context={context}
          document={source}
          onClose={() => setSource(undefined)}
        />
      )}
    </>
  );
}
// Suggested questions. They only fill in the question box; the server decides whether the records can answer them.
const suggestions = [
  "What was my latest glucose result?",
  "What is my haemoglobin level?",
  "Which medicines or reports do I have?",
];
// The server accepts at most 1000 bytes; counting bytes keeps longer text in other scripts from being refused.
const questionBytes = (q: string) =>
  typeof TextEncoder !== "undefined"
    ? new TextEncoder().encode(q).length
    : q.length;
export function RagPanel({ api, run, busy, live, initialQuestion }: Context & { initialQuestion?: string }) {
  useEffect(() => () => closeCitationPreview(), []);
  const t = useTheme();
  const wide = useWindowDimensions().width >= 1180;
  const data = useWorkspaceData();
  // A question typed on Home only fills the box. Nothing is sent until the patient presses Send.
  const [question, setQuestion] = useState(initialQuestion ?? ""),
    // The question that was actually sent, so the conversation does not change while you type the next one.
    [asked, setAsked] = useState(""),
    [result, setResult] = useState<RagResult>();
  const insufficient = result?.status === "insufficient";
  const tooLong = questionBytes(question) > 1000;
  const canSend = !busy && !!question.trim() && !tooLong;
  const send = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    setResult(undefined);
    setAsked(trimmed);
    void run(async () => setResult((await api.ask(trimmed)).result));
  };
  const hospitals = new Set(data.documents.map((d) => d.hospital_name)).size;
  return (
    <>
      <PageHeader
        title="Ask your records"
        subtitle="Ask a factual question. Answers come only from documents you have uploaded and show where they came from."
      />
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
                  <Icon name="summaries" size={18} color={t.brandText} />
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
                  {!!result.citations.length && (
                    <View
                      style={{
                        gap: 10,
                        padding: 12,
                        borderRadius: radius.md,
                        backgroundColor: t.surface2,
                        borderWidth: 1,
                        borderColor: t.line,
                      }}
                    >
                      <Eyebrow strong>SOURCES</Eyebrow>
                      {result.citations.map((c) => (
                        <View
                          key={c.id}
                          style={{
                            gap: 6,
                            padding: 12,
                            borderRadius: radius.md,
                            backgroundColor: t.surface,
                            borderWidth: 1,
                            borderColor: t.line,
                          }}
                        >
                          <BodyText>
                            {c.id} · {c.document_name}
                          </BodyText>
                          <BodyText muted>
                            {c.document_date ?? c.upload_date?.slice(0, 10)} ·{" "}
                            {c.page === null
                              ? "Page unavailable"
                              : `Page ${c.page}`}
                          </BodyText>
                          <BodyText>“{c.quote}”</BodyText>
                          <View style={{ flexDirection: "row" }}>
                            <Button
                              title={"Check citation " + c.id}
                              variant="soft"
                              disabled={busy}
                              onPress={() =>
                                void run(async () => {
                                  const record = (
                                    await api.record(c.document_id)
                                  ).document;
                                  if (!live()) return;
                                  const blob = await api.original(c.document_id);
                                  if (!live()) return;
                                  await previewCitationOriginal(
                                    blob,
                                    record,
                                    live,
                                    c.page,
                                    c.quote,
                                  );
                                })
                              }
                            />
                          </View>
                        </View>
                      ))}
                    </View>
                  )}
                  {!result.citations.length && (
                    <BodyText>No supporting citations available.</BodyText>
                  )}
                </View>
              </View>
            )}
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {suggestions.map((text) => (
                <Pressable
                  key={text}
                  accessibilityRole="button"
                  accessibilityLabel={"Ask: " + text}
                  disabled={busy}
                  onPress={() => {
                    setQuestion(text);
                    send(text);
                  }}
                  style={(state) => [
                    {
                      minHeight: 36,
                      justifyContent: "center" as const,
                      paddingHorizontal: 12,
                      borderRadius: 999,
                      borderWidth: 1,
                      borderColor: (state as { hovered?: boolean }).hovered
                        ? t.brand
                        : t.lineStrong,
                      backgroundColor: t.surface,
                      opacity: busy ? 0.5 : 1,
                    },
                  ]}
                >
                  <Text
                    style={{
                      fontFamily: fonts.body,
                      fontSize: 13.5,
                      fontWeight: "600",
                      color: t.ink2,
                    }}
                  >
                    {text}
                  </Text>
                </Pressable>
              ))}
            </View>
            <View
              style={{ flexDirection: "row", alignItems: "flex-end", gap: 10 }}
            >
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
                  onEnter={() => canSend && send(question)}
                />
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Ask my records"
                accessibilityState={{ disabled: !canSend }}
                disabled={!canSend}
                onPress={() => send(question)}
                style={(state) => [
                  {
                    width: 48,
                    height: 48,
                    borderRadius: 12,
                    alignItems: "center" as const,
                    justifyContent: "center" as const,
                    backgroundColor: (state as { hovered?: boolean }).hovered
                      ? t.brandHover
                      : t.brand,
                    opacity: canSend ? 1 : 0.45,
                  },
                  (state as { focused?: boolean }).focused && focusRing(t),
                ]}
              >
                <Icon name="send" size={20} color={t.brandInk} />
              </Pressable>
            </View>
            <View
              style={{
                flexDirection: "row",
                flexWrap: "wrap",
                justifyContent: "space-between",
                gap: 8,
              }}
            >
              <BodyText muted>
                {Platform.OS === "web"
                  ? "Enter to send · Shift+Enter for a new line"
                  : "Tap the arrow to send"}
              </BodyText>
              <Text
                style={{
                  fontFamily: fonts.body,
                  fontSize: 13,
                  color: tooLong ? t.danger : t.ink3,
                }}
              >
                {questionBytes(question)} / 1000 bytes
              </Text>
            </View>
          </Card>
        </View>
        <View
          style={{
            flex: wide ? undefined : undefined,
            width: wide ? 320 : "100%",
            gap: 16,
          }}
        >
          <Card>
            <CardTitle>What it can do</CardTitle>
            <CanList
              items={[
                { ok: true, text: "Find a result or a date in your reports." },
                { ok: true, text: "Show which report a result came from." },
                { ok: true, text: "Quote the line it relied on." },
                { ok: false, text: "Diagnose a condition." },
                { ok: false, text: "Recommend treatment or medicines." },
              ]}
            />
          </Card>
          <Card>
            <View
              style={{
                flexDirection: "row",
                gap: 12,
                alignItems: "flex-start",
              }}
            >
              <View
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 18,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: t.surface2,
                }}
              >
                <Icon name="file" size={18} color={t.ink2} />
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
                  {data.documentsReady
                    ? `Searching ${data.documents.length}${data.documentsMore ? "+" : ""} ${data.documents.length === 1 && !data.documentsMore ? "record" : "records"}`
                    : "Searching your records"}
                </Text>
                {data.documentsReady && (
                  <BodyText muted>
                    From {hospitals}{" "}
                    {hospitals === 1 ? "hospital or lab" : "hospitals and labs"}
                    .
                  </BodyText>
                )}
              </View>
            </View>
          </Card>
        </View>
      </View>
    </>
  );
}
export function SharingPanel({ api, run, busy, live }: Context) {
  const t = useTheme();
  const wide = useWindowDimensions().width >= 1180;
  const [records, setRecords] = useState<MedicalDocument[]>([]),
    [selected, setSelected] = useState<string[]>([]),
    [grants, setGrants] = useState<Grant[]>([]),
    [created, setCreated] = useState<CreatedGrant>(),
    [shareUrls, setShareUrls] = useState<Record<string, string>>({}),
    [method, setMethod] = useState("unique_link"),
    [expiry, setExpiry] = useState("86400"),
    [recipientNote, setRecipientNote] = useState(""),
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
  const [filter, setFilter] = useState("");
  const data = useWorkspaceData();
  const visible = searchLoaded(records, filter);
  const activeCount = grants.filter(
    (g) => grantState(g, now) === "Active",
  ).length;
  return (
    <>
      <PageHeader
        title="Sharing"
        subtitle="Give a doctor or family member access to exactly the records you choose. You can end access at any time."
      />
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
            <Eyebrow>NEW SHARE</Eyebrow>
            <Text
              accessibilityRole="header"
              style={{
                fontFamily: fonts.display,
                fontSize: 18,
                fontWeight: "700",
                color: t.ink,
                marginTop: -4,
              }}
            >
              Choose exactly what to share
            </Text>
            <BodyText muted>
              Nothing is selected by default. Each grant includes only the
              records you select.
            </BodyText>
            <View
              style={{
                flexDirection: "row",
                justifyContent: "space-between",
                alignItems: "baseline",
                marginTop: 4,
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
                Records
              </Text>
              <Text
                style={{
                  fontFamily: fonts.body,
                  fontSize: 13,
                  fontWeight: "600",
                  color: over ? t.danger : t.ink2,
                }}
              >
                {selected.length} selected of 20 max
              </Text>
            </View>
            <Field
              label="Filter records"
              hideLabel
              placeholder="Filter records"
              leadingIcon="search"
              value={filter}
              onChange={setFilter}
            />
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
                {visible.map((d, i) => {
                  const on = selected.includes(d.id);
                  const look = categoryLook(t, d.category);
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
                        {on && (
                          <Icon name="check" size={14} color={t.brandInk} />
                        )}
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
                          {formatDisplayDate(d.document_date ?? d.uploaded_at)}
                        </Text>
                      </View>
                      <RecordBadge category={d.category} />
                    </Pressable>
                  );
                })}
                {!visible.length && (
                  <EmptyState>No loaded records match this filter.</EmptyState>
                )}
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
                position: "absolute",
                width: 1,
                height: 1,
                opacity: 0,
                overflow: "hidden",
              }}
            >
              {selected.length} records selected (maximum 20)
            </Text>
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
              values={{
                "3600": "1 hour",
                "86400": "24 hours",
                "259200": "3 days",
                "604800": "7 days",
              }}
              onChange={setExpiry}
            />
            <Field
              label="Who is this for? (optional)"
              placeholder="e.g. Dr. Sana Malik, cardiology visit"
              value={recipientNote}
              maxLength={120}
              onChange={setRecipientNote}
            />
            <View
              style={{
                flexDirection: "column",
                alignItems: "stretch",
                justifyContent: "space-between",
                gap: 12,
                borderTopWidth: 1,
                borderColor: t.line,
                paddingTop: 16,
                marginTop: 6,
              }}
            >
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
                title="Create selected-record share"
                icon="share"
                disabled={busy || !selected.length || selected.length > 20}
                onPress={() => {
                  setCreated(undefined);
                  void run(async () => {
                    const expiryNum = Number(expiry);
                    const labelTrim = recipientNote.trim();
                    const hasOpts =
                      expiryNum !== 86400 || labelTrim.length > 0;
                    const grant = await (hasOpts
                      ? api.share(
                        [...selected],
                        method as "qr_code" | "unique_link",
                        {
                          ...(expiryNum !== 86400
                            ? { expires_in_seconds: expiryNum }
                            : {}),
                          ...(labelTrim ? { label: labelTrim } : {}),
                        },
                      )
                      : api.share(
                        [...selected],
                        method as "qr_code" | "unique_link",
                      ));
                    if (live()) {
                      setCreated(grant);
                      setShareUrls((prev) => ({
                        ...prev,
                        [grant.grant.id]: grant.share_url,
                      }));
                      setSelected([]);
                      setRecipientNote("");
                      setGrants((await api.grants()).grants);
                      data.refresh();
                    }
                  });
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
          {created && (
            <Card>
              <BodyText>
                Share created · expires{" "}
                {formatDisplayDate(created.grant.expires_at)}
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
                The opaque link is held only on this screen until copied or
                shared explicitly. Clipboard and exported copies remain outside
                app control.
              </BodyText>
            </Card>
          )}
          <Card flush>
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 10,
                paddingHorizontal: 20,
                paddingVertical: 14,
              }}
            >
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
              <Pill tone={activeCount ? "ok" : "muted"}>
                {activeCount === 1 ? "1 active share" : `${activeCount} active`}
              </Pill>
            </View>
            {grants.map((g) => {
              const state = grantState(g, now);
              const shareUrl =
                shareUrls[g.id] ||
                (created?.grant.id === g.id ? created.share_url : undefined);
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
                        {g.label?.trim()
                          ? g.label
                          : g.sharing_method === "qr_code"
                            ? "QR share"
                            : "Online link"}
                      </Text>
                      <Text
                        style={{
                          fontFamily: fonts.body,
                          fontSize: 12.5,
                          color: t.ink2,
                        }}
                      >
                        {g.sharing_method === "qr_code"
                          ? "QR code"
                          : "Link"}
                        {typeof g.document_count === "number"
                          ? ` · ${g.document_count} ${g.document_count === 1 ? "record" : "records"}`
                          : ""}
                        {typeof g.view_count === "number"
                          ? ` · ${g.view_count} ${g.view_count === 1 ? "view" : "views"}`
                          : ""}
                      </Text>
                    </View>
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
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 6,
                    }}
                  >
                    <Icon name="calendar" size={14} color={t.ink3} />
                    <BodyText muted>
                      Created {formatDisplayDate(g.created_at)} · Expires{" "}
                      {formatDisplayDate(g.expires_at)}
                    </BodyText>
                  </View>
                  {state === "Active" && (
                    <View
                      style={{
                        flexDirection: "row",
                        flexWrap: "wrap",
                        alignItems: "center",
                        gap: 10,
                      }}
                    >
                      {!!shareUrl && (
                        <Button
                          title="Copy link"
                          variant="secondary"
                          disabled={busy}
                          onPress={() =>
                            void run(async () => {
                              if (grantState(g) !== "Active") {
                                throw new InputError(
                                  "This share has expired. Create a new share.",
                                );
                              }
                              if (!(await Clipboard.setStringAsync(shareUrl))) {
                                throw new InputError(
                                  "The link could not be copied on this device.",
                                );
                              }
                            }, "Link copied. Keep your clipboard private; expiry and revocation remain enforced by the backend.")
                          }
                        />
                      )}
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
                                setCreated((prev) =>
                                  prev?.grant.id === g.id ? undefined : prev,
                                );
                                setShareUrls((prev) => {
                                  const next = { ...prev };
                                  delete next[g.id];
                                  return next;
                                });
                                setGrants((await api.grants()).grants);
                                data.refresh();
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
    </>
  );
}
