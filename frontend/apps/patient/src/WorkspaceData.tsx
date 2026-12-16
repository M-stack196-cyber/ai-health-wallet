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
  type ReportedFact,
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
/**
 * Per-record background status, read from the two existing owner-only endpoints:
 * GET /documents/:id/processing (text extraction) and GET /documents/:id/indexing-status (AI search index).
 * `null` means the endpoint did not answer (service off or an error); the screen then says "Unavailable", never a guess.
 */
export interface RecordStatus {
  extraction: string | null;
  indexing: string | null;
}
/** A measurement a record's own report printed, with the record it came from. Only records with a patient-requested summary have any. */
export interface ReportedValue {
  documentId: string;
  fact: ReportedFact;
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
  /** Status of the newest records only (at most STATUS_LIMIT). Loaded once per record and again when `refreshStatuses` is called. No polling. */
  recordStatus: Record<string, RecordStatus>;
  statusReady: boolean;
  /** Values printed in the newest records that already have a summary. Empty when none do (never invented). */
  reportedValues: ReportedValue[];
  /** True once the lookup finished, even when it found nothing. */
  reportedReady: boolean;
  refreshStatuses: () => void;
  /** Loads the three lists again, for example after an upload, a delete or a share change. */
  refresh: () => void;
  /** Re-fetches document status from the authoritative documents API. */
  refreshDocuments: () => void;
  saveSummary: (summary: { id: string; data: History; sourceCount?: number }) => void;
  addUpload: (upload: { name: string; size?: number }) => void;
}
/** How many of the newest records get a status lookup (two small requests each). */
export const STATUS_LIMIT = 8;
const empty: WorkspaceData = {
  documents: [],
  documentsMore: false,
  documentsReady: false,
  grants: [],
  grantsReady: false,
  summaries: [],
  uploads: [],
  recordStatus: {},
  statusReady: false,
  reportedValues: [],
  reportedReady: false,
  refreshStatuses() { },
  refresh() { },
  refreshDocuments() { },
  saveSummary() { },
  addUpload() { },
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
  const [recordStatus, setRecordStatus] = useState<Record<string, RecordStatus>>({});
  const [statusReady, setStatusReady] = useState(false);
  const [reportedValues, setReportedValues] = useState<ReportedValue[]>([]);
  const [reportedReady, setReportedReady] = useState(false);
  // null until the first lookup has run, so an empty list (for example when every record failed) still finishes loading.
  const statusKey = useRef<string | null>(null);
  const statusEpoch = useRef(0);
  const mounted = useRef(true);
  const docsInFlight = useRef(false);
  const docsEpoch = useRef(0);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      docsEpoch.current += 1;
      docsInFlight.current = false;
    };
  }, []);

  const isSessionActive = useCallback(() => {
    if (!mounted.current) return false;
    return typeof session.authorized === "boolean" ? session.authorized : true;
  }, [session]);

  const refreshDocuments = useCallback(() => {
    if (!isSessionActive() || docsInFlight.current) return;
    docsInFlight.current = true;
    const epoch = ++docsEpoch.current;
    const api = patientApi(session);
    void api
      .records({ limit: 100 })
      .then((r) => {
        if (!isSessionActive() || epoch !== docsEpoch.current) return;
        // Never replace a document's server status with the extraction-job status.
        setDocuments(r.documents);
        setDocumentsMore(r.pagination.has_more);
        setDocumentsReady(true);
      })
      .catch(() => { })
      .finally(() => {
        if (epoch === docsEpoch.current) docsInFlight.current = false;
      });
  }, [session, isSessionActive]);

  const loadStatuses = useCallback(
    (list: MedicalDocument[], force: boolean) => {
      if (!isSessionActive()) return;
      const newest = [...list]
        .sort((a, b) => b.uploaded_at.localeCompare(a.uploaded_at))
        .slice(0, STATUS_LIMIT)
        .filter((d) => d.processing_status !== "failed");
      const key = newest.map((d) => d.id).join(",");
      if (!force && key === statusKey.current) return;
      statusKey.current = key;
      const epoch = ++statusEpoch.current;
      if (!newest.length) {
        setRecordStatus({});
        setStatusReady(true);
        setReportedValues([]);
        setReportedReady(true);
        return;
      }
      const api = patientApi(session);
      void Promise.all(
        newest.map(async (d) => {
          const [e, i] = await Promise.all([
            api.processing(d.id).then((r) => r?.processing?.status ?? null).catch(() => null),
            api.indexingStatus(d.id).then((r) => r?.indexing?.state ?? null).catch(() => null),
          ]);
          return [d.id, { extraction: e, indexing: i }] as const;
        }),
      ).then((pairs) => {
        if (!isSessionActive() || epoch !== statusEpoch.current) return;
        setRecordStatus(Object.fromEntries(pairs));
        setStatusReady(true);
      });
      // Values the reports themselves printed. A record without a requested summary answers 404, which simply means "none yet".
      void Promise.all(
        newest.map((d) =>
          api
            .summary(d.id)
            .then((r) =>
              (r?.summary?.reported_information ?? [])
                .filter((f) => f.kind === "measurement" && f.measurement?.value?.decimal && f.measurement.label?.text)
                .map((fact) => ({ documentId: d.id, fact })),
            )
            .catch(() => [] as ReportedValue[]),
        ),
      ).then((groups) => {
        if (!isSessionActive() || epoch !== statusEpoch.current) return;
        setReportedValues(groups.flat());
        setReportedReady(true);
      });
    },
    [session, isSessionActive],
  );
  useEffect(() => {
    if (documentsReady) loadStatuses(documents, false);
  }, [documents, documentsReady, loadStatuses]);
  const refreshStatuses = useCallback(() => loadStatuses(documents, true), [documents, loadStatuses]);

  const refresh = useCallback(() => {
    if (!isSessionActive()) return;
    const api = patientApi(session);
    // Each list is independent: one failing (for example a disabled service) must not hide the others.
    void api
      .profile()
      .then((r) => isSessionActive() && setProfile(r.patient))
      .catch(() => { });
    refreshDocuments();
    void api
      .grants()
      .then((r) => {
        if (!isSessionActive()) return;
        setGrants(r.grants);
        setGrantsReady(true);
      })
      .catch(() => { });
  }, [session, isSessionActive, refreshDocuments]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  // Do not poll forever based on aggregate 'processing': that state is intentionally
  // retained when extraction has completed under the current backend contract.
  // Document state refreshes on screen actions and explicit refresh requests.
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
      recordStatus,
      statusReady,
      reportedValues,
      reportedReady,
      refreshStatuses,
      refresh,
      refreshDocuments,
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
      recordStatus,
      statusReady,
      reportedValues,
      reportedReady,
      refreshStatuses,
      refresh,
      refreshDocuments,
      saveSummary,
      addUpload,
    ],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
