import React, {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentRef,
  type ReactNode,
} from "react";
import {
  Alert,
  BackHandler,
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
import { ProfilePanelV2 } from "./Profile";
import { UploadPanelV2 } from "./Upload";
import { RecordsPanelV2 } from "./Records";
import { RecordSheetV2 } from "./RecordDetailV2";
import { TimelinePanelV2 } from "./Timeline";
import { HistoryPanelV2 } from "./Summaries";
import { AskPanelV2 } from "./Ask";
import { SharingPanelV2 } from "./Sharing";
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
const navUpdates: NavItem = { key: "Updates", label: "Updates", icon: "bell" };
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
  {
    ...navAsk,
    label: Platform.OS === "web" ? "Ask records" : "Ask",
    accessibilityLabel: Platform.OS === "web" ? "Ask records" : "AI assistant",
  },
  navProfile,
];
/** Where a link from another screen should land: an optional category or search for the Records screen. */
export type Preset = {
  category?: Category;
  search?: string;
  question?: string;
  focusSearch?: boolean;
};
export type Navigate = (tab: string, preset?: Preset) => void;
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
  // Android hardware / gesture Back: close an open record first, then return to Home, and only then leave the app.
  const backRef = useRef({ tab, sheet, go });
  backRef.current = { tab, sheet, go };
  useEffect(() => {
    if (Platform.OS !== "android") return;
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      const { tab: current, sheet: open, go: goTo } = backRef.current;
      if (open) {
        setSheet(undefined);
        return true;
      }
      if (current !== "Home") {
        goTo("Home");
        return true;
      }
      return false;
    });
    return () => subscription.remove();
  }, []);
  const openRecord = (context: Context) => (id: string) =>
    void context.run(async () =>
      setSheet((await context.api.record(id)).document),
    );
  return (
    <AppShell
      groups={navGroups}
      tabs={navTabs}
      active={tab}
      onSelect={(key) => go(key)}
      onSearch={(query) => go("Records", { search: query, focusSearch: true })}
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
                onOpenRecord={openRecord(context)}
              />
            ) : tab === "Profile" ? (
              <ProfilePanelV2 {...context} />
            ) : tab === "Upload" ? (
              <UploadPanelV2
                {...context}
                onUploaded={() => undefined}
                onNavigate={go}
                onOpenRecord={openRecord(context)}
              />
            ) : tab === "Records" ? (
              <RecordsPanelV2
                {...context}
                onNavigate={go}
                initialCategory={preset.category}
                initialSearch={preset.search}
                initialFocusSearch={preset.focusSearch}
              />
            ) : tab === "Timeline" ? (
              <TimelinePanelV2 {...context} onOpenRecord={openRecord(context)} />
            ) : tab === "Summaries" ? (
              <HistoryPanelV2 {...context} onNavigate={go} onOpenRecord={setSheet} />
            ) : tab === "Updates" ? (
              <UpdatesPanel
                api={context.api}
                run={context.run}
                busy={context.busy}
                onOpenReport={(filename) => go("Records", { search: filename })}
              />
            ) : tab === "Ask records" ? (
              <AskPanelV2 {...context} initialQuestion={preset.question} onOpenRecord={openRecord(context)} />
            ) : (
              <SharingPanelV2 {...context} />
            )}
            {sheet && (
              <RecordSheetV2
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
export type Context = {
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
  // One client per session: building it on every render made each screen look like it had a new client.
  const api = useMemo(() => patientApi(session), [session]);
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
          api,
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
