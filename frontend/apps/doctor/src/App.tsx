import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type HTMLAttributes,
  type ReactNode,
} from "react";
import {
  DoctorSession,
  doctorApi,
  shareReference,
  searchLoaded,
  categories,
  medicalNotice,
  safeMessage,
  ApiError,
  type MedicalDocument,
  type Summary,
  type RagResult,
  type Timeline,
  type History,
  type Category,
  type ClinicalContext,
  type DoctorAllergy,
  type DoctorFamilyHistoryEntry,
  type SharedCategory,
} from "@health-wallet/api";
import { OtpInput } from "./OtpInput";

type Tab = "Records" | "Timeline" | "Summary" | "Ask records";
const tabs: { name: Tab; icon: string }[] = [
  { name: "Records", icon: "▦" },
  { name: "Timeline", icon: "◷" },
  { name: "Summary", icon: "≋" },
  { name: "Ask records", icon: "◇" },
];

export function App({
  initialEntry = "",
  client: provided,
}: {
  initialEntry?: string;
  client?: DoctorSession;
}) {
  const [client] = useState(() => provided ?? new DoctorSession({ baseUrl: "" }));
  const api = doctorApi(client);
  const [authorized, setAuthorized] = useState(false);
  const [reference, setReference] = useState(initialEntry);
  const [opened, setOpened] = useState(false);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [organization, setOrganization] = useState("");
  const [challenge, setChallenge] = useState("");
  const [otp, setOtp] = useState("");
  const [challengeExpiry, setChallengeExpiry] = useState(0);
  const [resendAt, setResendAt] = useState(0);
  const [otpError, setOtpError] = useState("");
  const [grantExpiry, setGrantExpiry] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [now, setNow] = useState(Date.now());
  const [dark, setDark] = useState(false);
  const current = useRef(0);
  const actionLock = useRef(false);

  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
  }, [dark]);
  useEffect(
    () =>
      client.onClear(() => {
        current.current++;
        setAuthorized(false);
        setReference("");
        setOpened(false);
        setChallenge("");
        setOtp("");
        setOtpError("");
        setChallengeExpiry(0);
        setResendAt(0);
        setName("");
        setEmail("");
        setOrganization("");
        setGrantExpiry("");
        setMessage("Access ended. Request a new patient share to continue.");
        setBusy(false);
      }),
    [client],
  );
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => {
    const clear = () => client.clear();
    window.addEventListener("pagehide", clear);
    return () => {
      window.removeEventListener("pagehide", clear);
      client.clear();
    };
  }, [client]);

  async function action(fn: (isCurrent: () => boolean) => Promise<void>) {
    if (actionLock.current) return;
    actionLock.current = true;
    const version = current.current;
    setBusy(true);
    setMessage("");
    try {
      await fn(() => version === current.current);
    } catch (e) {
      if (version === current.current) setMessage(safeMessage(e));
    } finally {
      if (version === current.current) setBusy(false);
      actionLock.current = false;
    }
  }
  async function open(e: FormEvent) {
    e.preventDefault();
    await action(async (isCurrent) => {
      const result = await api.open(shareReference(reference));
      if (!isCurrent()) return;
      setGrantExpiry(result.expires_at);
      setOpened(true);
      setMessage("Share found. Verify your email to open the selected records.");
    });
  }
  async function requestOtp(e?: FormEvent) {
    e?.preventDefault();
    await action(async (isCurrent) => {
      const result = await api.otp({
        share_token: shareReference(reference),
        name: name.trim(),
        email: email.trim(),
        ...(organization.trim() ? { organization: organization.trim() } : {}),
      });
      if (!isCurrent()) return;
      const previous = challenge;
      setChallenge(result.challenge_id);
      setChallengeExpiry(Date.now() + result.expires_in * 1000);
      setResendAt(Date.now() + result.resend_after * 1000);
      if (result.challenge_id !== previous) setOtp("");
      setOtpError("");
      setMessage("If eligible, check your email for the verification code.");
    });
  }
  async function submitVerification(e: FormEvent) {
    e.preventDefault();
    await action(async (isCurrent) => {
      setOtpError("");
      let result: Awaited<ReturnType<typeof api.verify>>;
      try {
        result = await api.verify({
          share_token: shareReference(reference),
          email: email.trim(),
          challenge_id: challenge,
          otp: otp.trim(),
        });
      } catch (error) {
        if (isCurrent()) setOtpError(safeMessage(error));
        throw error;
      }
      if (!isCurrent()) return;
      const expiry = new Date(
        Math.min(Date.parse(grantExpiry), Date.parse(result.expires_at)),
      ).toISOString();
      client.authorize(result.access_token, expiry);
      setGrantExpiry(expiry);
      setAuthorized(true);
      setMessage("");
    });
  }

  const remaining = grantExpiry ? Math.max(0, Math.ceil((Date.parse(grantExpiry) - now) / 1000)) : 0;
  const codeRemaining = Math.max(0, Math.ceil((challengeExpiry - now) / 1000));
  const resendRemaining = Math.max(0, Math.ceil((resendAt - now) / 1000));

  return (
    <div className="app-shell">
      <header className="topbar">
        <a className="brand" href="/" aria-label="Health Wallet home">
          <span className="brand-mark" aria-hidden="true">+</span>
          <span className="brand-name">healthwallet</span>
        </a>
        <span className="environment">SYNTHETIC DEVELOPMENT</span>
        <button
          className="icon-button theme-button"
          type="button"
          aria-label={dark ? "Use light theme" : "Use dark theme"}
          onClick={() => setDark((value) => !value)}
        >
          {dark ? "☀" : "◐"}
        </button>
        {authorized && (
          <button className="end-session" onClick={() => client.clear()}>
            <span aria-hidden="true">↪</span> End session
          </button>
        )}
      </header>

      {authorized ? (
        <Workspace key={current.current} client={client} expires={grantExpiry} dark={dark} onTheme={() => setDark((value) => !value)} />
      ) : (
        <main className="entry">
          <section className="intro" aria-labelledby="entry-title">
            <span className="eyebrow">PATIENT-APPROVED ACCESS</span>
            <h1 id="entry-title">
              A clearer picture.
              <br />
              <em>Shared with care.</em>
            </h1>
            <p className="intro-lead">
              Review the records a patient has chosen to share with you, in one secure,
              temporary clinical workspace.
            </p>
            <div className="principles" aria-label="How patient access works">
              <Principle number="01" title="Only authorized records" />
              <Principle number="02" title="Email verification first" />
              <Principle number="03" title="Access ends automatically" />
            </div>
            <p className="intro-foot">No permanent doctor account is required.</p>
          </section>

          <section className="entry-card" aria-labelledby="entry-card-title">
            <div className="entry-progress" aria-label="Patient share verification progress">
              {[1, 2, 3].map((step) => (
                <span key={step} className={
                  (!opened && step === 1) || (opened && !challenge && step === 2) || (challenge && step === 3)
                    ? "progress-step active"
                    : step < (!opened ? 1 : !challenge ? 2 : 3)
                      ? "progress-step complete"
                      : "progress-step"
                }>{step}</span>
              ))}
            </div>
            <span className="eyebrow">
              {!opened ? "01 / OPEN SHARE" : !challenge ? "02 / IDENTIFY YOURSELF" : "03 / VERIFY EMAIL"}
            </span>
            <h2 id="entry-card-title">
              {!opened ? "Open a patient share" : !challenge ? "Your details" : "Check your inbox"}
            </h2>
            <p className="muted">
              {!opened
                ? "Use the link or reference from a patient’s QR code."
                : !challenge
                  ? "Your email will be verified for this share only."
                  : "Paste the complete code from the email."}
            </p>

            {!opened ? (
              <form onSubmit={open}>
                <Field
                  label="Patient share link or QR reference"
                  value={reference}
                  onChange={setReference}
                  type="password"
                  autoComplete="off"
                />
                <button className="primary-action" disabled={busy || !reference}>
                  Continue securely <span aria-hidden="true">→</span>
                </button>
              </form>
            ) : (
              <>
                {!challenge ? (
                  <form onSubmit={requestOtp}>
                    <Field label="Doctor name" value={name} onChange={setName} autoComplete="name" />
                    <Field label="Email" value={email} onChange={setEmail} type="email" autoComplete="email" />
                    <Field label="Organization (optional)" value={organization} onChange={setOrganization} optional />
                    <button className="primary-action" disabled={busy || !name.trim() || !email}>
                      Send verification code <span aria-hidden="true">→</span>
                    </button>
                  </form>
                ) : (
                  <form onSubmit={submitVerification}>
                    <p id="doctor-otp-help" className="muted">
                      Enter or paste all six digits. Leading zeroes are valid.
                    </p>
                    <OtpInput
                      value={otp}
                      onChange={(value) => {
                        setOtp(value);
                        setOtpError("");
                      }}
                      disabled={busy || codeRemaining === 0}
                      error={otpError || (codeRemaining === 0 ? "Code expired. Request a new code." : undefined)}
                    />
                    <p className="challenge" aria-live="polite">
                      {codeRemaining === 0
                        ? "Code expired. Request a new code."
                        : `Code expires in ${String(Math.floor(codeRemaining / 60)).padStart(2, "0")}:${String(codeRemaining % 60).padStart(2, "0")}.`}
                    </p>
                    <button className="primary-action" disabled={busy || otp.length !== 6 || codeRemaining === 0}>
                      Verify & open records <span aria-hidden="true">→</span>
                    </button>
                    <button className="quiet resend" type="button" disabled={busy || resendRemaining > 0} onClick={() => void requestOtp()}>
                      {resendRemaining > 0
                        ? `Resend code · ${String(Math.floor(resendRemaining / 60)).padStart(2, "0")}:${String(resendRemaining % 60).padStart(2, "0")}`
                        : "Resend code"}
                    </button>
                  </form>
                )}
                <button className="quiet another-share" disabled={busy} onClick={() => client.clear()}>
                  Use another share
                </button>
              </>
            )}
            {busy && <p role="status" className="working">Working securely…</p>}
            {message && <p role="status" className="notice">{message}</p>}
            {remaining > 0 && authorized && (
              <p className="session-countdown">This session: {Math.ceil(remaining / 60)} minutes remaining</p>
            )}
            <div className="privacy-note">
              <span aria-hidden="true">◇</span>
              Medical content appears only after backend authorization.
            </div>
          </section>
        </main>
      )}
      <footer>{medicalNotice}</footer>
    </div>
  );
}

function Principle({ number, title }: { number: string; title: string }) {
  return (
    <p>
      <b>{number}</b>
      <span>{title}</span>
    </p>
  );
}

function Field({
  label,
  value,
  onChange,
  type = "text",
  optional = false,
  autoComplete = "off",
  inputMode,
  maxLength = 1000,
  pattern,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  optional?: boolean;
  autoComplete?: string;
  inputMode?: HTMLAttributes<HTMLInputElement>["inputMode"];
  maxLength?: number;
  pattern?: string;
}) {
  return (
    <label>
      {label}
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        type={type}
        required={!optional}
        maxLength={maxLength}
        inputMode={inputMode}
        pattern={pattern}
        autoComplete={autoComplete}
      />
    </label>
  );
}

function Workspace({
  client,
  expires,
  dark,
  onTheme,
}: {
  client: DoctorSession;
  expires: string;
  dark: boolean;
  onTheme: () => void;
}) {
  const api = doctorApi(client);
  const [tab, setTab] = useState<Tab>("Records");
  const [records, setRecords] = useState<MedicalDocument[]>([]);
  const [more, setMore] = useState(false);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<Category | "">("");
  const [hospital, setHospital] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [detail, setDetail] = useState<MedicalDocument>();
  const [summary, setSummary] = useState<Summary>();
  const [timeline, setTimeline] = useState<Timeline>();
  const [history, setHistory] = useState<History>();
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState<RagResult>();
  const [file, setFile] = useState<{ url: string; type: string }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [now, setNow] = useState(Date.now());
  // Patient-reported allergies and family history. Memory only, never stored; replaced on every load and gone when this view unmounts.
  const [clinical, setClinical] = useState<ClinicalState>({ status: "loading" });
  const clinicalLoad = useRef(0);
  const urls = useRef(new Set<string>());
  const alive = useRef(true);
  const lock = useRef(false);
  const version = useRef(0);

  useEffect(() => {
    alive.current = true;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => {
      alive.current = false;
      version.current++;
      clinicalLoad.current++;
      window.clearInterval(timer);
      disposeUrls();
    };
  }, []);

  function disposeUrls() {
    for (const url of urls.current) URL.revokeObjectURL(url);
    urls.current.clear();
  }
  function dispose() {
    disposeUrls();
    setFile(undefined);
  }
  async function run(fn: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    const v = version.current;
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      if (alive.current && client.authorized && v === version.current) {
        setError(safeMessage(e));
        if (e instanceof ApiError && e.status === 404) {
          dispose();
          setDetail(undefined);
          setSummary(undefined);
          setAnswer(undefined);
          setTimeline(undefined);
          setHistory(undefined);
          setRecords([]);
          setMore(false);
        }
      }
    } finally {
      lock.current = false;
      if (alive.current && v === version.current) setBusy(false);
    }
  }

  const filters = {
    category: category || undefined,
    hospital: hospital.trim() || undefined,
    uploaded_from: from || undefined,
    uploaded_to: to || undefined,
    limit: 20,
  };
  async function load(append = false) {
    const result = await api.records({
      ...filters,
      offset: append ? records.length : 0,
    });
    if (!alive.current || !client.authorized) return;
    setRecords(append ? [...records, ...result.documents] : result.documents);
    setMore(result.pagination.has_more);
  }

  /** Own request counter and lock-free: a slow or late answer is dropped if the session ended or a newer load started. */
  async function loadClinical() {
    const mine = ++clinicalLoad.current;
    setClinical({ status: "loading" });
    try {
      const data = await api.clinicalContext();
      if (!alive.current || !client.authorized || mine !== clinicalLoad.current) return;
      setClinical({ status: "ready", data });
    } catch {
      if (!alive.current || mine !== clinicalLoad.current) return;
      // Whatever was shown before is gone. A failure is never shown as "nothing recorded".
      setClinical({ status: client.authorized ? "unavailable" : "ended" });
    }
  }

  useEffect(() => {
    void run(() => load());
    void loadClinical();
    const refresh = () => {
      if (document.visibilityState === "visible") {
        dispose();
        setClinical({ status: "loading" });
        void loadClinical();
        setRecords([]);
        setDetail(undefined);
        setSummary(undefined);
        setHistory(undefined);
        setTimeline(undefined);
        setAnswer(undefined);
        void run(() => load());
      }
    };
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);

  async function chooseTab(next: Tab) {
    dispose();
    setDetail(undefined);
    setSummary(undefined);
    setHistory(undefined);
    setTimeline(undefined);
    setAnswer(undefined);
    setTab(next);
    await run(async () => {
      if (next === "Records") await load();
      if (next === "Timeline") setTimeline(await api.timeline({ limit: 100 }));
      if (next === "Summary") setHistory(await api.history());
    });
  }
  async function openRecord(record: MedicalDocument) {
    dispose();
    setSummary(undefined);
    await run(async () => setDetail((await api.record(record.id)).document));
  }
  async function original(download: boolean) {
    if (!detail) return;
    await run(async () => {
      dispose();
      const blob = await api.file(detail.id, download);
      if (!alive.current || !client.authorized) return;
      const url = URL.createObjectURL(blob);
      urls.current.add(url);
      if (download) {
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.download = detail.original_filename;
        anchor.click();
        window.setTimeout(() => {
          URL.revokeObjectURL(url);
          urls.current.delete(url);
        }, 1000);
      } else {
        setFile({ url, type: detail.content_type });
      }
    });
  }

  const visible = searchLoaded(records, search);
  const remaining = Math.max(0, Math.ceil((Date.parse(expires) - now) / 1000));
  const expiryLabel = remaining > 0
    ? `${Math.floor(remaining / 60)}m ${remaining % 60}s`
    : "Access ending";

  return (
    <main className="workspace">
      <aside className="sidebar" aria-label="Clinical workspace navigation">
        <div className="sidebar-brand">
          <span className="eyebrow">SHARED WORKSPACE</span>
          <h2>Clinical review</h2>
          <p>Patient-authorized access</p>
        </div>
        <nav>
          {tabs.map((item) => (
            <button
              key={item.name}
              disabled={busy}
              className={tab === item.name ? "nav-active" : "nav-link"}
              onClick={() => void chooseTab(item.name)}
              aria-current={tab === item.name ? "page" : undefined}
            >
              <span className="nav-icon" aria-hidden="true">{item.icon}</span>
              <span>{item.name}</span>
              {item.name === "Records" && <b>{records.length}</b>}
            </button>
          ))}
        </nav>
        <div className="access-card">
          <div className="access-state"><span className="dot" /> Temporary access</div>
          <p><b>{expiryLabel}</b> remaining</p>
          <p className="access-scope">Authorized scope from the patient share</p>
          <small>Ends {new Date(expires).toLocaleString()}</small>
        </div>
        <button className="sidebar-theme" type="button" onClick={onTheme}>
          {dark ? "☀ Light theme" : "◐ Dark theme"}
        </button>
      </aside>

      <section className="content">
        <div className="patient-context">
          <div>
            <span className="context-kicker">PATIENT-SHARED CLINICAL WORKSPACE</span>
            <h1>
              {tab === "Records"
                ? "The records you can review"
                : tab === "Timeline"
                  ? "A history, in context"
                  : tab === "Summary"
                    ? "Source-linked summaries"
                    : "Ask the shared evidence"}
            </h1>
          </div>
          <div className="context-meta">
            <span className="scope-tag">Authorized share</span>
            <span className="expiry-tag">{expiryLabel} left</span>
          </div>
        </div>
        {busy && <p role="status" className="working">Loading authorized content…</p>}
        {error && <p className="notice" role="alert">{error}</p>}

        {tab === "Records" && <ClinicalContextPanel state={clinical} onRetry={() => void loadClinical()} />}

        {tab === "Records" && (
          <RecordsWorkspace
            records={records}
            visible={visible}
            more={more}
            busy={busy}
            search={search}
            setSearch={setSearch}
            category={category}
            setCategory={setCategory}
            hospital={hospital}
            setHospital={setHospital}
            from={from}
            setFrom={setFrom}
            to={to}
            setTo={setTo}
            detail={detail}
            summary={summary}
            file={file}
            onApply={(e) => {
              e.preventDefault();
              dispose();
              setDetail(undefined);
              setSummary(undefined);
              setRecords([]);
              void run(() => load());
            }}
            onClear={() => {
              setSearch("");
              setCategory("");
              setHospital("");
              setFrom("");
              setTo("");
              setRecords([]);
              void run(() => load());
            }}
            onOpen={(record) => void openRecord(record)}
            onCloseDetail={() => {
              dispose();
              setDetail(undefined);
              setSummary(undefined);
            }}
            onOriginal={() => void original(false)}
            onDownload={() => void original(true)}
            onSummary={() => detail && void run(async () => setSummary((await api.summary(detail.id)).summary))}
            onCloseOriginal={dispose}
            onLoadMore={() => void run(() => load(true))}
          />
        )}

        {tab === "Timeline" && (
          <TimelineWorkspace
            timeline={timeline}
            onOpen={(document) => {
              setTab("Records");
              void openRecord(document);
            }}
          />
        )}

        {tab === "Summary" && (
          <SummaryWorkspace
            history={history}
            onOpen={(id) => {
              setTab("Records");
              void run(async () => setDetail((await api.record(id)).document));
            }}
          />
        )}

        {tab === "Ask records" && (
          <AskWorkspace
            busy={busy}
            question={question}
            setQuestion={setQuestion}
            answer={answer}
            onAsk={() => {
              setAnswer(undefined);
              void run(async () => setAnswer((await api.ask(question)).result));
            }}
            onOpen={(id) => {
              setTab("Records");
              void run(async () => setDetail((await api.record(id)).document));
            }}
          />
        )}
      </section>
    </main>
  );
}

function RecordsWorkspace({
  records,
  visible,
  more,
  busy,
  search,
  setSearch,
  category,
  setCategory,
  hospital,
  setHospital,
  from,
  setFrom,
  to,
  setTo,
  detail,
  summary,
  file,
  onApply,
  onClear,
  onOpen,
  onCloseDetail,
  onOriginal,
  onDownload,
  onSummary,
  onCloseOriginal,
  onLoadMore,
}: {
  records: MedicalDocument[];
  visible: MedicalDocument[];
  more: boolean;
  busy: boolean;
  search: string;
  setSearch: (value: string) => void;
  category: Category | "";
  setCategory: (value: Category | "") => void;
  hospital: string;
  setHospital: (value: string) => void;
  from: string;
  setFrom: (value: string) => void;
  to: string;
  setTo: (value: string) => void;
  detail?: MedicalDocument;
  summary?: Summary;
  file?: { url: string; type: string };
  onApply: (event: FormEvent) => void;
  onClear: () => void;
  onOpen: (record: MedicalDocument) => void;
  onCloseDetail: () => void;
  onOriginal: () => void;
  onDownload: () => void;
  onSummary: () => void;
  onCloseOriginal: () => void;
  onLoadMore: () => void;
}) {
  const hasFilters = !!(search || category || hospital || from || to);
  return (
    <>
      <form className="filters" onSubmit={onApply}>
        <Field label="Search loaded records" value={search} onChange={setSearch} optional />
        <label>
          Category
          <select value={category} onChange={(event) => setCategory(event.target.value as Category | "")}>
            <option value="">All shared categories</option>
            {Object.entries(categories).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </label>
        <Field label="Hospital" value={hospital} onChange={setHospital} optional />
        <Field label="Uploaded from" type="date" value={from} onChange={setFrom} optional />
        <Field label="Uploaded to" type="date" value={to} onChange={setTo} optional />
        <div className="filter-actions">
          {hasFilters && <button className="quiet" type="button" disabled={busy} onClick={onClear}>Clear filters</button>}
          <button disabled={busy}>Apply filters</button>
        </div>
      </form>

      <div className={detail ? "record-layout with-detail" : "record-layout"}>
        <section className="record-pane" aria-label="Authorized records">
          <div className="list-heading">
            <div>
              <h3>Shared documents <span>{records.length}</span></h3>
              <p className="muted">Search applies to loaded results only.</p>
            </div>
            {more && <span className="pagination-pill">More available</span>}
          </div>
          <div className="record-list">
            {visible.map((document) => (
              <button
                className={`record ${detail?.id === document.id ? "selected" : ""}`}
                key={document.id}
                onClick={() => onOpen(document)}
                disabled={busy}
                aria-label={`${document.original_filename}, ${document.category_label}`}
              >
                <span className="file-icon" aria-hidden="true">
                  {document.content_type === "application/pdf" ? "PDF" : "IMG"}
                </span>
                <span className="record-name">
                  <strong>{document.original_filename}</strong>
                  <small>{document.hospital_name || "Hospital not provided"} · {document.category_label}</small>
                </span>
                <span className="record-date">
                  <strong>{document.document_date ?? document.uploaded_at.slice(0, 10)}</strong>
                  <small>{document.document_date ? "Document date" : "Upload date fallback"}</small>
                </span>
                <span className="record-arrow" aria-hidden="true">↗</span>
              </button>
            ))}
            {!visible.length && !busy && (
              <Empty>No shared documents match these filters.</Empty>
            )}
          </div>
          {more && (
            <button className="load-more secondary" disabled={busy} onClick={onLoadMore}>
              Load more records
            </button>
          )}
        </section>

        {detail && (
          <article className="detail-pane" aria-labelledby="record-detail-title">
            <div className="detail-toolbar">
              <div>
                <span className="eyebrow">AUTHORIZED RECORD</span>
                <h2 id="record-detail-title">{detail.original_filename}</h2>
              </div>
              <button className="quiet close-detail" onClick={onCloseDetail} aria-label="Close record">×</button>
            </div>
            <dl className="record-facts">
              <div><dt>Category</dt><dd>{detail.category_label}</dd></div>
              <div><dt>Hospital or clinic</dt><dd>{detail.hospital_name || "Not provided"}</dd></div>
              <div><dt>Document date</dt><dd>{detail.document_date ?? "Not provided"}</dd></div>
              <div><dt>Uploaded</dt><dd>{new Date(detail.uploaded_at).toLocaleString()}</dd></div>
              <div><dt>File</dt><dd>{detail.content_type} · {detail.size_bytes.toLocaleString()} bytes</dd></div>
              <div><dt>Processing</dt><dd>{detail.processing_status} · does not imply AI completion</dd></div>
            </dl>
            <div className="actions">
              <button disabled={busy} onClick={onOriginal}>View original</button>
              <button disabled={busy} className="secondary" onClick={onDownload}>Download original</button>
              <button disabled={busy} className="secondary" onClick={onSummary}>Load report summary</button>
            </div>
            {summary && <SummaryView summary={summary} />}
            {file && (
              <section className="original-view" aria-label="Authorized original document">
                <button className="quiet" onClick={onCloseOriginal}>Close original</button>
                {file.type === "application/pdf" ? (
                  <iframe title="Authorized original document" src={file.url} />
                ) : (
                  <img className="original-image" src={file.url} alt="Authorized original document" />
                )}
              </section>
            )}
          </article>
        )}
      </div>
    </>
  );
}

function TimelineWorkspace({
  timeline,
  onOpen,
}: {
  timeline?: Timeline;
  onOpen: (document: MedicalDocument) => void;
}) {
  return (
    <>
      <div className="section-explanation">
        <span className="eyebrow">AUTHORIZED TIMELINE</span>
        <p>Newest first · uses the document date when available, otherwise the UTC upload date.</p>
      </div>
      {timeline?.entries.map((entry) => (
        <article className="timeline-event" key={entry.source_document_id}>
          <time>{entry.event_date}</time>
          <div className="timeline-marker" aria-hidden="true" />
          <div className="timeline-card">
            <h3>{entry.document.original_filename}</h3>
            <p>{entry.document.hospital_name || "Hospital not provided"} · {entry.date_source === "document_date" ? "Document date" : "Upload date fallback"}</p>
            <p className="muted">Processing: {entry.document.processing_status}</p>
            <button className="quiet" onClick={() => onOpen(entry.document)}>Open source record →</button>
          </div>
        </article>
      ))}
      {timeline && !timeline.entries.length && <Empty>No shared timeline entries.</Empty>}
      {timeline?.pagination.has_more && (
        <p className="pagination-note">Showing the first 100 entries. Use record filters to narrow your review.</p>
      )}
    </>
  );
}

function SummaryWorkspace({
  history,
  onOpen,
}: {
  history?: History;
  onOpen: (id: string) => void;
}) {
  return (
    <>
      <div className="section-explanation">
        <span className="eyebrow">SHARED SOURCE REVIEW</span>
        <p>Only summaries from the authorized share appear. Missing evidence is not inferred.</p>
      </div>
      {history?.entries.map((entry) => (
        <article className="detail summary-detail" key={entry.source_document_id}>
          <span className="eyebrow">{entry.date} · {entry.date_source}</span>
          {entry.summary ? (
            <SummaryView summary={entry.summary} />
          ) : entry.text ? (
            <p className="answer">{entry.text}</p>
          ) : (
            <p>Summary unavailable or insufficient source evidence.</p>
          )}
          <button className="quiet" onClick={() => onOpen(entry.source_document_id)}>Open source record →</button>
        </article>
      ))}
      {history && !history.entries.length && <Empty>No summaries available for this share.</Empty>}
      {history?.limitations?.map((limitation) => (
        <p key={limitation} className="muted limitation">{limitation}</p>
      ))}
    </>
  );
}

function AskWorkspace({
  busy,
  question,
  setQuestion,
  answer,
  onAsk,
  onOpen,
}: {
  busy: boolean;
  question: string;
  setQuestion: (value: string) => void;
  answer?: RagResult;
  onAsk: () => void;
  onOpen: (id: string) => void;
}) {
  const suggestions = [
    "What measurements are reported in these records?",
    "What document dates are stated in the shared reports?",
    "Which medicines are listed in the shared prescriptions?",
  ];
  return (
    <div className="ask-layout">
      <section className="ask-conversation">
        <div className="section-explanation">
          <span className="eyebrow">AUTHORIZED EVIDENCE RESEARCH</span>
          <p>Ask only factual questions about the records authorized for this share.</p>
        </div>
        <div className="suggestions" aria-label="Suggested questions">
          {suggestions.map((suggestion) => (
            <button key={suggestion} className="suggestion" disabled={busy} onClick={() => setQuestion(suggestion)}>
              {suggestion}
            </button>
          ))}
        </div>
        {answer && (
          <article className="answer-card">
            <div className="answer-heading">
              <span className={answer.status === "insufficient" ? "status-pill insufficient" : "status-pill"}>
                {answer.status === "insufficient" ? "INSUFFICIENT EVIDENCE" : "GROUNDED RESPONSE"}
              </span>
              <span className="mode-pill">Mode: {answer.mode}</span>
            </div>
            <p className="answer">{answer.answer}</p>
            {answer.status === "insufficient" && (
              <p className="muted">The selected evidence did not support an answer, so no conclusion is presented.</p>
            )}
          </article>
        )}
        <form
          className="question-form"
          onSubmit={(event) => {
            event.preventDefault();
            onAsk();
          }}
        >
          <label>
            Your question
            <textarea
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
              maxLength={1000}
              required
              placeholder="What measurements are reported in these records?"
            />
          </label>
          <div className="composer-footer">
            <span>{question.length} / 1000 characters</span>
            <button disabled={busy || !question.trim()}>Ask shared records →</button>
          </div>
        </form>
      </section>

      <aside className="evidence-rail" aria-label="Evidence and boundaries">
        <div className="rail-card">
          <div className="rail-heading"><span className="rail-icon">◇</span><h3>Evidence</h3></div>
          {answer?.citations.length ? (
            answer.citations.map((citation) => (
              <blockquote key={citation.id}>
                <b>{citation.id} · {citation.document_name}</b>
                <p>{citation.document_date ?? citation.upload_date?.slice(0, 10)} · {citation.page === null ? "Page not available" : `Page ${citation.page}`}</p>
                <p>“{citation.quote}”</p>
                <button className="quiet" onClick={() => onOpen(citation.document_id)}>Open cited record →</button>
              </blockquote>
            ))
          ) : (
            <p className="muted">Supporting sources appear here after the backend returns them.</p>
          )}
        </div>
        <div className="rail-card boundaries">
          <h3>Clinical boundaries</h3>
          <p>Answers are limited to authorized evidence.</p>
          <p>No diagnosis or treatment recommendation is provided.</p>
          <p>No conclusion is fabricated when evidence is missing.</p>
        </div>
      </aside>
    </div>
  );
}

type ClinicalState =
  | { status: "loading" }
  | { status: "ready"; data: ClinicalContext }
  | { status: "unavailable" }
  | { status: "ended" };

const words = (value: string) => value.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());

function ClinicalContextPanel({ state, onRetry }: { state: ClinicalState; onRetry: () => void }) {
  const data = state.status === "ready" ? state.data : undefined;
  return (
    <section className="clinical-context" aria-labelledby="clinical-title" data-testid="clinical-context">
      <div className="clinical-head">
        <div>
          <span className="context-kicker">CLINICAL CONTEXT</span>
          <h2 id="clinical-title">Allergies and family history</h2>
        </div>
        <span className="provenance-tag">Patient-reported · not clinician-verified</span>
      </div>
      {state.status === "loading" && <p role="status" className="clinical-note">Loading clinical context…</p>}
      {state.status === "unavailable" && (
        <div className="clinical-note unavailable" role="alert">
          <p>Clinical context is temporarily unavailable. This does not mean nothing is recorded or that the patient has no known allergies.</p>
          <button type="button" className="secondary" onClick={onRetry}>Try again</button>
        </div>
      )}
      {state.status === "ended" && (
        <p className="clinical-note" role="status">Access has ended, so clinical context is no longer shown.</p>
      )}
      {data && (
        <>
          <p className="clinical-access">
            <b>{data.consent.mode === "full" ? "Full record access" : "Restricted access"}</b> · {data.consent.record_count} shared{" "}
            {data.consent.record_count === 1 ? "document" : "documents"} · Clinical context shared by the patient:{" "}
            {[data.consent.include_allergies && "allergies", data.consent.include_family_history && "family history"].filter(Boolean).join(" and ") ||
              "none"}
          </p>
          <div className="clinical-grid">
            <ClinicalCategory
              title="Patient allergies"
              noun="allergies"
              category={data.allergies}
              render={(item: DoctorAllergy) => (
                <li key={item.id}>
                  <strong>{item.allergen}</strong>
                  <span className="clinical-tags">
                    <span>{words(item.category)}</span>
                    <span>{!item.severity || item.severity === "unknown" ? "Severity not stated" : `Severity: ${item.severity} (as reported)`}</span>
                    <span>{item.status === "unknown" ? "Status not stated" : words(item.status)}</span>
                  </span>
                  {item.reaction && <small>Reaction: {item.reaction}</small>}
                  {item.onset_date && <small>Since: {item.onset_date}</small>}
                  {item.notes && <small>Notes: {item.notes}</small>}
                </li>
              )}
            />
            <ClinicalCategory
              title="Family medical history"
              noun="family history"
              category={data.family_history}
              render={(item: DoctorFamilyHistoryEntry) => (
                <li key={item.id}>
                  <strong>{item.condition}</strong>
                  <span className="clinical-tags">
                    <span>{words(item.relative)}</span>
                    {item.age_at_onset !== null && <span>Age at onset: {item.age_at_onset}</span>}
                  </span>
                  {item.notes && <small>Notes: {item.notes}</small>}
                </li>
              )}
            />
          </div>
          <p className="clinical-foot">Entered by the patient. It has not been checked by a doctor or read from the patient&apos;s reports, and it may be incomplete.</p>
        </>
      )}
    </section>
  );
}

function ClinicalCategory<T>({
  title,
  noun,
  category,
  render,
}: {
  title: string;
  noun: string;
  category: SharedCategory<T>;
  render: (item: T) => ReactNode;
}) {
  const heading = `clinical-${noun.replace(/\s/g, "-")}`;
  return (
    <section className="clinical-category" aria-labelledby={heading}>
      <h3 id={heading}>{title}</h3>
      {!category.shared ? (
        <p className="clinical-state not-shared">
          <b>Not shared by the patient.</b> The patient did not include {noun} in this share. This is not a statement that there are none.
        </p>
      ) : category.items.length === 0 ? (
        <p className="clinical-state empty-shared">
          <b>None recorded.</b> The patient shared their {noun} and has recorded nothing. It may still be incomplete.
        </p>
      ) : (
        <ul className="clinical-list">{category.items.map(render)}</ul>
      )}
    </section>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="empty">
      <span aria-hidden="true">▤</span>
      <h3>{children}</h3>
      <p>Only records authorized by the patient can appear here.</p>
    </div>
  );
}

function SummaryView({ summary }: { summary: Summary }) {
  const facts = summary.reported_information?.filter((fact) => fact.measurement) ?? [];
  return (
    <section className="summary">
      <span className="eyebrow">INFORMATIONAL · {summary.mode}</span>
      <p className="answer">{summary.text}</p>
      {!!facts.length && (
        <div className="reported-values" aria-label="Exact values reported in the document">
          <h3>Exact reported values</h3>
          {facts.map((fact) => {
            const measurement = fact.measurement!;
            const value = measurement.value?.decimal ?? measurement.value?.text ?? "Value not provided";
            const operator = measurement.operator?.symbol && measurement.operator.symbol !== "=" ? `${measurement.operator.symbol} ` : "";
            const unit = measurement.unit?.text ?? "";
            const range = measurement.reported_range?.text;
            return (
              <div className="reported-value" key={fact.id}>
                <div>
                  <strong>{measurement.label.text}</strong>
                  {range ? <small>Printed range: {range}</small> : <small>No range printed</small>}
                </div>
                <b>{operator}{value}{unit ? ` ${unit}` : ""}</b>
              </div>
            );
          })}
        </div>
      )}
      <p className="muted">
        Generated {new Date(summary.generated_at).toLocaleString()} · {summary.provider ?? "Provider unspecified"} · {summary.model ?? "Model unspecified"}
      </p>
      {summary.limitations.map((limitation) => (
        <p key={limitation} className="muted">{limitation}</p>
      ))}
    </section>
  );
}
