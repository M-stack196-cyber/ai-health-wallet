// Shared, read-only view of the patient's own data for the parts of the app that sit outside a single screen:
// the sidebar counts, the identity pill, the Home overview and the Ask screen's "searching N records" card.
// It uses only the existing patientApi calls (profile, documents, sharing grants). It adds no endpoint and keeps nothing
// in browser storage: everything lives in memory and is gone when the page is closed or the session ends.
// Screens rendered without this provider (for example in tests) simply see empty data.
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  patientApi,
  type Grant,
  type History,
  type MedicalDocument,
  type PatientSession,
  type Profile,
} from "@health-wallet/api";

/** A history summary the patient requested or opened during this browser session. */
export interface SessionSummary {
  id: string;
  data: History;
  /** Number of source records, when the server told us (only the request response carries it). */
  sourceCount?: number;
  /** When this app first saw the summary. */
  at: string;
}
/** A file uploaded during this browser session. */
export interface SessionUpload {
  name: string;
  size?: number;
  at: string;
}
export interface WorkspaceData {
  profile?: Profile;
  /** The first page (up to 100) of the patient's documents. */
  documents: MedicalDocument[];
  /** True when the server has more documents than the page above. */
  documentsMore: boolean;
  documentsReady: boolean;
  grants: Grant[];
  grantsReady: boolean;
  /** Newest first. */
  summaries: SessionSummary[];
  /** Newest first. */
  uploads: SessionUpload[];
  /** Loads the three lists again, for example after an upload, a delete or a share change. */
  refresh: () => void;
  saveSummary: (summary: { id: string; data: History; sourceCount?: number }) => void;
  addUpload: (upload: { name: string; size?: number }) => void;
}
const empty: WorkspaceData = {
  documents: [],
  documentsMore: false,
  documentsReady: false,
  grants: [],
  grantsReady: false,
  summaries: [],
  uploads: [],
  refresh() {},
  saveSummary() {},
  addUpload() {},
};
const Context = createContext<WorkspaceData>(empty);
export const useWorkspaceData = () => useContext(Context);

export function WorkspaceDataProvider({
  session,
  children,
}: {
  session: PatientSession;
  children: ReactNode;
}) {
  const [profile, setProfile] = useState<Profile>();
  const [documents, setDocuments] = useState<MedicalDocument[]>([]);
  const [documentsMore, setDocumentsMore] = useState(false);
  const [documentsReady, setDocumentsReady] = useState(false);
  const [grants, setGrants] = useState<Grant[]>([]);
  const [grantsReady, setGrantsReady] = useState(false);
  const [summaries, setSummaries] = useState<SessionSummary[]>([]);
  const [uploads, setUploads] = useState<SessionUpload[]>([]);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const refresh = useCallback(() => {
    const api = patientApi(session);
    // Each list is independent: one failing (for example a disabled service) must not hide the others.
    void api
      .profile()
      .then((r) => mounted.current && setProfile(r.patient))
      .catch(() => {});
    void api
      .records({ limit: 100 })
      .then((r) => {
        if (!mounted.current) return;
        setDocuments(r.documents);
        setDocumentsMore(r.pagination.has_more);
        setDocumentsReady(true);
      })
      .catch(() => {});
    void api
      .grants()
      .then((r) => {
        if (!mounted.current) return;
        setGrants(r.grants);
        setGrantsReady(true);
      })
      .catch(() => {});
  }, [session]);
  useEffect(() => {
    refresh();
  }, [refresh]);

  const saveSummary = useCallback(
    (summary: { id: string; data: History; sourceCount?: number }) =>
      setSummaries((previous) => {
        const known = previous.find((s) => s.id === summary.id);
        const next: SessionSummary = {
          id: summary.id,
          data: summary.data,
          sourceCount: summary.sourceCount ?? known?.sourceCount,
          at: known?.at ?? new Date().toISOString(),
        };
        return known
          ? previous.map((s) => (s.id === summary.id ? next : s))
          : [next, ...previous];
      }),
    [],
  );
  const addUpload = useCallback(
    (upload: { name: string; size?: number }) =>
      setUploads((previous) =>
        [{ ...upload, at: new Date().toISOString() }, ...previous].slice(0, 5),
      ),
    [],
  );

  const value = useMemo<WorkspaceData>(
    () => ({
      profile,
      documents,
      documentsMore,
      documentsReady,
      grants,
      grantsReady,
      summaries,
      uploads,
      refresh,
      saveSummary,
      addUpload,
    }),
    [
      profile,
      documents,
      documentsMore,
      documentsReady,
      grants,
      grantsReady,
      summaries,
      uploads,
      refresh,
      saveSummary,
      addUpload,
    ],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
