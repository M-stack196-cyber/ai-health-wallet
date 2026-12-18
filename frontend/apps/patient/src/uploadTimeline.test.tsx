// Sprint 2 Upload and Timeline screens. Synthetic data, mocked API. Nothing here talks to a server.
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import * as DocumentPicker from "expo-document-picker";
import { ApiError, type MedicalDocument, type patientApi, type PatientSession } from "@health-wallet/api";
import { UploadPanelV2, uploadErrorMessage } from "./Upload";
import { TimelinePanelV2, buildComparisons } from "./Timeline";

jest.mock("expo-secure-store", () => ({}));
jest.mock("./platform", () => ({ pickedForm: jest.fn(() => new FormData()) }));
jest.mock("expo-document-picker", () => ({ getDocumentAsync: jest.fn() }));
jest.mock("expo-file-system", () => ({ File: jest.fn(() => ({ exists: false, delete: jest.fn() })) }));
jest.mock("react-native-svg", () => {
  const { View } = require("react-native");
  return new Proxy({ __esModule: true, default: View }, { get: (t, k) => (k in t ? (t as any)[k] : View) });
});
afterEach(cleanup);

const doc: MedicalDocument = {
  id: "d1", original_filename: "report.pdf", category: "lab_report", category_label: "Lab Report",
  hospital_name: "Synthetic Hospital", document_date: null, uploaded_at: "2026-01-01T12:00:00Z",
  content_type: "application/pdf", size_bytes: 100, sha256: "a".repeat(64), access_state: "active",
  processing_status: "processing", sort_date: "2026-01-01", sort_date_source: "uploaded_at",
};
function ctx(api: Record<string, unknown>) {
  return {
    api: api as unknown as ReturnType<typeof patientApi>,
    session: {} as PatientSession,
    busy: false,
    run: async (fn: () => Promise<void>) => {
      try { await fn(); } catch { /* the real Panel shows a banner */ }
    },
    setMessage: jest.fn(),
    live: () => true,
  };
}
const pickPng = () =>
  (DocumentPicker.getDocumentAsync as jest.Mock).mockResolvedValue({
    canceled: false,
    assets: [{ uri: "file:///c/test.png", name: "test.png", mimeType: "image/png", size: 2048, lastModified: 0 }],
  });
async function fillAndUpload() {
  pickPng();
  fireEvent.press(screen.getByRole("button", { name: "Choose PDF, JPG, JPEG or PNG" }));
  await screen.findByText("test.png");
  fireEvent.changeText(screen.getByLabelText("Hospital name"), "Synthetic Hospital");
  fireEvent.press(screen.getByRole("button", { name: "Upload original" }));
}

describe("UploadPanelV2", () => {
  test("shows a genuine category suggestion and requires patient acceptance", async () => {
    const suggestion = {
      id: "s1", suggested_category: "prescription", category_when_suggested: "lab_report",
      uncertainty: "strong", state: "pending", decided_category: null,
      evidence: { quote: "Prescription for amoxicillin", start: 10, end: 35 },
      method: "rules-v1", created_at: "2026-01-01T12:00:00Z", decided_at: null,
      note: "Suggestion only.",
    };
    const categorySuggestion = jest.fn(async () => ({ suggestion }));
    const categorySuggestionDecision = jest.fn(async () => ({
      suggestion: { ...suggestion, state: "accepted", decided_category: "prescription" },
      category: "prescription",
    }));
    const api = {
      upload: jest.fn(async () => ({ document: doc })),
      record: jest.fn(async () => ({ document: doc })),
      processing: jest.fn(async () => ({ processing: { document_id: "d1", stage: "extraction", status: "completed", failure_code: null, retry_allowed: false } })),
      indexingStatus: jest.fn(async () => ({ indexing: { state: "pending", indexed_at: null } })),
      categorySuggestion,
      categorySuggestionDecision,
    };
    render(<UploadPanelV2 {...ctx(api)} onUploaded={jest.fn()} />);
    await fillAndUpload();
    await screen.findByText(/Prescription for amoxicillin/);
    expect(categorySuggestion).toHaveBeenCalledWith("d1");
    expect(screen.getByRole("button", { name: "Keep current category" })).toBeTruthy();
    fireEvent.press(screen.getByRole("button", { name: "Accept suggestion" }));
    await screen.findByText(/Suggestion accepted/);
    expect(categorySuggestionDecision).toHaveBeenCalledWith("d1", "s1", { decision: "accept" });
  });

  test("patient rejection retains the manually selected category", async () => {
    const suggestion = {
      id: "s2", suggested_category: "prescription", category_when_suggested: "lab_report",
      uncertainty: "moderate", state: "pending", decided_category: null,
      evidence: { quote: "Medicine name", start: 1, end: 13 },
      method: "rules-v1", created_at: "2026-01-01T12:00:00Z", decided_at: null,
      note: "Suggestion only.",
    };
    const categorySuggestion = jest.fn(async () => ({ suggestion }));
    const categorySuggestionDecision = jest.fn(async () => ({
      suggestion: { ...suggestion, state: "rejected", decided_category: null },
      category: "lab_report",
    }));
    const api = {
      upload: jest.fn(async () => ({ document: doc })),
      record: jest.fn(async () => ({ document: doc })),
      processing: jest.fn(async () => ({ processing: { document_id: "d1", stage: "extraction", status: "completed", failure_code: null, retry_allowed: false } })),
      indexingStatus: jest.fn(async () => ({ indexing: { state: "pending", indexed_at: null } })),
      categorySuggestion,
      categorySuggestionDecision,
    };
    render(<UploadPanelV2 {...ctx(api)} onUploaded={jest.fn()} />);
    await fillAndUpload();
    await screen.findByText(/Medicine name/);
    fireEvent.press(screen.getByRole("button", { name: "Keep current category" }));
    await screen.findByText(/Suggestion rejected/);
    expect(categorySuggestionDecision).toHaveBeenCalledWith("d1", "s2", { decision: "reject" });
  });

  test("unavailable category suggestions show an honest manual-category fallback", async () => {
    const api = {
      upload: jest.fn(async () => ({ document: doc })),
      record: jest.fn(async () => ({ document: doc })),
      processing: jest.fn(async () => ({ processing: { document_id: "d1", stage: "extraction", status: "completed", failure_code: null, retry_allowed: false } })),
      indexingStatus: jest.fn(async () => ({ indexing: { state: "pending", indexed_at: null } })),
      categorySuggestion: jest.fn(async () => { throw new ApiError(409, "CATEGORY_SOURCE_NOT_READY"); }),
    };
    render(<UploadPanelV2 {...ctx(api)} onUploaded={jest.fn()} />);
    await fillAndUpload();
    await screen.findByText(/not ready yet/);
    expect(screen.queryByText(/Suggested:/)).toBeNull();
  });

  test("uploads, calls onUploaded, then shows only the status the server reported", async () => {
    const upload = jest.fn(async () => ({ document: doc }));
    const api = {
      upload,
      record: jest.fn(async () => ({ document: doc })),
      processing: jest.fn(async () => ({ processing: { document_id: "d1", stage: "extraction", status: "completed", failure_code: null, retry_allowed: false } })),
      indexingStatus: jest.fn(async () => ({ indexing: { state: "pending", indexed_at: null } })),
    };
    const onUploaded = jest.fn();
    render(<UploadPanelV2 {...ctx(api)} onUploaded={onUploaded} />);
    await fillAndUpload();
    await screen.findByText("Original uploaded.");
    expect(onUploaded).toHaveBeenCalledWith(doc);
    await screen.findByText("Text extracted");
    expect(screen.getByText("Not searchable yet")).toBeTruthy();
    expect(screen.queryByText("Searchable by AI")).toBeNull();
  });

  test("a failing status service is shown as unavailable, never as success", async () => {
    const fail = jest.fn(async () => { throw new ApiError(503, "X"); });
    const api = { upload: jest.fn(async () => ({ document: doc })), record: fail, processing: fail, indexingStatus: fail };
    render(<UploadPanelV2 {...ctx(api)} onUploaded={jest.fn()} />);
    await fillAndUpload();
    await screen.findByText("Original uploaded.");
    await waitFor(() => expect(screen.getAllByText("Status unavailable").length).toBe(2));
    expect(screen.queryByText("Text extracted")).toBeNull();
  });

  test("a backend error code becomes a plain message and the file is kept for another try", async () => {
    const api = { upload: jest.fn(async () => { throw new ApiError(413, "DOCUMENT_TOO_LARGE"); }) };
    render(<UploadPanelV2 {...ctx(api)} onUploaded={jest.fn()} />);
    await fillAndUpload();
    await screen.findByText(/larger than the server accepts/);
    expect(screen.getByText("test.png")).toBeTruthy();
    expect(screen.queryByText("Original uploaded.")).toBeNull();
  });

  test("hospital is required and the date is checked before anything is sent", async () => {
    const upload = jest.fn();
    render(<UploadPanelV2 {...ctx({ upload })} onUploaded={jest.fn()} />);
    pickPng();
    fireEvent.press(screen.getByRole("button", { name: "Choose PDF, JPG, JPEG or PNG" }));
    await screen.findByText("test.png");
    fireEvent.press(screen.getByRole("button", { name: "Upload original" }));
    await screen.findByText("Enter the hospital or lab name.");
    fireEvent.changeText(screen.getByLabelText("Hospital name"), "H");
    fireEvent.changeText(screen.getByLabelText("Document date (optional)"), "not a date");
    fireEvent.press(screen.getByRole("button", { name: "Upload original" }));
    await screen.findByText(/Enter a valid date/);
    expect(upload).not.toHaveBeenCalled();
  });

  test("a wrong file type is refused with an inline message; a chosen file can be removed", async () => {
    (DocumentPicker.getDocumentAsync as jest.Mock).mockResolvedValue({
      canceled: false, assets: [{ uri: "file:///c/a.txt", name: "a.txt", mimeType: "text/plain", size: 5, lastModified: 0 }],
    });
    render(<UploadPanelV2 {...ctx({})} onUploaded={jest.fn()} />);
    fireEvent.press(screen.getByRole("button", { name: "Choose PDF, JPG, JPEG or PNG" }));
    await screen.findByText(/matching file type/);
    pickPng();
    fireEvent.press(screen.getByRole("button", { name: "Choose PDF, JPG, JPEG or PNG" }));
    await screen.findByText("test.png");
    fireEvent.press(screen.getByRole("button", { name: "Remove file" }));
    expect(screen.queryByText("test.png")).toBeNull();
  });

  test("a failed extraction offers retry only when the server allows it", async () => {
    const retry = jest.fn(async () => ({}));
    const api = {
      upload: jest.fn(async () => ({ document: doc })), retry,
      record: jest.fn(async () => ({ document: doc })),
      processing: jest.fn(async () => ({ processing: { document_id: "d1", stage: "extraction", status: "failed", failure_code: "timeout", retry_allowed: true } })),
      indexingStatus: jest.fn(async () => ({ indexing: { state: "failed", indexed_at: null } })),
    };
    render(<UploadPanelV2 {...ctx(api)} onUploaded={jest.fn()} />);
    await fillAndUpload();
    fireEvent.press(await screen.findByRole("button", { name: "Retry text extraction" }));
    await waitFor(() => expect(retry).toHaveBeenCalledWith("d1"));
  });

  test("error code mapping never leaks raw text", () => {
    expect(uploadErrorMessage(new ApiError(415, "MIME_MISMATCH"))).toMatch(/does not match/);
    expect(uploadErrorMessage(new ApiError(0, "NETWORK_ERROR"))).toMatch(/not confirmed as saved/);
    expect(uploadErrorMessage(new Error("pg: relation x"))).not.toMatch(/pg/);
  });
});

const entry = (id: string, date: string, source: string, name: string, hospital = "Synthetic Hospital") => ({
  source_document_id: id, event_date: date, date_source: source,
  document: { ...doc, id, original_filename: name, hospital_name: hospital },
});
describe("TimelinePanelV2", () => {
  const timeline = (entries = [
    entry("a", "2026-03-01", "document_date", "newer.pdf"),
    entry("b", "2025-01-01", "uploaded_at", "older.pdf", "Other Lab"),
  ]) => jest.fn(async () => ({ entries, pagination: { has_more: false } }));

  test("groups by year and month and says when the upload date was used", async () => {
    render(<TimelinePanelV2 {...ctx({ timeline: timeline() })} />);
    await screen.findByText("newer.pdf");
    expect(screen.getByRole("header", { name: "2026" })).toBeTruthy();
    expect(screen.getByRole("header", { name: "2025" })).toBeTruthy();
    expect(screen.getByText("March")).toBeTruthy();
    expect(screen.getByText("January")).toBeTruthy();
    expect(screen.getAllByText("Upload date used").length).toBeGreaterThan(0);
    expect(screen.getByText("Document date")).toBeTruthy();
  });

  test("category filter asks the server; year filter narrows the loaded entries", async () => {
    const tl = timeline();
    render(<TimelinePanelV2 {...ctx({ timeline: tl })} />);
    await screen.findByText("newer.pdf");
    fireEvent.press(screen.getByRole("radio", { name: "2025" }));
    expect(screen.queryByText("newer.pdf")).toBeNull();
    expect(screen.getByText("older.pdf")).toBeTruthy();
    fireEvent.press(screen.getByRole("radio", { name: "Prescription" }));
    await waitFor(() => expect(tl).toHaveBeenLastCalledWith({ limit: 20, offset: 0, category: "prescription" }));
  });

  test("an entry opens its record", async () => {
    const onOpenRecord = jest.fn();
    render(<TimelinePanelV2 {...ctx({ timeline: timeline() })} onOpenRecord={onOpenRecord} />);
    await screen.findByText("newer.pdf");
    fireEvent.press(screen.getByRole("button", { name: /^Open newer\.pdf/ }));
    expect(onOpenRecord).toHaveBeenCalledWith("a");
  });

  test("a failed load shows an error with Try again", async () => {
    render(<TimelinePanelV2 {...ctx({ timeline: jest.fn(async () => { throw new ApiError(503, "X"); }) })} />);
    await screen.findByText("The timeline could not be loaded");
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  });

  test("empty timeline says so", async () => {
    render(<TimelinePanelV2 {...ctx({ timeline: timeline([]) })} />);
    await screen.findByText("Nothing on the timeline yet");
  });

  test("comparison only joins the same printed label and unit across different records", () => {
    const fact = (label: string, v: string, unit: string) => ({
      id: label + v, kind: "measurement" as const, evidence: { quote: "" }, certainty: "explicit" as const, conflict_group: null,
      measurement: {
        label: { text: label, evidence: { quote: label, start_byte: 0, end_byte: 1 } },
        value: { decimal: v, evidence: { quote: v, start_byte: 0, end_byte: 1 } }, operator: null,
        unit: { text: unit, evidence: { quote: unit, start_byte: 0, end_byte: 1 } }, reported_range: null,
      },
    });
    const dates = new Map([["a", "2026-03-01"], ["b", "2025-01-01"], ["c", "2025-06-01"]]);
    const out = buildComparisons(
      [
        { documentId: "a", fact: fact("Glucose", "92", "mg/dL") },
        { documentId: "b", fact: fact("glucose", "88", "mg/dL") },
        { documentId: "c", fact: fact("Glucose", "5.1", "mmol/L") },
      ],
      dates,
    );
    expect(out).toHaveLength(1);
    expect(out[0].rows.map((r) => r.value)).toEqual(["92", "88"]);
  });
});
