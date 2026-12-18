// Sprint 2: the Records workspace. A professional list of the patient's own documents with search, filters, sorting,
// real extraction and search-index status, and a preview pane on wide screens. Phones get touch-first cards and a filter sheet.
// Titles come only from real metadata. Status words come only from the status endpoints; unknown is shown as unavailable.
import { useEffect, useRef, useState } from "react";
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { searchLoaded, safeMessage, type Category, type MedicalDocument } from "@health-wallet/api";
import { normalizeDate } from "./dates";
import { BodyText, Button, Card, Choices, EmptyState, Field, Skeleton } from "./ui";
import { Icon } from "./Icon";
import { focusRing, fonts, radius, shadow, typeScale, useTheme } from "./theme";
import { categoryLook, formatDisplayDate, formatDocSubtitle } from "./format";
import { StatusChip, extractionChip, indexingChip } from "./design";
import { useWorkspaceData } from "./WorkspaceData";
import { RecordSheetV2, recordTitle } from "./RecordDetailV2";
import type { Context, Navigate } from "./Workspace";

type Status = { extraction: string | null; indexing: string | null };
/** How many loaded records get an automatic status lookup (two small requests each). Others are fetched when selected. */
const AUTO_STATUS = 12;
const SORTS: Record<string, string> = {
  doc_new: "Newest document first",
  doc_old: "Oldest document first",
  up_new: "Recently uploaded",
  name: "File name A to Z",
  hospital: "Hospital or lab A to Z",
};
const cmp = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: "base" });
function sortRecords(list: MedicalDocument[], sort: string) {
  const out = [...list];
  if (sort === "doc_old") return out.sort((a, b) => a.sort_date.localeCompare(b.sort_date));
  if (sort === "up_new") return out.sort((a, b) => b.uploaded_at.localeCompare(a.uploaded_at));
  if (sort === "name") return out.sort((a, b) => cmp(a.original_filename, b.original_filename));
  if (sort === "hospital") return out.sort((a, b) => cmp(a.hospital_name, b.hospital_name));
  return out.sort((a, b) => b.sort_date.localeCompare(a.sort_date));
}
/** "" for empty, null for an invalid date (the field then shows an error), otherwise YYYY-MM-DD. */
function parseDate(s: string): string | null {
  try {
    return normalizeDate(s);
  } catch {
    return null;
  }
}

function Chips({ d, status, failedLabel }: { d: MedicalDocument; status: Status | "loading" | undefined; failedLabel?: string }) {
  if (d.processing_status === "failed") return <StatusChip kind="problem" label={failedLabel ?? "Processing failed"} />;
  if (status === "loading") return <StatusChip kind="unknown" label="Checking…" />;
  if (!status) return <StatusChip kind="unknown" label="Status not checked" />;
  return (
    <>
      <StatusChip {...extractionChip(status.extraction)} />
      <StatusChip {...indexingChip(status.indexing)} />
    </>
  );
}

function RecordRow({
  d,
  mode,
  selected,
  status,
  busy,
  onPress,
}: {
  d: MedicalDocument;
  mode: "table" | "list" | "card";
  selected: boolean;
  status: Status | "loading" | undefined;
  busy: boolean;
  onPress: () => void;
}) {
  const t = useTheme();
  const look = categoryLook(t, d.category);
  const docDate = d.document_date ? formatDisplayDate(d.document_date) : "No document date";
  const suggested = !!d.date_confirmation_required && !!d.document_date;
  const upload = formatDisplayDate(d.uploaded_at);
  const label = (mode === "card" ? "Open " : "Preview ") + d.original_filename;
  const card = mode === "card";
  const iconBox = (
    <View style={{ width: card ? 44 : 38, height: card ? 44 : 38, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: look.box }}>
      <Icon name={look.icon} size={card ? 22 : 19} color={look.ink} />
    </View>
  );
  const titleBlock = (
    <View style={{ flex: mode === "table" ? 2.4 : 1, minWidth: 0, gap: 2 }}>
      <Text numberOfLines={1} style={{ fontFamily: fonts.body, fontSize: 14.5, fontWeight: "700", color: t.ink }}>
        {recordTitle(d)}
      </Text>
      <Text numberOfLines={1} style={{ fontFamily: fonts.mono, fontSize: 12, color: t.ink2 }}>
        {d.original_filename}
      </Text>
      {mode !== "table" && (
        <Text numberOfLines={1} style={{ fontFamily: fonts.body, fontSize: 12.5, color: t.ink2 }}>
          {[d.hospital_name, docDate + (suggested ? " (suggested)" : ""), formatDocSubtitle(d.content_type, d.size_bytes)].filter(Boolean).join(" · ")}
        </Text>
      )}
      {mode !== "table" && (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, paddingTop: 4 }}>
          <Chips d={d} status={status} />
          {d.processing_status !== "completed" && d.processing_status !== "failed" && (
            <Text style={{ fontFamily: fonts.body, fontSize: 11.5, color: t.ink2, alignSelf: "center" }}>{d.processing_status}</Text>
          )}
        </View>
      )}
    </View>
  );
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: busy, selected }}
      disabled={busy}
      onPress={onPress}
      style={(state) => {
        const h = state as { hovered?: boolean; focused?: boolean };
        return [
          card
            ? {
                flexDirection: "row" as const,
                alignItems: "flex-start" as const,
                gap: 12,
                padding: 14,
                borderRadius: radius.lg,
                borderWidth: 1,
                borderColor: t.line,
                backgroundColor: t.surface,
                minHeight: 72,
              }
            : {
                flexDirection: "row" as const,
                alignItems: "center" as const,
                gap: 12,
                paddingVertical: 12,
                paddingHorizontal: 16,
                minHeight: 60,
                borderTopWidth: 1,
                borderColor: t.line,
                borderLeftWidth: 3,
                borderLeftColor: selected ? t.accent : "transparent",
                backgroundColor: selected ? t.brandSoft : h.hovered ? t.surface2 : "transparent",
              },
          h.focused && focusRing(t, -3),
        ];
      }}
    >
      {iconBox}
      {titleBlock}
      {mode === "table" && (
        <>
          <Text numberOfLines={1} style={{ flex: 1.4, fontFamily: fonts.body, fontSize: 13.5, color: t.ink2 }}>{d.hospital_name}</Text>
          <Text style={{ flex: 1.2, fontFamily: fonts.body, fontSize: 13.5, color: t.ink2 }}>
            {docDate}
            {suggested ? " (suggested)" : ""}
          </Text>
          <Text style={{ flex: 1, fontFamily: fonts.body, fontSize: 13.5, color: t.ink2 }}>{upload}</Text>
          <View style={{ flex: 1.6, gap: 4, alignItems: "flex-start" }}>
            <Chips d={d} status={status} />
            {d.processing_status !== "completed" && d.processing_status !== "failed" && (
              <Text style={{ fontFamily: fonts.body, fontSize: 11.5, color: t.ink2 }}>{d.processing_status}</Text>
            )}
          </View>
        </>
      )}
      <Icon name="chevron" size={16} color={t.ink3} />
    </Pressable>
  );
}

/** The contextual pane beside the list (tablet and desktop). */
function Preview({
  d,
  status,
  busy,
  onOpen,
  onCheck,
}: {
  d?: MedicalDocument;
  status: Status | "loading" | undefined;
  busy: boolean;
  onOpen: () => void;
  onCheck: () => void;
}) {
  const t = useTheme();
  if (!d)
    return (
      <View style={{ padding: 24, gap: 8, alignItems: "center" }}>
        <Icon name="file" size={28} color={t.ink3} />
        <Text style={{ fontFamily: fonts.body, fontSize: 14, color: t.ink2, textAlign: "center" }}>Select a record to preview its details and status.</Text>
      </View>
    );
  const look = categoryLook(t, d.category);
  const facts: [string, string][] = [
    ["Hospital or lab", d.hospital_name || "Not provided"],
    ["Document date", d.document_date ? formatDisplayDate(d.document_date) + (d.date_confirmation_required ? " (suggested, not confirmed)" : "") : "Not provided"],
    ["Uploaded", formatDisplayDate(d.uploaded_at)],
    ["File", formatDocSubtitle(d.content_type, d.size_bytes) || "File"],
  ];
  return (
    <View style={{ padding: 18, gap: 14 }}>
      <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
        <View style={{ width: 48, height: 48, borderRadius: 14, backgroundColor: look.box, alignItems: "center", justifyContent: "center" }}>
          <Icon name={look.icon} size={24} color={look.ink} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text accessibilityRole="header" style={{ fontFamily: fonts.display, fontSize: 18, fontWeight: "700", letterSpacing: -0.3, color: t.ink }}>
            {recordTitle(d)}
          </Text>
          <Text selectable style={{ fontFamily: fonts.mono, fontSize: 12, color: t.ink2, ...(Platform.OS === "web" ? ({ overflowWrap: "anywhere" } as object) : {}) }}>
            {d.original_filename}
          </Text>
        </View>
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
        <Chips d={d} status={status} />
      </View>
      {!status && d.processing_status !== "failed" && (
        <Button title="Check status" variant="soft" icon="refresh" disabled={busy} onPress={onCheck} />
      )}
      <View style={{ gap: 10 }}>
        {facts.map(([k, v]) => (
          <View key={k} style={{ gap: 1 }}>
            <Text style={{ fontFamily: fonts.body, fontSize: 11, letterSpacing: 0.5, color: t.ink3, textTransform: "uppercase" }}>{k}</Text>
            <Text style={{ fontFamily: fonts.body, fontSize: 14, color: t.ink }}>{v}</Text>
          </View>
        ))}
      </View>
      <Button title="Open full record" icon="chevron" disabled={busy} onPress={onOpen} />
    </View>
  );
}

function FilterForm(p: {
  hospital: string;
  setHospital: (s: string) => void;
  from: string;
  setFrom: (s: string) => void;
  to: string;
  setTo: (s: string) => void;
  docFrom: string;
  setDocFrom: (s: string) => void;
  docTo: string;
  setDocTo: (s: string) => void;
  sort: string;
  setSort: (s: string) => void;
  busy: boolean;
  onApply: () => void;
  onClear: () => void;
  canClear: boolean;
}) {
  const bad = (s: string) => (parseDate(s) === null ? "Enter a valid date, for example 2026-11-09." : "");
  return (
    <View style={{ gap: 14 }}>
      <Choices label="Sort records" value={p.sort} values={SORTS} onChange={p.setSort} />
      <Field label="Hospital filter" value={p.hospital} onChange={p.setHospital} />
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
        <View style={{ flex: 1, minWidth: 150 }}>
          <Field label="Uploaded from (e.g. 2026-11-09)" value={p.from} onChange={p.setFrom} trailingIcon="calendar" error={bad(p.from)} />
        </View>
        <View style={{ flex: 1, minWidth: 150 }}>
          <Field label="Uploaded to (e.g. 2026-11-09)" value={p.to} onChange={p.setTo} trailingIcon="calendar" error={bad(p.to)} />
        </View>
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
        <View style={{ flex: 1, minWidth: 150 }}>
          <Field label="Document date from" value={p.docFrom} onChange={p.setDocFrom} trailingIcon="calendar" error={bad(p.docFrom)} />
        </View>
        <View style={{ flex: 1, minWidth: 150 }}>
          <Field label="Document date to" value={p.docTo} onChange={p.setDocTo} trailingIcon="calendar" error={bad(p.docTo)} />
        </View>
      </View>
      <BodyText muted>Hospital and upload dates are checked by the server. Document dates narrow the records already loaded.</BodyText>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
        <Button title="Apply filters / refresh" secondary disabled={p.busy} onPress={p.onApply} />
        {p.canClear && <Button title="Clear filters" variant="ghost" disabled={p.busy} onPress={p.onClear} />}
      </View>
    </View>
  );
}

/** A bottom sheet for phones. Escape closes it on the web. */
function FilterSheet({ onClose, children }: { onClose: () => void; children: React.ReactNode }) {
  const t = useTheme();
  useEffect(() => {
    if (Platform.OS !== "web" || typeof document === "undefined") return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, justifyContent: "flex-end", backgroundColor: t.scrim }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close filters" onPress={onClose} style={StyleSheet.absoluteFill} />
        <View
          role="dialog"
          accessibilityViewIsModal
          accessibilityLabel="Filters and sort"
          style={[{ maxHeight: "88%", backgroundColor: t.surface, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl }, shadow(t, "lg")]}
        >
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: 16, borderBottomWidth: 1, borderColor: t.line }}>
            <Text accessibilityRole="header" style={{ fontFamily: fonts.display, fontSize: 18, fontWeight: "700", color: t.ink }}>Filters and sort</Text>
            <Button title="Done" variant="ghost" onPress={onClose} />
          </View>
          <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 28 }}>{children}</ScrollView>
        </View>
      </View>
    </Modal>
  );
}

export function RecordsPanelV2(
  context: Context & {
    onNavigate?: Navigate;
    initialCategory?: Category;
    initialSearch?: string;
    initialFocusSearch?: boolean;
  },
) {
  const { api, run, busy, live, onNavigate } = context;
  const data = useWorkspaceData();
  const t = useTheme();
  const vw = useWindowDimensions().width;
  const phone = vw < 768;
  const split = !phone;
  const table = vw >= 1360;
  const [records, setRecords] = useState<MedicalDocument[]>([]);
  const [more, setMore] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState(context.initialSearch ?? "");
  const [category, setCategory] = useState<string>(context.initialCategory ?? "");
  const [hospital, setHospital] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [docFrom, setDocFrom] = useState("");
  const [docTo, setDocTo] = useState("");
  const [sort, setSort] = useState("doc_new");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string>();
  const [detail, setDetail] = useState<MedicalDocument>();
  const [statuses, setStatuses] = useState<Record<string, Status | "loading">>({});
  const asked = useRef(new Set<string>());
  const epoch = useRef(0);

  async function load(append = false) {
    const mine = ++epoch.current;
    setError("");
    try {
      const r = await api.records({
        limit: 20,
        offset: append ? records.length : 0,
        hospital: hospital || undefined,
        uploaded_from: normalizeDate(from) || undefined,
        uploaded_to: normalizeDate(to) || undefined,
      });
      if (!live() || mine !== epoch.current) return;
      setRecords(append ? [...records, ...r.documents] : r.documents);
      setMore(r.pagination.has_more);
      setLoaded(true);
    } catch (e) {
      if (!live() || mine !== epoch.current) return;
      setError(safeMessage(e));
      setLoaded(true);
    }
  }
  useEffect(() => {
    void run(() => load());
  }, []);

  useEffect(() => {
    if (!data.documentsReady) return;
    // The documents API is authoritative for aggregate document status.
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
      const status = previous && byId.get(previous.id);
      return previous && status !== undefined && status !== previous.processing_status ? { ...previous, processing_status: status } : previous;
    });
  }, [data.documents, data.documentsReady]);

  // Real status lookups. A failed call means "unavailable", never a guess.
  async function fetchStatus(id: string) {
    asked.current.add(id);
    setStatuses((s) => ({ ...s, [id]: "loading" }));
    const [extraction, indexing] = await Promise.all([
      (async () => (await api.processing(id))?.processing?.status ?? null)().catch(() => null),
      (async () => (await api.indexingStatus(id))?.indexing?.state ?? null)().catch(() => null),
    ]);
    if (live()) setStatuses((s) => ({ ...s, [id]: { extraction, indexing } }));
  }
  useEffect(() => {
    for (const d of records.slice(0, AUTO_STATUS)) {
      if (asked.current.has(d.id) || d.processing_status === "failed") continue;
      const known = data.recordStatus[d.id];
      if (known) {
        asked.current.add(d.id);
        setStatuses((s) => ({ ...s, [d.id]: known }));
      } else void fetchStatus(d.id);
    }
  }, [records]);

  const docFromIso = parseDate(docFrom);
  const docToIso = parseDate(docTo);
  const docFilter = !!(docFromIso || docToIso);
  const count = (c: Category) => records.filter((d) => d.category === c).length;
  const shown = sortRecords(
    searchLoaded(records, search)
      .filter((d) => !category || d.category === category)
      .filter((d) => {
        if (!docFilter) return true;
        const day = d.document_date?.slice(0, 10);
        if (!day) return false;
        return (!docFromIso || day >= docFromIso) && (!docToIso || day <= docToIso);
      }),
    sort,
  );
  const hiddenNoDate = docFilter ? records.filter((d) => !d.document_date).length : 0;
  const serverFilters = [hospital, from, to].filter(Boolean).length;
  const activeCount = serverFilters + [docFrom, docTo].filter(Boolean).length + (sort !== "doc_new" ? 1 : 0);
  const anyFilter = activeCount > 0 || !!search || !!category;

  const selected = shown.find((d) => d.id === selectedId) ?? (split ? shown[0] : undefined);
  useEffect(() => {
    if (selected && split && !asked.current.has(selected.id) && selected.processing_status !== "failed") void fetchStatus(selected.id);
  }, [selected?.id, split]);

  const openFull = (d: MedicalDocument) =>
    void run(async () => {
      setDetail(undefined);
      setDetail((await api.record(d.id)).document);
    });
  const applyServer = () => {
    setDetail(undefined);
    setRecords([]);
    setLoaded(false);
    asked.current.clear();
    setStatuses({});
    void run(() => load());
  };
  const clearAll = () => {
    const hadServer = serverFilters > 0;
    setSearch("");
    setCategory("");
    setHospital("");
    setFrom("");
    setTo("");
    setDocFrom("");
    setDocTo("");
    setSort("doc_new");
    if (hadServer) {
      setRecords([]);
      setLoaded(false);
      asked.current.clear();
      setStatuses({});
      // State above is not yet applied; load with explicit empty filters.
      void run(async () => {
        const mine = ++epoch.current;
        try {
          const r = await api.records({ limit: 20, offset: 0 });
          if (!live() || mine !== epoch.current) return;
          setRecords(r.documents);
          setMore(r.pagination.has_more);
          setError("");
        } catch (e) {
          if (live()) setError(safeMessage(e));
        }
        if (live()) setLoaded(true);
      });
    }
  };

  const form = (
    <FilterForm
      {...{ hospital, setHospital, from, setFrom, to, setTo, docFrom, setDocFrom, docTo, setDocTo, sort, setSort }}
      busy={busy}
      onApply={() => {
        setFiltersOpen(false);
        applyServer();
      }}
      onClear={() => {
        setFiltersOpen(false);
        clearAll();
      }}
      canClear={anyFilter}
    />
  );

  const removable: { key: string; text: string; clear: () => void }[] = [];
  if (hospital) removable.push({ key: "hospital", text: "Hospital: " + hospital, clear: () => setHospital("") });
  if (from || to) removable.push({ key: "uploaded", text: `Uploaded ${from || "…"} to ${to || "…"}`, clear: () => { setFrom(""); setTo(""); } });
  if (docFrom || docTo) removable.push({ key: "docdate", text: `Document date ${docFrom || "…"} to ${docTo || "…"}`, clear: () => { setDocFrom(""); setDocTo(""); } });

  const list = (
    <View style={{ flex: split ? 1 : undefined, minWidth: 0 }}>
      {!loaded && !records.length && (
        <View style={{ padding: 16 }}>
          <Skeleton lines={5} />
        </View>
      )}
      {loaded && !!error && (
        <View style={{ padding: 20, gap: 10, alignItems: "flex-start" }}>
          <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
            <Icon name="alertCircle" size={18} color={t.danger} />
            <Text accessibilityRole="header" style={{ fontFamily: fonts.body, fontSize: 15, fontWeight: "700", color: t.ink }}>Records could not be loaded</Text>
          </View>
          <BodyText muted>{error}</BodyText>
          <Button title="Try again" secondary disabled={busy} onPress={applyServer} />
        </View>
      )}
      {loaded && !error && !records.length && (
        <View style={{ alignItems: "center", paddingBottom: 20 }}>
          <EmptyState title="No records">
            {serverFilters ? "No available records match the filters." : "Upload a report and it will appear here."}
          </EmptyState>
          {serverFilters > 0 ? <Button title="Clear filters" secondary onPress={clearAll} /> : <Button title="Upload a record" icon="upload" onPress={() => onNavigate?.("Upload")} />}
        </View>
      )}
      {!!records.length && table && split && (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 8, paddingHorizontal: 16, backgroundColor: t.surface2, borderTopWidth: 1, borderColor: t.line }}>
          <View style={{ width: 38 }} />
          {([["RECORD", 2.4], ["HOSPITAL OR LAB", 1.4], ["DOCUMENT DATE", 1.2], ["UPLOADED", 1], ["STATUS", 1.6]] as [string, number][]).map(([l, f]) => (
            <Text key={l} style={{ flex: f, fontFamily: fonts.body, fontSize: 11, fontWeight: "700", letterSpacing: 0.6, color: t.ink3 }}>{l}</Text>
          ))}
          <View style={{ width: 16 }} />
        </View>
      )}
      {!!records.length && !shown.length && (
        <View style={{ alignItems: "center", paddingBottom: 20 }}>
          <EmptyState>No loaded records match this search.</EmptyState>
          <Button title="Clear filters" secondary onPress={clearAll} />
        </View>
      )}
      <View style={phone ? { gap: 10, padding: 12 } : undefined}>
        {shown.map((d) => (
          <RecordRow
            key={d.id}
            d={d}
            mode={phone ? "card" : table ? "table" : "list"}
            selected={split && selected?.id === d.id}
            status={d.processing_status === "failed" ? undefined : statuses[d.id]}
            busy={busy}
            onPress={() => (phone ? openFull(d) : setSelectedId(d.id))}
          />
        ))}
      </View>
    </View>
  );

  return (
    <>
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "flex-end", justifyContent: "space-between", gap: 12 }}>
        <View style={{ flex: 1, minWidth: 160, gap: 4 }}>
          <Text accessibilityRole="header" style={{ fontFamily: fonts.display, fontSize: phone ? 24 : typeScale.h1.fontSize, lineHeight: phone ? 30 : typeScale.h1.lineHeight, fontWeight: "700", letterSpacing: typeScale.h1.letterSpacing, color: t.ink }}>
            Records
          </Text>
          <BodyText muted>Your own documents, kept in one place. Open one to see its source, status and what the report printed.</BodyText>
        </View>
        <Button title="Upload" icon="upload" onPress={() => onNavigate?.("Upload")} />
      </View>
      <Card flush>
        <View style={{ padding: phone ? 14 : 16, gap: 12 }}>
          <View style={{ flexDirection: "row", gap: 10, alignItems: "center" }}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Field
                label="Search loaded records"
                hideLabel
                placeholder="Search records"
                leadingIcon="search"
                value={search}
                onChange={setSearch}
                autoFocus={context.initialFocusSearch}
              />
            </View>
            <Button
              title={filtersOpen ? "Hide filters" : activeCount ? `Filters · ${activeCount}` : "Filters"}
              variant="secondary"
              icon="sliders"
              onPress={() => setFiltersOpen((o) => !o)}
            />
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
            icons={{ lab_report: "test-tube", prescription: "pill", other_medical_document: "file" }}
            onChange={setCategory}
          />
          {filtersOpen && !phone && form}
          {!!removable.length && (
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {removable.map((r) => (
                <Pressable
                  key={r.key}
                  accessibilityRole="button"
                  accessibilityLabel={"Remove filter: " + r.text}
                  onPress={r.clear}
                  style={(state) => [
                    { flexDirection: "row" as const, alignItems: "center" as const, gap: 6, minHeight: 32, paddingHorizontal: 10, borderRadius: 16, backgroundColor: t.brandSoft },
                    (state as { focused?: boolean }).focused && focusRing(t),
                  ]}
                >
                  <Text style={{ fontFamily: fonts.body, fontSize: 12.5, color: t.brandText }}>{r.text}</Text>
                  <Icon name="x" size={12} color={t.brandText} />
                </Pressable>
              ))}
              <Text style={{ fontFamily: fonts.body, fontSize: 12, color: t.ink3, alignSelf: "center" }}>Server filters apply after Apply filters / refresh.</Text>
            </View>
          )}
        </View>
        {loaded && !!records.length && (
          <View
            accessibilityLiveRegion="polite"
            style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", gap: 8, paddingHorizontal: 16, paddingVertical: 10, borderTopWidth: 1, borderColor: t.line }}
          >
            <BodyText muted>
              {shown.length} of {records.length} loaded {records.length === 1 ? "record" : "records"}
              {more ? " · more available" : ""}
              {hiddenNoDate ? ` · ${hiddenNoDate} without a document date hidden` : ""}
            </BodyText>
            <BodyText muted>{SORTS[sort]}</BodyText>
          </View>
        )}
        {split ? (
          <View style={{ flexDirection: "row", alignItems: "flex-start", borderTopWidth: records.length || !loaded || error ? 0 : 1, borderColor: t.line }}>
            {list}
            {!!records.length && (
              <View style={{ width: vw >= 1100 ? 360 : 300, borderLeftWidth: 1, borderColor: t.line, borderTopWidth: 1, backgroundColor: t.surface }}>
                <Preview
                  d={selected}
                  status={selected && selected.processing_status !== "failed" ? statuses[selected.id] : undefined}
                  busy={busy}
                  onOpen={() => selected && openFull(selected)}
                  onCheck={() => selected && void fetchStatus(selected.id)}
                />
              </View>
            )}
          </View>
        ) : (
          list
        )}
      </Card>
      {more && (
        <View style={{ flexDirection: "row" }}>
          <Button title="Load more records" disabled={busy} onPress={() => void run(() => load(true))} />
        </View>
      )}
      {phone && filtersOpen && <FilterSheet onClose={() => setFiltersOpen(false)}>{form}</FilterSheet>}
      {detail && (
        <RecordSheetV2
          context={context}
          document={detail}
          onClose={() => setDetail(undefined)}
          onChanged={(fresh) => setRecords((prev) => prev.map((r) => (r.id === fresh.id ? fresh : r)))}
          onRemoved={() => {
            setRecords((previous) => previous.filter((record) => record.id !== detail.id));
            setSelectedId(undefined);
          }}
        />
      )}
    </>
  );
}
