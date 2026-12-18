// Sprint 2 Upload screen ("Emerald Clinical Intelligence"). A three-step intake: choose the file, describe it, upload it.
// After the server confirms, the screen shows the REAL extraction and indexing state from the existing owner-only endpoints,
// read once on demand (no polling, no simulated progress). Nothing is stored in the browser.
//
// What this screen does NOT do, on purpose:
//  - no upload percentage: the API client does not expose upload progress, so the "Uploading" state is honest and indeterminate;
//  - no automatic category: suggestions appear only after text extraction, and a patient decision is always required.
import React, { useEffect, useRef, useState, type ComponentRef } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import * as DocumentPicker from "expo-document-picker";
import { File } from "expo-file-system";
import {
  ApiError,
  InputError,
  validateFile,
  type Category,
  type CategorySuggestion,
  type CategorySuggestionReason,
  type MedicalDocument,
  type Processing,
} from "@health-wallet/api";
import type { Context, Navigate } from "./Workspace";
import { pickedForm, acquirePhoto, photoCaptureSupported } from "./platform";
import { checkDate } from "./dates";
import { Button, BodyText, Card, CardTitle, Field, PageHeader, Pill } from "./ui";
import { Icon, type IconName } from "./Icon";
import { StatusChip, extractionChip, indexingChip, type StatusKind } from "./design";
import { focusRing, fonts, radius, shadow, touchTarget, typeScale, useTheme } from "./theme";
import { formatBytes, formatDateTime, formatDisplayDate } from "./format";
import { useWorkspaceData } from "./WorkspaceData";

/**
 * Limits the server really enforces (backend/src/config/documents.ts, backend/src/documents/validation.ts):
 * PDF, JPG, JPEG, PNG only; one file; the file extension and the file type must agree; the name may be at most 240 bytes;
 * default size limit 5 MB (5,242,880 bytes). A deployment may set DOCUMENT_MAX_UPLOAD_BYTES anywhere from 1 KB to 20 MB,
 * and no endpoint tells the app the value in use. So the app warns above 5 MB but never blocks: the server decides.
 */
export const DEFAULT_MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

/** Backend upload error codes mapped to plain sentences. Raw server text and driver errors are never shown. */
export function uploadErrorMessage(error: unknown): string {
  if (error instanceof InputError) return error.message;
  if (!(error instanceof ApiError))
    return "The upload could not be completed. Your file was not confirmed as saved.";
  switch (error.code) {
    case "DOCUMENT_TOO_LARGE":
      return "This file is larger than the server accepts (the usual limit is 5 MB). Choose a smaller file, or scan it again at a lower quality.";
    case "UNSUPPORTED_DOCUMENT":
      return "Only PDF, JPG, JPEG and PNG files are accepted. Check the file name ends in one of these.";
    case "MIME_MISMATCH":
      return "The file type does not match its name. Save or export it again as a real PDF, JPG or PNG.";
    case "INVALID_DOCUMENT_CONTENT":
      return "The server could not read this file as a valid PDF or image. It may be damaged, password protected, or too large in pixels or pages. Try another copy.";
    case "DOCUMENT_REQUIRED":
      return "Choose one file that is not empty.";
    case "INVALID_MULTIPART":
    case "MULTIPART_REQUIRED":
    case "INVALID_DOCUMENT_INPUT":
      return "The server did not accept the upload details. Check the hospital name and the document date, then try again.";
    case "UPLOAD_INTERRUPTED":
      return "The upload was interrupted before it finished. Check your connection and try again.";
    case "UPLOAD_RATE_LIMITED":
      return "Too many uploads in a short time. Wait a few minutes, then try again.";
    case "UPLOAD_BUSY":
    case "DOCUMENT_STORAGE_UNAVAILABLE":
    case "DOCUMENT_UPLOAD_FAILED":
      return "Uploads are temporarily unavailable. Your file was not confirmed as saved. Try again later.";
    default:
  }
  if (error.status === 0)
    return "Connection interrupted or timed out. Your file was not confirmed as saved. Try again.";
  if (error.status === 429) return "Too many attempts. Wait a few minutes, then try again.";
  if (error.status === 401 || error.status === 403)
    return "Your session ended. Sign in again to upload.";
  if (error.status === 413)
    return "This file is larger than the server accepts. Choose a smaller file.";
  if (error.status === 415)
    return "Unsupported file. Choose a valid PDF, JPG, JPEG or PNG.";
  return "The upload could not be completed. Your file was not confirmed as saved.";
}

/** Text a patient reads for a failed extraction. Based on the backend's failure_code words only. */
function failureText(code: string | null): string {
  if (code === "timeout") return "Reading the text took too long.";
  if (code === "invalid_document") return "The file could not be read as a document.";
  if (code === "interrupted") return "Reading the text was interrupted.";
  return "The text could not be read from this file.";
}

/** Picked files are copied to a cache folder on native only; on web the temporary blob URL is released. */
function discardPicked(uri: string) {
  if (Platform.OS === "web") {
    if (uri.startsWith("blob:")) URL.revokeObjectURL(uri);
    return;
  }
  const f = new File(uri);
  if (f.exists) f.delete();
}

/** extractionChip plus the two extra words the extraction endpoint can say. */
function extractionLook(state: string | null): { kind: StatusKind; label: string } {
  if (state === "retrying") return { kind: "working", label: "Retrying…" };
  if (state === "unavailable") return { kind: "unknown", label: "Status unavailable" };
  return extractionChip(state);
}

type SuggestedDate = MedicalDocument & {
  suggested_document_date?: string | null;
  suggested_date_confidence?: string | null;
};
interface Checked {
  extraction: Processing | null;
  indexing: string | null;
  document: SuggestedDate;
  at: string;
  /** True when at least one of the status reads failed. The screen says so instead of guessing. */
  partial: boolean;
}

type Phase = "form" | "uploading" | "done";
interface CategorySuggestionState {
  suggestion: CategorySuggestion | null;
  reason?: CategorySuggestionReason;
}

const categoryOptions: { key: Category; label: string; hint: string; icon: IconName }[] = [
  { key: "lab_report", label: "Lab report", hint: "Blood, urine or other test results", icon: "test-tube" },
  { key: "prescription", label: "Prescription", hint: "Medicines prescribed by a doctor", icon: "pill" },
  { key: "other_medical_document", label: "Other", hint: "Scans, discharge notes, letters", icon: "file" },
];
function categoryLabel(category: Category) {
  return categoryOptions.find((option) => option.key === category)?.label ?? category;
}

export function UploadPanelV2({
  api,
  run,
  busy,
  live,
  onUploaded,
  onNavigate,
  onOpenRecord,
}: Context & {
  /** Called as soon as the server confirms the upload. The panel itself stays on screen to show the real status. */
  onUploaded: (document?: MedicalDocument) => void;
  /** Optional. Lets the "Ask your records" and "Go to Records" actions move around the app. */
  onNavigate?: Navigate;
  /** Optional. Opens the uploaded record's detail. The "View record" button is hidden without it. */
  onOpenRecord?: (documentId: string) => void;
}) {
  const t = useTheme();
  const data = useWorkspaceData();
  const width = useWindowDimensions().width;
  const wide = width >= 1100;
  const compact = width < 600;
  const [asset, setAsset] = useState<DocumentPicker.DocumentPickerAsset>(),
    [fileError, setFileError] = useState(""),
    [category, setCategory] = useState<Category>("lab_report"),
    [hospital, setHospital] = useState(""),
    [hospitalError, setHospitalError] = useState(""),
    [date, setDate] = useState(""),
    [dateError, setDateError] = useState(""),
    [dragging, setDragging] = useState(false),
    [phase, setPhase] = useState<Phase>("form"),
    [uploadError, setUploadError] = useState(""),
    [uploaded, setUploaded] = useState<MedicalDocument>(),
    [checked, setChecked] = useState<Checked>(),
    [checking, setChecking] = useState(false),
    [actionNote, setActionNote] = useState(""),
    [categorySuggestion, setCategorySuggestion] = useState<CategorySuggestionState>(),
    [suggestionLoading, setSuggestionLoading] = useState(false),
    [suggestionNote, setSuggestionNote] = useState("");
  const mounted = useRef(true);
  const activeDocument = useRef<string | null>(null);
  const uploadGeneration = useRef(0);
  const suggestionInFlight = useRef(false);

  function isCurrentDocument(id: string, generation: number) {
    return mounted.current &&
      live() &&
      activeDocument.current === id &&
      uploadGeneration.current === generation;
  }
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // ---- file selection --------------------------------------------------------------------------------------------
  function accept(next: DocumentPicker.DocumentPickerAsset) {
    if (!live()) {
      discardPicked(next.uri);
      return;
    }
    try {
      if (next.size === 0) throw new InputError("This file is empty. Choose a file that has content.");
      validateFile(next.name, next.mimeType ?? "");
    } catch (e) {
      discardPicked(next.uri);
      setFileError(
        e instanceof InputError
          ? e.message
          : "Choose a PDF, JPG, JPEG or PNG with a matching file type.",
      );
      return;
    }
    if (asset) discardPicked(asset.uri);
    setFileError("");
    setUploadError("");
    setAsset(next);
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
  // Phones only: take a photo of the report, or choose one from the photo library. Nothing is uploaded until "Upload original".
  const [photoNote, setPhotoNote] = useState("");
  async function photo(source: "camera" | "library") {
    setPhotoNote("");
    const result = await acquirePhoto(source);
    if (!mounted.current) return;
    if (result.status === "ok") accept(result.asset as DocumentPicker.DocumentPickerAsset);
    else if (result.status === "denied")
      setPhotoNote(
        (source === "camera" ? "Camera" : "Photo") +
          " access is off for Health Wallet. " +
          (result.canAskAgain
            ? "Choose the button again and allow access, or choose a file instead."
            : "Turn it on in your phone settings, or choose a file instead."),
      );
    else if (result.status === "unavailable")
      setPhotoNote("The " + (source === "camera" ? "camera" : "photo library") + " is not available here. Choose a file instead.");
  }
  function removeFile() {
    if (asset) discardPicked(asset.uri);
    setAsset(undefined);
    setFileError("");
    setUploadError("");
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
  const dropped = useRef<(file: globalThis.File) => void>(() => {});
  dropped.current = (file) =>
    accept({
      uri: URL.createObjectURL(file),
      name: file.name,
      mimeType: file.type,
      size: file.size,
      lastModified: file.lastModified,
      file,
    } as DocumentPicker.DocumentPickerAsset);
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
  }, [phase, asset === undefined]);

  // ---- status reads (single reads, never polled) ----------------------------------------------------------------
  async function readStatus(id: string, fallback?: MedicalDocument) {
    const generation = uploadGeneration.current;
    if (!isCurrentDocument(id, generation)) return;
    setChecking(true);
    // Each read is separate, so one failing endpoint never hides the others and never turns into a success.
    const safe = async <T,>(fn: () => Promise<T>): Promise<T | null> => {
      try {
        return await fn();
      } catch {
        return null;
      }
    };
    const [p, i, r] = await Promise.all([
      safe(() => api.processing(id)),
      safe(() => api.indexingStatus(id)),
      safe(() => api.record(id)),
    ]);
    if (!isCurrentDocument(id, generation)) return;
    setChecking(false);
    setChecked({
      extraction: p?.processing ?? null,
      indexing: i?.indexing?.state ?? null,
      document: (r?.document ?? fallback ?? uploaded) as SuggestedDate,
      at: new Date().toISOString(),
      partial: !p || !i,
    });
    if (p?.processing.status === "completed") {
      void requestCategorySuggestion(id);
    }
  }
  async function requestCategorySuggestion(id: string) {
    const generation = uploadGeneration.current;
    if (!isCurrentDocument(id, generation) || suggestionInFlight.current) return;
    suggestionInFlight.current = true;
    setSuggestionLoading(true);
    setSuggestionNote("");
    try {
      const result = await api.categorySuggestion(id);
      if (!isCurrentDocument(id, generation)) return;
      setCategorySuggestion({ suggestion: result.suggestion, reason: result.reason });
    } catch (e) {
      if (!isCurrentDocument(id, generation)) return;
      setCategorySuggestion(undefined);
      setSuggestionNote(
        e instanceof ApiError && e.code === "CATEGORY_SOURCE_NOT_READY"
          ? "The category suggestion is not ready yet. It needs finished text extraction."
          : "The category suggestion is unavailable right now. You can keep your manually selected category.",
      );
    } finally {
      if (isCurrentDocument(id, generation)) {
        suggestionInFlight.current = false;
        setSuggestionLoading(false);
      }
    }
  }
  async function decideCategory(decision:
    | { decision: "accept" }
    | { decision: "reject" }
    | { decision: "correct"; category: Category },
  ) {
    if (!uploaded || !categorySuggestion?.suggestion ||
        categorySuggestion.suggestion.state !== "pending") return;
    const id = uploaded.id;
    const generation = uploadGeneration.current;
    if (!isCurrentDocument(id, generation) || suggestionInFlight.current) return;
    suggestionInFlight.current = true;
    setSuggestionLoading(true);
    setSuggestionNote("");
    try {
      const result = await api.categorySuggestionDecision(
        uploaded.id,
        categorySuggestion.suggestion.id,
        decision,
      );
      if (!isCurrentDocument(id, generation)) return;
      data.refresh();
      setUploaded((current) =>
        current?.id === id
          ? {
              ...current,
              category: result.category,
              category_label: categoryLabel(result.category),
            }
          : current,
      );
      setCategorySuggestion({ suggestion: result.suggestion });
      setSuggestionNote(
        decision.decision === "reject"
          ? "Suggestion rejected. Your category was not changed."
          : decision.decision === "accept"
            ? `Suggestion accepted. The record is now labelled ${categoryLabel(result.category)}.`
            : `Category corrected to ${categoryLabel(result.category)}.`,
      );
      setChecked((current) =>
        current
          ? {
              ...current,
              document: {
                ...current.document,
                category: result.category,
                category_label: categoryLabel(result.category),
              },
            }
          : current,
      );
    } catch (e) {
      if (!isCurrentDocument(id, generation)) return;
      setSuggestionNote(
        e instanceof ApiError && e.code === "SUGGESTION_STALE"
          ? "This suggestion is out of date because the category changed. No category change was made."
          : e instanceof ApiError && e.code === "SUGGESTION_ALREADY_DECIDED"
            ? "This suggestion was already handled."
            : "The category decision could not be saved. Try again.",
      );
    } finally {
      if (isCurrentDocument(id, generation)) {
        suggestionInFlight.current = false;
        setSuggestionLoading(false);
      }
    }
  }
  async function retryExtraction() {
    if (!uploaded) return;
    setActionNote("");
    await run(async () => {
      try {
        await api.retry(uploaded.id);
        setActionNote("Retry requested. Use Check status in a moment to see the result.");
      } catch (e) {
        setActionNote(
          e instanceof ApiError && e.status === 429
            ? "Too many retries. Wait a minute, then try again."
            : "The retry could not be requested. Try again later.",
        );
      }
    });
    void readStatus(uploaded.id);
  }
  async function confirmSuggestedDate(iso: string) {
    if (!uploaded || !checked) return;
    setActionNote("");
    await run(async () => {
      try {
        await api.metadata(uploaded.id, {
          category: checked.document.category,
          hospital_name: checked.document.hospital_name,
          document_date: iso,
        });
        setActionNote("Document date saved.");
      } catch {
        setActionNote("The date could not be saved. Try again later.");
      }
    });
    void readStatus(uploaded.id);
  }

  // ---- upload ----------------------------------------------------------------------------------------------------
  async function upload() {
    if (!asset) {
      setFileError("Choose a file first.");
      return;
    }
    try {
      validateFile(asset.name, asset.mimeType ?? "");
    } catch (e) {
      setFileError(uploadErrorMessage(e));
      return;
    }
    // Checked before sending; messages are shown under the fields, not in the banner.
    const nameError = hospital.trim() ? "" : "Enter the hospital or lab name.";
    setHospitalError(nameError);
    const checkedDate = checkDate(date, "document");
    setDateError(checkedDate.error);
    if (nameError || checkedDate.error) return;
    setUploadError("");
    setPhase("uploading");
    try {
      const response = await api.upload(
        await pickedForm(asset, {
          category,
          hospital_name: hospital.trim(),
          ...(checkedDate.value ? { document_date: checkedDate.value } : {}),
        }),
      );
      if (!mounted.current) return;
      data.addUpload({ name: asset.name, size: asset.size });
      data.refresh();
      discardPicked(asset.uri);
      setAsset(undefined);
      uploadGeneration.current += 1;
      activeDocument.current = response.document.id;
      suggestionInFlight.current = false;
      setUploaded(response.document);
      setPhase("done");
      if (live()) onUploaded(response.document);
      void readStatus(response.document.id, response.document);
    } catch (e) {
      if (!mounted.current) return;
      setPhase("form");
      setUploadError(uploadErrorMessage(e));
    }
  }
  function reset() {
    uploadGeneration.current += 1;
    activeDocument.current = null;
    suggestionInFlight.current = false;
    setChecking(false);
    setPhase("form");
    setUploaded(undefined);
    setChecked(undefined);
    setActionNote("");
    setCategorySuggestion(undefined);
    setSuggestionLoading(false);
    setSuggestionNote("");
    setHospital("");
    setDate("");
    setUploadError("");
    setCategory("lab_report");
  }

  const uploading = phase === "uploading";
  const locked = busy || uploading;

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
        <View style={{ flex: wide ? 1.7 : undefined, width: wide ? undefined : "100%", minWidth: 0, gap: 16 }}>
          {phase === "done" && uploaded ? (
            <SuccessView
              document={uploaded}
              checked={checked}
              checking={checking}
              busy={busy}
              compact={compact}
              note={actionNote}
              categorySuggestion={categorySuggestion}
              suggestionLoading={suggestionLoading}
              suggestionNote={suggestionNote}
              onCheck={() => void readStatus(uploaded.id)}
              onRetry={() => void retryExtraction()}
              onSuggestionAccept={() => void decideCategory({ decision: "accept" })}
              onSuggestionReject={() => void decideCategory({ decision: "reject" })}
              onSuggestionCorrect={(category) => void decideCategory({ decision: "correct", category })}
              onConfirmDate={(iso) => void confirmSuggestedDate(iso)}
              onAnother={reset}
              onOpenRecord={onOpenRecord ? () => onOpenRecord(uploaded.id) : undefined}
              onAsk={onNavigate ? () => onNavigate("Ask records") : undefined}
              onRecords={onNavigate ? () => onNavigate("Records") : undefined}
            />
          ) : (
            <>
              {/* Step 1: the file */}
              <Card>
                <StepHeading n={1} title="Choose the file" done={!!asset} />
                {asset ? (
                  <SelectedFile
                    asset={asset}
                    compact={compact}
                    disabled={locked}
                    onReplace={() => void run(pick)}
                    onRemove={removeFile}
                  />
                ) : (
                  <Pressable
                    ref={zone}
                    accessibilityRole="button"
                    accessibilityLabel="Choose PDF, JPG, JPEG or PNG"
                    accessibilityState={{ disabled: locked }}
                    disabled={locked}
                    onPress={() => void run(pick)}
                    style={(state) => {
                      const h = state as { hovered?: boolean; focused?: boolean };
                      const hot = h.hovered || dragging;
                      return [
                        {
                          alignItems: "center" as const,
                          gap: 10,
                          paddingVertical: compact ? 28 : 40,
                          paddingHorizontal: 20,
                          borderWidth: 2,
                          borderStyle: "dashed" as const,
                          borderRadius: radius.lg,
                          borderColor: hot ? t.brand : t.lineStrong,
                          backgroundColor: hot ? t.brandSoft : t.surface2,
                          minHeight: touchTarget,
                        },
                        h.focused && focusRing(t),
                        locked && { opacity: 0.45 },
                      ];
                    }}
                  >
                    <View
                      style={{
                        width: 60,
                        height: 60,
                        borderRadius: 18,
                        alignItems: "center",
                        justifyContent: "center",
                        backgroundColor: t.surface,
                        ...shadow(t),
                      }}
                    >
                      <Icon name="upload" size={28} color={t.brandText} />
                    </View>
                    <Text
                      style={{
                        fontFamily: fonts.display,
                        fontSize: typeScale.h3.fontSize,
                        fontWeight: "600",
                        color: t.ink,
                        textAlign: "center",
                      }}
                    >
                      {dragging
                        ? "Drop the file to select it"
                        : Platform.OS === "web"
                          ? "Drop a file here or choose one"
                          : "Choose a file"}
                    </Text>
                    <Text
                      style={{
                        fontFamily: fonts.body,
                        fontSize: typeScale.small.fontSize,
                        color: t.ink2,
                        textAlign: "center",
                      }}
                    >
                      One file at a time. The usual limit is 5 MB.
                    </Text>
                    <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 6 }}>
                      {["PDF", "JPG", "JPEG", "PNG"].map((type) => (
                        <Pill key={type}>{type}</Pill>
                      ))}
                    </View>
                  </Pressable>
                )}
                {photoCaptureSupported && !asset && (
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 12 }}>
                    <View style={{ flexGrow: 1, flexBasis: 150 }}>
                      <Button title="Take a photo" variant="secondary" disabled={locked} onPress={() => void run(() => photo("camera"))} />
                    </View>
                    <View style={{ flexGrow: 1, flexBasis: 150 }}>
                      <Button title="Choose a photo" variant="secondary" disabled={locked} onPress={() => void run(() => photo("library"))} />
                    </View>
                  </View>
                )}
                {!!photoNote && <InlineProblem text={photoNote} />}
                {!!fileError && <InlineProblem text={fileError} />}
              </Card>

              {/* Step 2: the details */}
              <Card>
                <StepHeading n={2} title="Describe it" done={!!hospital.trim()} />
                <View style={{ gap: 8 }}>
                  <Text style={{ fontFamily: fonts.body, fontSize: 13, fontWeight: "600", color: t.ink2 }}>
                    Category
                  </Text>
                  <View
                    accessibilityRole="radiogroup"
                    accessibilityLabel="Category"
                    style={{ flexDirection: compact ? "column" : "row", gap: 10 }}
                  >
                    {categoryOptions.map((o) => (
                      <CategoryCard
                        key={o.key}
                        option={o}
                        selected={category === o.key}
                        disabled={locked}
                        compact={compact}
                        onPress={() => setCategory(o.key)}
                      />
                    ))}
                  </View>
                  <Text style={{ fontFamily: fonts.body, fontSize: 12.5, color: t.ink3 }}>
                    You choose the category. It decides how the record is labelled; the app does not guess it.
                  </Text>
                </View>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
                  <View style={{ flex: 1, minWidth: 220 }}>
                    <Field
                      label="Hospital or lab"
                      accessibilityLabel="Hospital name"
                      placeholder="Where the report is from"
                      value={hospital}
                      onChange={(v) => {
                        setHospital(v);
                        setHospitalError("");
                      }}
                      error={hospitalError}
                      leadingIcon="hospital"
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
                    <Text style={{ fontFamily: fonts.body, fontSize: 12.5, color: t.ink3, marginTop: 6 }}>
                      Leave it empty if you are not sure. The timeline then places the record by its upload date and says so.
                    </Text>
                  </View>
                </View>
              </Card>

              {/* Step 3: send */}
              <Card>
                <StepHeading n={3} title="Upload" done={false} />
                {!!uploadError && <InlineProblem text={uploadError} title="Upload not completed" />}
                {uploading && (
                  <View
                    accessibilityRole="progressbar"
                    accessibilityLabel="Uploading and checking your file"
                    accessibilityLiveRegion="polite"
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 12,
                      padding: 14,
                      borderRadius: radius.md,
                      backgroundColor: t.highSoft,
                    }}
                  >
                    <ActivityIndicator color={t.high} />
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={{ fontFamily: fonts.body, fontSize: 14.5, fontWeight: "700", color: t.ink }}>
                        Uploading and checking your file…
                      </Text>
                      <Text style={{ fontFamily: fonts.body, fontSize: 13, color: t.ink2 }}>
                        The server checks size, format and integrity before it confirms. Keep this page open.
                      </Text>
                    </View>
                  </View>
                )}
                <View
                  style={{
                    flexDirection: "row",
                    flexWrap: "wrap",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 12,
                  }}
                >
                  <View style={{ flex: 1, minWidth: 200 }}>
                    <BodyText muted>
                      Completion is shown only after the server confirms the upload.
                    </BodyText>
                  </View>
                  <Button
                    title={uploading ? "Uploading / validating…" : "Upload original"}
                    icon="upload"
                    disabled={locked || !asset}
                    onPress={() => void run(upload)}
                  />
                </View>
              </Card>
            </>
          )}
        </View>

        <View style={{ flex: wide ? 1 : undefined, width: wide ? undefined : "100%", minWidth: 0, gap: 16 }}>
          <Card>
            <CardTitle>Accepted files</CardTitle>
            <RuleRow icon="file" text="PDF, JPG, JPEG or PNG. One file per upload." />
            <RuleRow icon="upload" text="Usually up to 5 MB. If the server allows less or more, it tells you." />
            <RuleRow icon="check" text="The file name must end in .pdf, .jpg, .jpeg or .png and match the real file type." />
            <RuleRow icon="lock" text="Your original is stored privately. Only you can open it." />
          </Card>
          <Card>
            <CardTitle>What happens next</CardTitle>
            <NextSteps phase={phase} checked={checked} />
          </Card>
        </View>
      </View>
    </>
  );
}

// ---------------------------------------------------------------------------------------------------------------------

function StepHeading({ n, title, done }: { n: number; title: string; done: boolean }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
      <View
        aria-hidden
        style={{
          width: 28,
          height: 28,
          borderRadius: 14,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: done ? t.brand : t.brandSoft,
        }}
      >
        {done ? (
          <Icon name="check" size={15} color={t.brandInk} />
        ) : (
          <Text style={{ fontFamily: fonts.mono, fontSize: 13, fontWeight: "700", color: t.brandText }}>{n}</Text>
        )}
      </View>
      <CardTitle>{title}</CardTitle>
    </View>
  );
}

function InlineProblem({ text, title }: { text: string; title?: string }) {
  const t = useTheme();
  return (
    <View
      accessibilityRole="alert"
      style={{
        flexDirection: "row",
        gap: 10,
        padding: 12,
        borderRadius: radius.md,
        backgroundColor: t.dangerSoft,
        alignItems: "flex-start",
      }}
    >
      <Icon name="alertCircle" size={18} color={t.danger} />
      <View style={{ flex: 1, minWidth: 0 }}>
        {!!title && <Text style={{ fontFamily: fonts.body, fontSize: 14, fontWeight: "700", color: t.danger }}>{title}</Text>}
        <Text style={{ fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: t.ink }}>{text}</Text>
      </View>
    </View>
  );
}

function RuleRow({ icon, text }: { icon: IconName; text: string }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: "row", gap: 10, alignItems: "flex-start" }}>
      <View style={{ width: 28, height: 28, borderRadius: 8, backgroundColor: t.surface2, alignItems: "center", justifyContent: "center" }}>
        <Icon name={icon} size={15} color={t.brandText} />
      </View>
      <View style={{ flex: 1, minWidth: 0, paddingTop: 3 }}>
        <BodyText muted>{text}</BodyText>
      </View>
    </View>
  );
}

function SelectedFile({
  asset,
  compact,
  disabled,
  onReplace,
  onRemove,
}: {
  asset: DocumentPicker.DocumentPickerAsset;
  compact: boolean;
  disabled: boolean;
  onReplace: () => void;
  onRemove: () => void;
}) {
  const t = useTheme();
  const ext = (asset.name.split(".").pop() ?? "").toUpperCase();
  const big = typeof asset.size === "number" && asset.size > DEFAULT_MAX_UPLOAD_BYTES;
  return (
    <View style={{ gap: 10 }}>
      <View
        style={{
          flexDirection: compact ? "column" : "row",
          alignItems: compact ? "stretch" : "center",
          gap: 12,
          padding: 14,
          borderRadius: radius.md,
          borderWidth: 1,
          borderColor: t.brand,
          backgroundColor: t.brandSoft,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12, flex: 1, minWidth: 0 }}>
          <View style={{ width: 44, height: 44, borderRadius: 12, backgroundColor: t.surface, alignItems: "center", justifyContent: "center" }}>
            <Icon name="file" size={22} color={t.brandText} />
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text
              numberOfLines={2}
              style={{ fontFamily: fonts.body, fontSize: 15, fontWeight: "700", color: t.ink }}
            >
              {asset.name}
            </Text>
            <Text style={{ fontFamily: fonts.body, fontSize: 13, color: t.ink2 }}>
              {ext}
              {typeof asset.size === "number" ? " · " + formatBytes(asset.size) : ""}
              {" · ready to upload"}
            </Text>
          </View>
        </View>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          <Button title="Choose a different file" variant="secondary" disabled={disabled} onPress={onReplace} />
          <Button title="Remove file" variant="ghost" icon="x" disabled={disabled} onPress={onRemove} />
        </View>
      </View>
      {big && (
        <View style={{ flexDirection: "row", gap: 8, alignItems: "flex-start" }}>
          <Icon name="info" size={16} color={t.high} />
          <View style={{ flex: 1 }}>
            <BodyText muted>
              This file is over 5 MB, the usual limit. The server may refuse it. You can still try.
            </BodyText>
          </View>
        </View>
      )}
    </View>
  );
}

function CategoryCard({
  option,
  selected,
  disabled,
  compact,
  onPress,
}: {
  option: (typeof categoryOptions)[number];
  selected: boolean;
  disabled: boolean;
  compact: boolean;
  onPress: () => void;
}) {
  const t = useTheme();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={option.label}
      accessibilityHint={option.hint}
      aria-checked={selected}
      accessibilityState={{ checked: selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={(state) => {
        const h = state as { hovered?: boolean; focused?: boolean };
        return [
          {
            flex: compact ? undefined : 1,
            flexDirection: "row" as const,
            alignItems: "center" as const,
            gap: 10,
            minHeight: 56,
            padding: 12,
            borderRadius: radius.md,
            borderWidth: selected ? 2 : 1,
            borderColor: selected ? t.brand : h.hovered ? t.lineStrong : t.line,
            backgroundColor: selected ? t.brandSoft : t.surface,
          },
          h.focused && focusRing(t),
          disabled && { opacity: 0.5 },
        ];
      }}
    >
      <View style={{ width: 36, height: 36, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: selected ? t.surface : t.surface2 }}>
        <Icon name={option.icon} size={18} color={t.brandText} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={{ fontFamily: fonts.body, fontSize: 14.5, fontWeight: "700", color: t.ink }}>{option.label}</Text>
        <Text style={{ fontFamily: fonts.body, fontSize: 12.5, lineHeight: 17, color: t.ink2 }}>{option.hint}</Text>
      </View>
      {selected && <Icon name="checkCircle" size={18} color={t.brandText} />}
    </Pressable>
  );
}

/** The four steps. Each lights up only when the matching real state was read; nothing is assumed. */
function NextSteps({ phase, checked }: { phase: Phase; checked?: Checked }) {
  const t = useTheme();
  const uploaded = phase === "done";
  const ext = checked?.extraction?.status ?? null;
  const idx = checked?.indexing ?? null;
  const steps: { icon: IconName; title: string; text: string; state: "todo" | "now" | "done" }[] = [
    {
      icon: "check",
      title: "Checked",
      text: "The server checks size, format, signature and integrity before it confirms.",
      state: uploaded ? "done" : phase === "uploading" ? "now" : "todo",
    },
    {
      icon: "shield",
      title: "Stored as the original",
      text: "Your original is preserved privately.",
      state: uploaded ? "done" : "todo",
    },
    {
      icon: "search",
      title: "Text read",
      text: "Reading the text from the file is a separate step and finishes later.",
      state: ext === "completed" ? "done" : uploaded ? "now" : "todo",
    },
    {
      icon: "summaries",
      title: "Ready for questions",
      text: "Summaries and questions work once the text has been read and made searchable.",
      state: idx === "indexed" ? "done" : ext === "completed" ? "now" : "todo",
    },
  ];
  return (
    <>
      {steps.map((s, index) => (
        <View key={s.title} style={{ flexDirection: "row", gap: 12 }}>
          <View style={{ alignItems: "center" }}>
            <View
              style={{
                width: 32,
                height: 32,
                borderRadius: 16,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: s.state === "done" ? t.brand : t.brandSoft,
                borderWidth: s.state === "now" ? 2 : 0,
                borderColor: t.brand,
              }}
            >
              <Icon name={s.icon} size={16} color={s.state === "done" ? t.brandInk : t.brandText} />
            </View>
            {index < steps.length - 1 && (
              <View aria-hidden style={{ width: 2, flex: 1, minHeight: 20, backgroundColor: t.lineStrong, opacity: 0.5, marginVertical: 4 }} />
            )}
          </View>
          <View style={{ flex: 1, gap: 2, paddingBottom: index < steps.length - 1 ? 14 : 0 }}>
            <Text style={{ fontFamily: fonts.body, fontSize: 15, fontWeight: "700", color: t.ink }}>
              {s.title}
              {s.state === "done" ? " (done)" : s.state === "now" ? " (in progress)" : ""}
            </Text>
            <BodyText muted>{s.text}</BodyText>
          </View>
        </View>
      ))}
    </>
  );
}

function SuccessView({
  document: d,
  checked,
  checking,
  busy,
  compact,
  note,
  categorySuggestion,
  suggestionLoading,
  suggestionNote,
  onCheck,
  onRetry,
  onSuggestionAccept,
  onSuggestionReject,
  onSuggestionCorrect,
  onConfirmDate,
  onAnother,
  onOpenRecord,
  onAsk,
  onRecords,
}: {
  document: MedicalDocument;
  checked?: Checked;
  checking: boolean;
  busy: boolean;
  compact: boolean;
  note: string;
  categorySuggestion?: CategorySuggestionState;
  suggestionLoading: boolean;
  suggestionNote: string;
  onCheck: () => void;
  onRetry: () => void;
  onSuggestionAccept: () => void;
  onSuggestionReject: () => void;
  onSuggestionCorrect: (category: Category) => void;
  onConfirmDate: (iso: string) => void;
  onAnother: () => void;
  onOpenRecord?: () => void;
  onAsk?: () => void;
  onRecords?: () => void;
}) {
  const t = useTheme();
  const shown = checked?.document ?? (d as SuggestedDate);
  const ext = extractionLook(checked ? (checked.extraction?.status ?? null) : null);
  const idx = indexingChip(checked ? checked.indexing : null);
  const pending = { kind: "unknown" as StatusKind, label: checking ? "Checking…" : "Not checked yet" };
  const suggested = shown.date_confirmation_required ? shown.suggested_document_date : null;
  return (
    <>
      <Card>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: t.okSoft, alignItems: "center", justifyContent: "center" }}>
            <Icon name="checkCircle" size={24} color={t.ok} />
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text
              accessibilityRole="header"
              accessibilityLiveRegion="polite"
              style={{ fontFamily: fonts.display, fontSize: typeScale.h2.fontSize, fontWeight: "600", color: t.ink }}
            >
              Original uploaded.
            </Text>
            <Text numberOfLines={2} style={{ fontFamily: fonts.body, fontSize: 13.5, color: t.ink2 }}>
              {d.original_filename} · {shown.hospital_name || d.hospital_name}
              {d.document_date ? " · " + formatDisplayDate(d.document_date) : " · no document date"}
            </Text>
          </View>
        </View>
        <BodyText muted>
          The server confirmed your original is stored. Reading its text and making it searchable are separate steps that
          finish later. They are not finished until the status below says so.
        </BodyText>
      </Card>

      <Card>
        <CardTitle>Category suggestion</CardTitle>
        {suggestionLoading && (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <ActivityIndicator color={t.brand} />
            <BodyText muted>Checking the extracted text…</BodyText>
          </View>
        )}
        {!suggestionLoading && categorySuggestion?.suggestion?.state === "pending" && (
          <View style={{ gap: 10 }}>
            <Pill tone="brand">
              Suggested: {categoryLabel(categorySuggestion.suggestion.suggested_category)}
            </Pill>
            <BodyText>
              {categorySuggestion.suggestion.uncertainty === "strong" ? "Strong evidence" : "Moderate evidence"}:
              “{categorySuggestion.suggestion.evidence.quote}”
            </BodyText>
            <BodyText muted>
              This is only a suggestion. Your current category stays unchanged until you accept or choose a different category.
            </BodyText>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              <Button
                title="Accept suggestion"
                icon="check"
                disabled={suggestionLoading || busy}
                onPress={onSuggestionAccept}
              />
              <Button
                title="Keep current category"
                variant="secondary"
                disabled={suggestionLoading || busy}
                onPress={onSuggestionReject}
              />
            </View>
            <Text style={{ fontFamily: fonts.body, fontSize: 12.5, fontWeight: "700", color: t.ink2 }}>
              Or choose a different category
            </Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {categoryOptions.map((option) => (
                <Button
                  key={option.key}
                  title={option.label}
                  variant={option.key === shown.category ? "soft" : "ghost"}
                  disabled={suggestionLoading || busy}
                  onPress={() => onSuggestionCorrect(option.key)}
                />
              ))}
            </View>
          </View>
        )}
        {!suggestionLoading && categorySuggestion?.suggestion &&
          categorySuggestion.suggestion.state !== "pending" && (
            <BodyText muted>
              Category suggestion {categorySuggestion.suggestion.state}.
              {categorySuggestion.suggestion.decided_category
                ? ` Current selection: ${categoryLabel(categorySuggestion.suggestion.decided_category)}.`
                : " Your existing category was retained."}
            </BodyText>
          )}
        {!suggestionLoading && categorySuggestion?.reason && (
          <BodyText muted>
            {categorySuggestion.reason === "not_enough_evidence"
              ? "No suggestion: the extracted text did not provide enough evidence."
              : categorySuggestion.reason === "conflicting_evidence"
                ? "No suggestion: the extracted text contains conflicting evidence."
                : categorySuggestion.reason === "previously_declined"
                  ? "No new suggestion: you previously declined this suggestion."
                  : "No suggestion: the selected category already matches the extracted evidence."}
          </BodyText>
        )}
        {!!suggestionNote && (
          <View accessibilityLiveRegion="polite">
            <BodyText>{suggestionNote}</BodyText>
          </View>
        )}
        {!suggestionLoading && !categorySuggestion && !suggestionNote && checked?.extraction?.status !== "completed" && (
          <BodyText muted>
            A suggestion becomes available after text extraction finishes. Manual category selection always remains available.
          </BodyText>
        )}
      </Card>

      <Card>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
          <CardTitle>Processing status</CardTitle>
          <Button
            title={checking ? "Checking…" : "Check status"}
            icon="refresh"
            variant="secondary"
            disabled={checking || busy}
            onPress={onCheck}
          />
        </View>
        <View style={{ flexDirection: compact ? "column" : "row", gap: 12 }}>
          <StatusBox title="Text extraction" chip={checked ? ext : pending}>
            {checked?.extraction?.status === "failed" && (
              <BodyText muted>{failureText(checked.extraction.failure_code)}</BodyText>
            )}
          </StatusBox>
          <StatusBox title="AI search" chip={checked ? idx : pending} />
        </View>
        {!!checked && (
          <BodyText muted>
            Last checked {formatDateTime(checked.at)}.
            {checked.partial ? " One of the status services did not answer, so it is shown as unavailable." : ""}
          </BodyText>
        )}
        {!!checked?.extraction?.retry_allowed && checked.extraction.status === "failed" && (
          <View style={{ flexDirection: "row" }}>
            <Button title="Retry text extraction" icon="refresh" disabled={busy} onPress={onRetry} />
          </View>
        )}
        {!!suggested && (
          <View style={{ gap: 8, padding: 12, borderRadius: radius.md, backgroundColor: t.lowSoft }}>
            <Text style={{ fontFamily: fonts.body, fontSize: 14, fontWeight: "700", color: t.ink }}>
              A document date was found in the file
            </Text>
            <BodyText>
              The text suggests {formatDisplayDate(suggested)}
              {shown.suggested_date_confidence ? " (" + shown.suggested_date_confidence + " confidence)" : ""}. It is only
              used on your timeline if you confirm it.
            </BodyText>
            <View style={{ flexDirection: "row" }}>
              <Button title={"Use " + formatDisplayDate(suggested)} variant="secondary" disabled={busy} onPress={() => onConfirmDate(suggested)} />
            </View>
          </View>
        )}
        {!!note && (
          <View accessibilityLiveRegion="polite">
            <BodyText>{note}</BodyText>
          </View>
        )}
      </Card>

      <Card>
        <CardTitle>What would you like to do next?</CardTitle>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
          {onOpenRecord && <Button title="View record" icon="records" onPress={onOpenRecord} />}
          <Button title="Upload another" icon="upload" variant={onOpenRecord ? "secondary" : "primary"} onPress={onAnother} />
          {onRecords && <Button title="Go to Records" variant="secondary" onPress={onRecords} />}
          {onAsk && <Button title="Ask your records" icon="sparkles" variant="secondary" onPress={onAsk} />}
        </View>
        {onAsk && checked?.indexing !== "indexed" && (
          <BodyText muted>Questions can only use this record once it shows "Searchable by AI".</BodyText>
        )}
      </Card>
    </>
  );
}

function StatusBox({
  title,
  chip,
  children,
}: {
  title: string;
  chip: { kind: StatusKind; label: string };
  children?: React.ReactNode;
}) {
  const t = useTheme();
  return (
    <View style={{ flex: 1, gap: 8, padding: 12, borderRadius: radius.md, borderWidth: 1, borderColor: t.line, backgroundColor: t.surface2 }}>
      <Text style={{ fontFamily: fonts.body, fontSize: 12, fontWeight: "700", letterSpacing: 0.6, color: t.ink3, textTransform: "uppercase" }}>
        {title}
      </Text>
      <StatusChip kind={chip.kind} label={chip.label} />
      {children}
    </View>
  );
}
