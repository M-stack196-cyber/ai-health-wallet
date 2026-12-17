// Health updates (C9): the patient's settings for the combined update, and the notification centre that lists each update.
// Wording is calm and descriptive. Nothing here diagnoses, ranks urgency or gives advice.
import React, { useEffect, useState } from "react";
import { View } from "react-native";
import {
  patientApi,
  type DigestDetail,
  type DigestIntervalUnit,
  type DigestSettings,
  type DigestSummary,
} from "@health-wallet/api";
import { BodyText, Button, Card, CardTitle, Choices, EmptyState, Field, Notice, Pill, Skeleton } from "./ui";

type Api = ReturnType<typeof patientApi>;
type Props = {
  api: Api;
  run: (fn: () => Promise<void>, success?: string) => Promise<void>;
  busy: boolean;
  /** Opens the Records screen on the named file so the person can read the original report. */
  onOpenReport?: (filename: string) => void;
};
const units: Record<string, string> = { seconds: "Seconds", minutes: "Minutes", hours: "Hours", days: "Days" };
const comparisonText: Record<string, string> = {
  below: "Below the printed range",
  within: "Within the printed range",
  above: "Above the printed range",
  unable: "Could not be compared",
};
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString() : "not yet");

export function UpdatesPanel(props: Props) {
  const [version, setVersion] = useState(0);
  return (
    <View style={{ gap: 16 }}>
      <UpdateSettingsCard {...props} onSaved={() => setVersion((v) => v + 1)} />
      <UpdateCentre {...props} refresh={version} />
    </View>
  );
}

function UpdateSettingsCard({ api, run, busy, onSaved }: Props & { onSaved: () => void }) {
  const [settings, setSettings] = useState<DigestSettings>();
  const [failed, setFailed] = useState(false);
  const [value, setValue] = useState("24");
  const [unit, setUnit] = useState<string>("hours");
  const [enabled, setEnabled] = useState("on");
  const [email, setEmail] = useState("off");
  const [guardian, setGuardian] = useState("off");
  const [message, setMessage] = useState("");
  const load = (s: DigestSettings) => {
    setSettings(s);
    setValue(String(s.interval.value));
    setUnit(s.interval.unit);
    setEnabled(s.enabled ? "on" : "paused");
    setEmail(s.email_enabled ? "on" : "off");
    setGuardian(s.share_with_guardian ? "on" : "off");
  };
  useEffect(() => {
    let live = true;
    void api.digestSettings().then(
      (r) => { if (live) load(r.settings); },
      () => { if (live) setFailed(true); },
    );
    return () => { live = false; };
  }, [api]);
  if (failed) return <Card><CardTitle>Health updates</CardTitle><BodyText muted>Settings could not be loaded. Please try again later.</BodyText></Card>;
  if (!settings) return <Card><CardTitle>Health updates</CardTitle><Skeleton lines={3} /></Card>;
  const hasGuardian = settings.guardian.status === "ACTIVE";
  const save = () =>
    run(async () => {
      setMessage("");
      const number = Number(value);
      const body: Parameters<Api["updateDigestSettings"]>[0] = {
        enabled: enabled === "on",
        email_enabled: email === "on",
      };
      if (!Number.isInteger(number) || number < 1) { setMessage("Enter a whole number of 1 or more."); return; }
      if (number !== settings.interval.value || unit !== settings.interval.unit) {
        body.interval_value = number;
        body.interval_unit = unit as DigestIntervalUnit;
      }
      if ((guardian === "on") !== settings.share_with_guardian) body.share_with_guardian = guardian === "on";
      load((await api.updateDigestSettings(body)).settings);
      onSaved();
      setMessage("Your update settings were saved.");
    });
  return (
    <Card>
      <CardTitle>Health updates</CardTitle>
      <BodyText muted>
        When new reports have been read, you get one combined update with what the reports themselves say. It is
        information from your own documents, not a diagnosis. Please talk to a healthcare professional about your results.
      </BodyText>
      <Choices label="Updates" value={enabled} values={{ on: "On", paused: "Paused" }} onChange={setEnabled} variant="segmented" />
      <Field label="How often (number)" value={value} onChange={setValue} keyboard="number-pad" maxLength={6} />
      <Choices label="How often (unit)" value={unit} values={units} onChange={setUnit} />
      <BodyText muted>
        {"Allowed: " + Math.round(settings.policy.min_seconds / 60) + " minutes to " + Math.round(settings.policy.max_seconds / 86400) +
          " days. These limits are demo defaults and have not been approved."}
      </BodyText>
      <Choices label="Also e-mail me a short notice" value={email} values={{ off: "No", on: "Yes" }} onChange={setEmail} variant="segmented" />
      <BodyText muted>The e-mail only says that an update is waiting. The details stay in the app.</BodyText>
      <Choices
        label="Tell my guardian that an update is waiting"
        value={guardian}
        values={{ off: "No", on: "Yes" }}
        onChange={setGuardian}
        variant="segmented"
      />
      <BodyText muted>
        {hasGuardian
          ? "Your guardian would get a short notice only. They would not see report content or values. You can switch this off at any time."
          : "You need an accepted guardian first. Add one on the Profile screen."}
      </BodyText>
      <BodyText muted>{"Next update check: " + when(settings.next_run_at) + ". Last update: " + when(settings.last_digest_at) + "."}</BodyText>
      <Notice message={message} />
      <View style={{ flexDirection: "row" }}>
        <Button title="Save update settings" icon="check" disabled={busy} onPress={() => void save()} />
      </View>
    </Card>
  );
}

function UpdateCentre({ api, run, busy, onOpenReport, refresh }: Props & { refresh: number }) {
  const [list, setList] = useState<{ digests: DigestSummary[]; unread: number }>();
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState<DigestDetail>();
  useEffect(() => {
    let live = true;
    setFailed(false);
    void api.digests().then(
      (r) => { if (live) setList({ digests: r.digests, unread: r.unread }); },
      () => { if (live) setFailed(true); },
    );
    return () => { live = false; };
  }, [api, refresh]);
  const show = (id: string) =>
    run(async () => {
      const detail = (await api.digest(id)).digest;
      setOpen(detail);
      await api.markDigestRead(id);
      setList((l) => l && { unread: Math.max(0, l.unread - (l.digests.find((d) => d.id === id)?.unread ? 1 : 0)), digests: l.digests.map((d) => (d.id === id ? { ...d, unread: false } : d)) });
    });
  return (
    <Card>
      <CardTitle>{"Your updates" + (list && list.unread > 0 ? " (" + list.unread + " new)" : "")}</CardTitle>
      {failed ? (
        <BodyText muted>Your updates could not be loaded. Please try again later.</BodyText>
      ) : !list ? (
        <Skeleton lines={3} />
      ) : list.digests.length === 0 ? (
        <EmptyState title="No updates yet">An update appears here after new reports have been read.</EmptyState>
      ) : (
        list.digests.map((d) => (
          <View key={d.id} style={{ gap: 6, paddingVertical: 8 }}>
            <View style={{ flexDirection: "row", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              <BodyText>{when(d.created_at)}</BodyText>
              {d.unread ? <Pill tone="brand">New</Pill> : null}
            </View>
            <BodyText muted>
              {d.documents_included + (d.documents_included === 1 ? " report" : " reports") +
                (d.outside_reference_range > 0 ? ", " + d.outside_reference_range + " value(s) outside the printed range" : "")}
            </BodyText>
            <View style={{ flexDirection: "row" }}>
              <Button title={open?.id === d.id ? "Update opened" : "Open update"} variant="secondary" disabled={busy} onPress={() => void show(d.id)} />
            </View>
          </View>
        ))
      )}
      {open ? <DigestView digest={open} onOpenReport={onOpenReport} onClose={() => setOpen(undefined)} /> : null}
    </Card>
  );
}

function DigestView({ digest, onOpenReport, onClose }: { digest: DigestDetail; onOpenReport?: (filename: string) => void; onClose: () => void }) {
  return (
    <View style={{ gap: 10, paddingTop: 8 }}>
      <BodyText>{digest.summary}</BodyText>
      <BodyText muted>{digest.disclaimer}</BodyText>
      {digest.documents.map((d) => (
        <View key={d.document_id} style={{ gap: 6, paddingVertical: 6 }}>
          <BodyText>{d.filename}</BodyText>
          {d.outcome !== "included" ? <BodyText muted>This report could not be summarised reliably.</BodyText> : null}
          {d.summary.map((s, i) => (
            <View key={"s" + i}>
              <BodyText muted>{(s.section === "diagnosis" ? "Diagnosis as written: " : "As written: ") + s.quote}</BodyText>
              <Source e={s.evidence} />
            </View>
          ))}
          {d.lab_findings.map((f, i) => (
            <View key={"l" + i} style={{ gap: 2 }}>
              <BodyText>
                {f.label + (f.value ? ": " + f.value + (f.unit ? " " + f.unit : "") : "") + (f.reference_range ? " (printed range " + f.reference_range + ")" : "")}
              </BodyText>
              <View style={{ flexDirection: "row" }}><Pill tone={f.comparison === "within" ? "ok" : "muted"}>{comparisonText[f.comparison]}</Pill></View>
              <BodyText muted>{f.explanation}</BodyText>
              <Source e={f.evidence} />
            </View>
          ))}
          {onOpenReport ? <View style={{ flexDirection: "row" }}><Button title="Open report" variant="ghost" onPress={() => onOpenReport(d.filename)} /></View> : null}
        </View>
      ))}
      <BodyText muted>{digest.serious_findings_note}</BodyText>
      {digest.deliveries.length > 0 ? (
        <View style={{ gap: 4 }}>
          <BodyText>Where this update was sent</BodyText>
          {digest.deliveries.map((x, i) => (
            <BodyText key={"d" + i} muted>
              {(x.recipient === "guardian" ? "Your guardian" : "You") + ", " + (x.channel === "email" ? "by e-mail" : "in the app") +
                (x.detail_level === "notice" ? " (a short notice only)" : "") + ": " + x.state.replaceAll("_", " ") +
                (x.read_at ? ", read " + when(x.read_at) : "")}
            </BodyText>
          ))}
        </View>
      ) : null}
      <View style={{ flexDirection: "row" }}><Button title="Close update" variant="ghost" onPress={onClose} /></View>
    </View>
  );
}

function Source({ e }: { e: DigestDetail["documents"][number]["lab_findings"][number]["evidence"] }) {
  return (
    <BodyText muted>
      {"Source: " + e.filename + (e.page ? ", page " + e.page : "") + ", read " + when(e.processed_at) +
        (e.source_sha256 ? ", file fingerprint " + e.source_sha256.slice(0, 12) : "")}
    </BodyText>
  );
}
