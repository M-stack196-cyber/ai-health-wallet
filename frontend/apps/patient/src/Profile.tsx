// Profile (Sprint 2). Sections: Personal details, Allergies, Family medical history, Guardian, Account security, Privacy, Data controls.
// Everything the patient types into Allergies and Family medical history is patient-reported and never checked by anyone.
// It is kept apart from anything read out of reports. Guardian, support-access and deletion behaviour is the same as before.
import React, { useEffect, useState } from "react";
import { Alert, Platform, Pressable, ScrollView, Text, View, useWindowDimensions } from "react-native";
import {
  DELETION_CONFIRMATION,
  ALLERGY_CATEGORIES,
  ALLERGY_SEVERITIES,
  ALLERGY_STATUSES,
  FAMILY_RELATIVES,
  type Allergy,
  type DeletionRequestResult,
  type ErasurePolicy,
  type FamilyHistoryEntry,
  type Guardian,
  type Profile,
  type SupportAccess,
} from "@health-wallet/api";
import type { Context } from "./Workspace";
import { BodyText, Button, Card, CardTitle, Choices, EmptyState, Field, PageHeader, Pill, Skeleton } from "./ui";
import { Icon, type IconName } from "./Icon";
import { focusRing, fonts, radius, touchTarget, useTheme } from "./theme";
import { initialsOf } from "./format";
import { checkDate, isFutureDate, normalizeDate } from "./dates";
import { useWorkspaceData } from "./WorkspaceData";

function confirm(title: string, message: string, action: () => void) {
  Alert.alert(title, message, [
    { text: "Cancel", style: "cancel" },
    { text: "Confirm", style: "destructive", onPress: action },
  ]);
}

export const PROFILE_SECTIONS: [string, IconName][] = [
  ["Personal details", "user"],
  ["Allergies", "alertCircle"],
  ["Family medical history", "users"],
  ["Guardian", "shield"],
  ["Account security", "lock"],
  ["Privacy", "share"],
  ["Data controls", "download"],
];

export const RELATIVE_LABELS: Record<string, string> = {
  mother: "Mother",
  father: "Father",
  sister: "Sister",
  brother: "Brother",
  maternal_grandmother: "Maternal grandmother",
  maternal_grandfather: "Maternal grandfather",
  paternal_grandmother: "Paternal grandmother",
  paternal_grandfather: "Paternal grandfather",
  aunt: "Aunt",
  uncle: "Uncle",
  child: "Child",
  other: "Other relative",
};
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const options = (list: readonly string[]) => Object.fromEntries(list.map((v) => [v, cap(v)]));

/** Small block that says where information came from. Patient-typed and report-read information is never mixed. */
function Provenance({ children }: { children: string }) {
  const t = useTheme();
  return (
    <View
      style={{ flexDirection: "row", gap: 10, alignItems: "flex-start", padding: 12, borderRadius: radius.md, backgroundColor: t.surface2 }}
    >
      <View style={{ marginTop: 1 }}>
        <Icon name="info" size={16} color={t.brandText} />
      </View>
      <Text style={{ flex: 1, fontFamily: fonts.body, fontSize: 13, lineHeight: 19, color: t.ink2 }}>{children}</Text>
    </View>
  );
}

function SectionHead({ icon, title, lead, badge }: { icon: IconName; title: string; lead?: string; badge?: React.ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
      <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: t.brandSoft, alignItems: "center", justifyContent: "center" }}>
        <Icon name={icon} size={20} color={t.brandText} />
      </View>
      <View style={{ flex: 1, minWidth: 160, gap: 2 }}>
        <CardTitle>{title}</CardTitle>
        {!!lead && <BodyText muted>{lead}</BodyText>}
      </View>
      {badge}
    </View>
  );
}

export function ProfilePanelV2({ api, run, busy, session }: Context) {
  const t = useTheme();
  const data = useWorkspaceData();
  const [profile, setProfile] = useState<Profile>(),
    [guardian, setGuardian] = useState<Guardian>(),
    [name, setName] = useState(""),
    [dob, setDob] = useState(""),
    [dobError, setDobError] = useState(""),
    [phone, setPhone] = useState(""),
    [sex, setSex] = useState(""),
    [guardianEmail, setGuardianEmail] = useState(""),
    [saved, setSaved] = useState(""),
    [section, setSection] = useState(PROFILE_SECTIONS[0][0]);
  // Wide windows show every section at once; narrow ones scroll sideways.
  const wideTabs = useWindowDimensions().width >= 900;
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const guardianOpen = !!guardian && ["PENDING", "ACTIVE"].includes(guardian.status);
  const guardianTone =
    guardian?.status === "ACTIVE" ? "ok" : guardian?.status === "PENDING" ? "high" : guardian?.status === "REVOKED" || guardian?.status === "EXPIRED" ? "danger" : "muted";
  const shown = (label: string) => ({ display: section === label ? ("flex" as const) : ("none" as const), gap: 16 });
  const isDirty =
    !!profile &&
    (name.trim() !== profile.full_name ||
      dob.trim() !== (profile.date_of_birth ?? "") ||
      phone.trim() !== (profile.phone_number ?? "") ||
      sex !== (profile.sex_gender ?? ""));

  return (
    <>
      <PageHeader title="Profile" subtitle="Your details, your health background, who can act for you, and how your account is protected." />
      <View style={{ maxWidth: 820, width: "100%", gap: 16 }}>
        {profile && (
          <Card>
            {/* On narrow phones the "Email verified" pill wraps below, so the name and email keep their full width. */}
            <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 16 }}>
              <View style={{ width: 64, height: 64, borderRadius: 32, alignItems: "center", justifyContent: "center", backgroundColor: t.brandSoft }}>
                <Text style={{ fontFamily: fonts.display, fontSize: 22, fontWeight: "600", color: t.brandText }}>{initialsOf(profile.full_name)}</Text>
              </View>
              <View style={{ flexGrow: 1, flexShrink: 1, flexBasis: 180, minWidth: 0, gap: 2 }}>
                <Text numberOfLines={1} style={{ fontFamily: fonts.display, fontSize: 20, fontWeight: "600", color: t.ink }}>
                  {profile.full_name}
                </Text>
                <BodyText muted>{profile.email}</BodyText>
              </View>
              {profile.email_verified ? (
                <Pill tone="ok" icon="checkCircle">
                  Email verified
                </Pill>
              ) : null}
            </View>
          </Card>
        )}

        <ScrollView
          horizontal={!wideTabs}
          showsHorizontalScrollIndicator={false}
          accessibilityRole="tablist"
          style={{ flexGrow: 0 }}
          contentContainerStyle={{ flexDirection: "row", flexWrap: wideTabs ? "wrap" : "nowrap", alignItems: "center", gap: 8, paddingRight: 16 }}
        >
          {PROFILE_SECTIONS.map(([label, icon]) => {
            const active = section === label;
            return (
              <Pressable
                key={label}
                accessibilityRole="tab"
                accessibilityLabel={label}
                accessibilityState={{ selected: active }}
                onPress={() => setSection(label)}
                style={(state) => [
                  {
                    minHeight: touchTarget,
                    flexDirection: "row" as const,
                    alignItems: "center" as const,
                    gap: 8,
                    paddingHorizontal: 14,
                    borderRadius: 12,
                    backgroundColor: active ? t.brandSoft : (state as { hovered?: boolean }).hovered ? t.surface3 : t.surface2,
                  },
                  (state as { focused?: boolean }).focused && focusRing(t),
                ]}
              >
                <Icon name={icon} size={16} color={active ? t.brandText : t.ink2} />
                <Text style={{ fontFamily: fonts.body, fontSize: 13.5, fontWeight: active ? "700" : "500", color: active ? t.brandText : t.ink2 }}>{label}</Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <View style={shown("Personal details")}>
          <Card>
            <SectionHead icon="user" title="Personal details" lead="This is what you gave when you registered." />
            <Field
              label="Full name"
              value={name}
              onChange={(v) => {
                setName(v);
                setSaved("");
              }}
            />
            <Field label="Email" value={profile?.email ?? ""} onChange={() => {}} readOnly />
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
              values={{ "": "Not provided", female: "Female", male: "Male", other: "Other", prefer_not_to_say: "Prefer not to say" }}
              onChange={(v) => {
                setSex(v);
                setSaved("");
              }}
            />
            <BodyText muted>Some labs print different reference ranges by sex. This helps match them.</BodyText>
            <View
              style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 12, borderTopWidth: 1, borderColor: t.line, paddingTop: 16, marginTop: 6 }}
            >
              <BodyText muted>{isDirty ? "Unsaved changes" : saved || "All changes saved"}</BodyText>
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
                    setSaved("Profile updated · " + new Date().toLocaleTimeString());
                    data.refresh();
                  });
                }}
              />
            </View>
          </Card>
        </View>

        <View style={shown("Allergies")}>
          <AllergiesSection api={api} run={run} busy={busy} />
        </View>
        <View style={shown("Family medical history")}>
          <FamilyHistorySection api={api} run={run} busy={busy} />
        </View>

        <View style={shown("Guardian")}>
          <Card>
            <SectionHead
              icon="users"
              title="Guardian Management"
              lead="Manage your trusted guardian relationship."
              badge={<Pill tone={guardianTone}>{"Status: " + (guardian?.status ?? "Loading")}</Pill>}
            />
            {!!guardian?.email && (
              <View style={{ padding: 14, borderRadius: 12, backgroundColor: t.surface2, gap: 5 }}>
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
            <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 12, padding: 14, borderRadius: 12, backgroundColor: t.surface2 }}>
              <Icon name="shield" size={20} color={t.brandText} />
              <View style={{ flex: 1, gap: 5 }}>
                <BodyText>Medical data permissions</BodyText>
                <BodyText muted>
                  A guardian relationship does not automatically grant access to medical records. Record sharing and medical notifications require separate authorization.
                </BodyText>
                <BodyText muted>Replacing a guardian requires new consent.</BodyText>
              </View>
            </View>
            <View style={{ gap: 6, padding: 14, borderRadius: 12, backgroundColor: t.surface2 }}>
              <BodyText>What a guardian receives</BodyText>
              <BodyText muted>
                {"An email invitation to accept or decline. Once accepted, and only if you switch it on under Updates, a short notice that a health update is waiting. " +
                  "They never receive report content or values. Which findings would ever be treated as serious has not been approved by a clinician, so nothing is sent automatically for that."}
              </BodyText>
            </View>
            <Field label="Guardian email" value={guardianEmail} onChange={setGuardianEmail} keyboard="email-address" />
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
                  if (replacement) confirm("Replace guardian?", "The previous guardian loses access immediately. New acceptance is required.", perform);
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
                    confirm("Remove guardian?", "Their current consent will be revoked.", () =>
                      void run(async () => {
                        await api.removeGuardian();
                        await loadGuardian();
                      }, "Guardian removed."),
                    )
                  }
                />
              )}
              <Button title="Refresh guardian status" disabled={busy} variant="ghost" onPress={() => void run(loadGuardian)} />
            </View>
          </Card>
        </View>

        <View style={shown("Account security")}>
          <Card>
            <SectionHead icon="lock" title="Account security" lead="Review your current session and protect your account." />
            <View style={{ padding: 14, borderRadius: 12, backgroundColor: t.surface2, gap: 10 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                <Icon name="shield" size={20} color={t.brandText} />
                <Text style={{ flex: 1, fontFamily: fonts.body, fontSize: 15, fontWeight: "700", color: t.ink }}>
                  {Platform.OS === "web" ? "Current browser session" : "This device"}
                </Text>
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
            <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 12, padding: 14, borderRadius: 12, backgroundColor: t.surface2 }}>
              <Icon name="lock" size={20} color={t.brandText} />
              <View style={{ flex: 1, gap: 6 }}>
                <BodyText>Password security</BodyText>
                <BodyText muted>
                  To change a forgotten password, select "Recover password" on the sign-in screen. After resetting your password, previous sessions are invalidated.
                  Passwords need 15 to 128 characters.
                </BodyText>
              </View>
            </View>
          </Card>
        </View>

        <View style={shown("Privacy")}>
          <Card>
            <SectionHead icon="share" title="Privacy" lead="Who can see what, and how to change it." />
            <View style={{ gap: 8 }}>
              {[
                "Your records are private to you until you share them. Sharing is chosen record by record on the Sharing screen and can be ended at any time.",
                "A guardian does not see your records because of being a guardian.",
                "Administrators run the service but cannot open, download or edit your medical records.",
                "Allergies and family history you enter are visible only to you in this app.",
              ].map((line) => (
                <View key={line} style={{ flexDirection: "row", gap: 10, alignItems: "flex-start" }}>
                  <View style={{ marginTop: 3 }}>
                    <Icon name="checkCircle" size={15} color={t.brandText} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <BodyText muted>{line}</BodyText>
                  </View>
                </View>
              ))}
            </View>
          </Card>
          <SupportAccessCard api={api} run={run} busy={busy} />
        </View>

        <View style={shown("Data controls")}>
          <Card>
            <SectionHead icon="download" title="Your data" lead="Download a complete archive of your profile, audit records, and uploaded documents." />
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10, padding: 12, borderRadius: radius.md, backgroundColor: t.surface2 }}>
              <Icon name="info" size={18} color={t.ink2} />
              <View style={{ flex: 1 }}>
                <BodyText muted>
                  Full data archive ZIP export is pending asynchronous server implementation. Individual records can be downloaded in Records.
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
          <DeletionRequestCard api={api} session={session} run={run} busy={busy} />
        </View>
      </View>
    </>
  );
}

type ClinicalApi = Pick<Context, "api" | "run" | "busy">;

/** Reads a list once. `unavailable` means this build has no client for the endpoint, which is said plainly instead of faking it. */
function useList<T>(load: (() => Promise<T[]>) | undefined) {
  const [items, setItems] = useState<T[]>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    if (!load) return;
    void load().then(
      (r) => live && setItems(r),
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return { items, setItems, failed, unavailable: !load };
}

const ALLERGY_NOTE =
  "Entered by you. Not checked by a doctor or by this app, and not read from your reports. Anything you add here is only your own record of it.";

function AllergiesSection({ api, run, busy }: ClinicalApi) {
  const t = useTheme();
  const { items, setItems, failed, unavailable } = useList<Allergy>(api.allergies ? async () => (await api.allergies!()).allergies : undefined);
  const [editing, setEditing] = useState<string | "new" | null>(null);
  const [form, setForm] = useState({ allergen: "", category: "medication", reaction: "", severity: "unknown", status: "unknown", onset: "", notes: "" });
  const [error, setError] = useState("");
  const set = (k: keyof typeof form) => (v: string) => {
    setError("");
    setForm((f) => ({ ...f, [k]: v }));
  };
  const open = (a?: Allergy) => {
    setError("");
    setEditing(a ? a.id : "new");
    setForm(
      a
        ? { allergen: a.allergen, category: a.category, reaction: a.reaction ?? "", severity: a.severity, status: a.status, onset: a.onset_date ?? "", notes: a.notes ?? "" }
        : { allergen: "", category: "medication", reaction: "", severity: "unknown", status: "unknown", onset: "", notes: "" },
    );
  };
  function save() {
    const allergen = form.allergen.trim();
    if (!allergen) return setError("Enter what you are allergic to.");
    if ([...allergen].length > 120) return setError("Use 120 characters or fewer for the allergen.");
    if ([...form.reaction.trim()].length > 200) return setError("Use 200 characters or fewer for the reaction.");
    if ([...form.notes.trim()].length > 500) return setError("Use 500 characters or fewer for notes.");
    let onset: string | null = null;
    if (form.onset.trim()) {
      try {
        onset = normalizeDate(form.onset);
      } catch (e) {
        return setError(e instanceof Error ? e.message : "Enter a valid date.");
      }
      if (onset < "1900-01-01" || isFutureDate(onset)) return setError("The start date must be between 1900 and today.");
    }
    const body = {
      allergen,
      category: form.category as Allergy["category"],
      reaction: form.reaction.trim() || null,
      severity: form.severity as Allergy["severity"],
      status: form.status as Allergy["status"],
      onset_date: onset,
      notes: form.notes.trim() || null,
    };
    void run(async () => {
      if (editing === "new") {
        const created = (await api.addAllergy!(body)).allergy;
        setItems((l) => [...(l ?? []), created]);
      } else {
        const updated = (await api.updateAllergy!(editing!, body)).allergy;
        setItems((l) => (l ?? []).map((x) => (x.id === updated.id ? updated : x)));
      }
      setEditing(null);
    }, "Allergy saved.");
  }
  return (
    <Card>
      <SectionHead icon="alertCircle" title="Allergies" lead="Things you know you react to." badge={<Pill tone="muted">Patient-reported</Pill>} />
      <Provenance>{ALLERGY_NOTE}</Provenance>
      {unavailable ? (
        <EmptyState title="Not available yet">Allergy entries cannot be saved from this version of the app yet.</EmptyState>
      ) : failed ? (
        <BodyText muted>Your allergies could not be loaded. Please try again later.</BodyText>
      ) : !items ? (
        <Skeleton lines={2} />
      ) : items.length === 0 && !editing ? (
        <EmptyState title="No allergies added">Add one if you want to keep a note of it. You can skip this.</EmptyState>
      ) : (
        items.map((a) => (
          <View key={a.id} style={{ gap: 6, padding: 14, borderRadius: radius.md, backgroundColor: t.surface2 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <Text style={{ fontFamily: fonts.body, fontSize: 15, fontWeight: "700", color: t.ink }}>{a.allergen}</Text>
              <Pill tone="muted">{cap(a.category)}</Pill>
              <Pill tone={a.severity === "severe" ? "danger" : a.severity === "moderate" ? "high" : "muted"}>{"Severity: " + a.severity}</Pill>
              <Pill tone="muted">{"Status: " + a.status}</Pill>
            </View>
            {!!a.reaction && <BodyText muted>{"Reaction: " + a.reaction}</BodyText>}
            {!!a.onset_date && <BodyText muted>{"Since: " + a.onset_date}</BodyText>}
            {!!a.notes && <BodyText muted>{"Notes: " + a.notes}</BodyText>}
            <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
              <Button title={"Edit " + a.allergen} variant="ghost" disabled={busy} onPress={() => open(a)} />
              <Button
                title={"Delete " + a.allergen}
                variant="dangerGhost"
                disabled={busy}
                onPress={() =>
                  confirm("Delete this allergy?", "It is removed from your profile.", () =>
                    void run(async () => {
                      await api.removeAllergy!(a.id);
                      setItems((l) => (l ?? []).filter((x) => x.id !== a.id));
                    }, "Allergy deleted."),
                  )
                }
              />
            </View>
          </View>
        ))
      )}
      {!unavailable && !failed && items && !editing && (
        <View style={{ flexDirection: "row" }}>
          <Button title="Add allergy" icon="check" variant="secondary" disabled={busy} onPress={() => open()} />
        </View>
      )}
      {editing && (
        <View style={{ gap: 12, padding: 14, borderRadius: radius.md, borderWidth: 1, borderColor: t.line }}>
          <Field label="Allergen" value={form.allergen} onChange={set("allergen")} maxLength={120} />
          <Choices label="Allergy type" value={form.category} values={options(ALLERGY_CATEGORIES)} onChange={set("category")} />
          <Field label="Reaction (optional)" value={form.reaction} onChange={set("reaction")} maxLength={200} />
          <Choices label="Severity" value={form.severity} values={options(ALLERGY_SEVERITIES)} onChange={set("severity")} />
          <Choices label="Allergy status" value={form.status} values={options(ALLERGY_STATUSES)} onChange={set("status")} />
          <Field label="Since (optional, e.g. 2020-05-01)" value={form.onset} onChange={set("onset")} />
          <Field label="Notes (optional)" value={form.notes} onChange={set("notes")} multiline maxLength={500} minHeight={80} />
          {!!error && (
            <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={{ fontFamily: fonts.body, fontSize: 13, color: t.danger }}>
              {error}
            </Text>
          )}
          <View style={{ flexDirection: "row", gap: 10, flexWrap: "wrap" }}>
            <Button title="Save allergy" disabled={busy} onPress={save} />
            <Button title="Cancel" variant="ghost" disabled={busy} onPress={() => setEditing(null)} />
          </View>
        </View>
      )}
    </Card>
  );
}

function FamilyHistorySection({ api, run, busy }: ClinicalApi) {
  const t = useTheme();
  const { items, setItems, failed, unavailable } = useList<FamilyHistoryEntry>(
    api.familyHistory ? async () => (await api.familyHistory!()).family_history : undefined,
  );
  const [editing, setEditing] = useState<string | "new" | null>(null);
  const blank = { relative: "mother", condition: "", age: "", notes: "" };
  const [form, setForm] = useState(blank);
  const [error, setError] = useState("");
  const set = (k: keyof typeof blank) => (v: string) => {
    setError("");
    setForm((f) => ({ ...f, [k]: v }));
  };
  const open = (e?: FamilyHistoryEntry) => {
    setError("");
    setEditing(e ? e.id : "new");
    setForm(e ? { relative: e.relative, condition: e.condition, age: e.age_at_onset === null ? "" : String(e.age_at_onset), notes: e.notes ?? "" } : blank);
  };
  function save() {
    const condition = form.condition.trim();
    if (!condition) return setError("Enter the condition.");
    if ([...condition].length > 120) return setError("Use 120 characters or fewer for the condition.");
    if ([...form.notes.trim()].length > 500) return setError("Use 500 characters or fewer for notes.");
    let age: number | null = null;
    if (form.age.trim()) {
      age = Number(form.age.trim());
      if (!/^\d{1,3}$/.test(form.age.trim()) || age > 120) return setError("Age must be a whole number from 0 to 120.");
    }
    const body = { relative: form.relative as FamilyHistoryEntry["relative"], condition, age_at_onset: age, notes: form.notes.trim() || null };
    void run(async () => {
      if (editing === "new") {
        const created = (await api.addFamilyHistory!(body)).family_history_entry;
        setItems((l) => [...(l ?? []), created]);
      } else {
        const updated = (await api.updateFamilyHistory!(editing!, body)).family_history_entry;
        setItems((l) => (l ?? []).map((x) => (x.id === updated.id ? updated : x)));
      }
      setEditing(null);
    }, "Family history saved.");
  }
  return (
    <Card>
      <SectionHead icon="users" title="Family medical history" lead="Conditions that run in your family." badge={<Pill tone="muted">Patient-reported</Pill>} />
      <Provenance>
        Entered by you from what you know. Not checked by anyone and not read from your reports. You pick the kind of relative from a list, so no names are stored.
      </Provenance>
      {unavailable ? (
        <EmptyState title="Not available yet">Family history cannot be saved from this version of the app yet.</EmptyState>
      ) : failed ? (
        <BodyText muted>Your family history could not be loaded. Please try again later.</BodyText>
      ) : !items ? (
        <Skeleton lines={2} />
      ) : items.length === 0 && !editing ? (
        <EmptyState title="No family history added">Add what you know. You can skip this.</EmptyState>
      ) : (
        items.map((e) => (
          <View key={e.id} style={{ gap: 6, padding: 14, borderRadius: radius.md, backgroundColor: t.surface2 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <Text style={{ fontFamily: fonts.body, fontSize: 15, fontWeight: "700", color: t.ink }}>{e.condition}</Text>
              <Pill tone="muted">{RELATIVE_LABELS[e.relative] ?? e.relative}</Pill>
            </View>
            {e.age_at_onset !== null && <BodyText muted>{"Age when it began: " + e.age_at_onset}</BodyText>}
            {!!e.notes && <BodyText muted>{"Notes: " + e.notes}</BodyText>}
            <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
              <Button title={"Edit " + e.condition} variant="ghost" disabled={busy} onPress={() => open(e)} />
              <Button
                title={"Delete " + e.condition}
                variant="dangerGhost"
                disabled={busy}
                onPress={() =>
                  confirm("Delete this entry?", "It is removed from your profile.", () =>
                    void run(async () => {
                      await api.removeFamilyHistory!(e.id);
                      setItems((l) => (l ?? []).filter((x) => x.id !== e.id));
                    }, "Family history entry deleted."),
                  )
                }
              />
            </View>
          </View>
        ))
      )}
      {!unavailable && !failed && items && !editing && (
        <View style={{ flexDirection: "row" }}>
          <Button title="Add family history" icon="check" variant="secondary" disabled={busy} onPress={() => open()} />
        </View>
      )}
      {editing && (
        <View style={{ gap: 12, padding: 14, borderRadius: radius.md, borderWidth: 1, borderColor: t.line }}>
          <Choices label="Relative" value={form.relative} values={RELATIVE_LABELS} onChange={set("relative")} />
          <Field label="Condition" value={form.condition} onChange={set("condition")} maxLength={120} />
          <Field label="Age when it began (optional)" value={form.age} onChange={set("age")} keyboard="number-pad" maxLength={3} />
          <Field label="Notes (optional)" value={form.notes} onChange={set("notes")} multiline maxLength={500} minHeight={80} />
          {!!error && (
            <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={{ fontFamily: fonts.body, fontSize: 13, color: t.danger }}>
              {error}
            </Text>
          )}
          <View style={{ flexDirection: "row", gap: 10, flexWrap: "wrap" }}>
            <Button title="Save family history" disabled={busy} onPress={save} />
            <Button title="Cancel" variant="ghost" disabled={busy} onPress={() => setEditing(null)} />
          </View>
        </View>
      )}
    </Card>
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
function DeletionRequestCard({ api, session, run, busy }: Pick<Context, "api" | "session" | "run" | "busy">) {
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
          <Pill tone={result.deletion_request.state === "blocked_legal_hold" ? "danger" : "high"}>
            {result.deletion_request.state.replaceAll("_", " ")}
          </Pill>
        </View>
        <BodyText>
          Your request was received. Access to this account has ended: every sign-in, doctor share and guardian link was stopped.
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
        <View style={{ padding: 14, borderRadius: 12, backgroundColor: t.surface2, gap: 6 }}>
          <BodyText>1. Immediate access changes</BodyText>
          <BodyText muted>
            Your sessions end, doctor sharing stops, and your guardian link is removed immediately after a successful deletion request.
          </BodyText>
        </View>
        <View style={{ padding: 14, borderRadius: 12, backgroundColor: t.surface2, gap: 6 }}>
          <BodyText>2. What happens to your data</BodyText>
          <BodyText muted>
            Medical records are not permanently erased the moment you submit this request. {erasureSentence(policy)} You can manage individual
            document access from the Records library.
          </BodyText>
        </View>
        <View style={{ padding: 14, borderRadius: 12, backgroundColor: t.surface2, gap: 6 }}>
          <BodyText>3. Before you continue</BodyText>
          <BodyText muted>
            You cannot reverse the account access revocation from this app. To submit a request, enter your current password and the exact
            confirmation phrase.
          </BodyText>
        </View>
      </View>
      {!open ? (
        <View style={{ flexDirection: "row" }}>
          <Button title="Start deletion request" icon="trash" variant="dangerGhost" disabled={busy} onPress={() => setOpen(true)} />
        </View>
      ) : (
        <>
          <Field label="Current password" value={password} onChange={setPassword} secret />
          <Field label={"Type " + DELETION_CONFIRMATION + " to confirm"} value={confirmation} onChange={setConfirmation} />
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
            <Button
              title="Submit deletion request"
              variant="danger"
              disabled={busy || !ready}
              onPress={() =>
                confirm("Request account deletion?", "Your access ends immediately. This cannot be undone from the app.", () =>
                  void run(async () => {
                    try {
                      setResult(await api.requestAccountDeletion(password, confirmation));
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
