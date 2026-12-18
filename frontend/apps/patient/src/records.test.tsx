// Sprint 2: Records and Record detail. Synthetic data only; the API is a mock.
import React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { Alert } from "react-native";
import { ApiError, type MedicalDocument, type PatientSession, type patientApi } from "@health-wallet/api";
import { RecordsPanelV2 } from "./Records";
import { RecordDetailV2 } from "./RecordDetailV2";

jest.mock("expo-secure-store", () => ({}));
jest.mock("./platform", () => ({
  presentOriginal: jest.fn(async () => {}),
  previewCitationOriginal: jest.fn(async () => {}),
}));
jest.mock("react-native-svg", () => {
  const { View } = require("react-native");
  return new Proxy({ __esModule: true, default: View }, { get: (t, k) => (k in t ? (t as any)[k] : View) });
});
afterEach(() => {
  cleanup();
  jest.restoreAllMocks();
});

const base: MedicalDocument = {
  id: "one", original_filename: "one.pdf", category: "lab_report", category_label: "Lab Report", hospital_name: "Synthetic Hospital",
  document_date: "2026-03-05", uploaded_at: "2026-04-01T12:00:00Z", content_type: "application/pdf", size_bytes: 2048,
  sha256: "a".repeat(64), access_state: "active", processing_status: "processing", sort_date: "2026-03-05", sort_date_source: "document_date",
};
const two: MedicalDocument = { ...base, id: "two", original_filename: "two.pdf", category: "prescription", category_label: "Prescription", document_date: "2025-01-10", sort_date: "2025-01-10", hospital_name: "Example Clinic" };

function context(overrides: Record<string, unknown> = {}) {
  const api = {
    records: jest.fn(async () => ({ documents: [base, two], pagination: { has_more: false } })),
    record: jest.fn(async (id: string) => ({ document: id === "two" ? two : base })),
    processing: jest.fn(async () => ({ processing: { document_id: "one", stage: "text", status: "failed", failure_code: "timeout", retry_allowed: true } })),
    indexingStatus: jest.fn(async () => ({ indexing: { state: "indexed", indexed_at: null } })),
    retry: jest.fn(async () => {}),
    summary: jest.fn(async () => ({ summary: { text: "Reported", mode: "m", generated_at: "2026-04-01T00:00:00Z", limitations: [] } })),
    remove: jest.fn(async () => ({ original_erased: false })),
    ...overrides,
  };
  return {
    api: api as unknown as ReturnType<typeof patientApi>,
    session: {} as PatientSession,
    busy: false,
    run: async (fn: () => Promise<void>) => { await fn(); },
    setMessage: jest.fn(),
    live: () => true,
  };
}

describe("Records V2", () => {
  test("titles come from metadata, filename stays visible, real status chips show", async () => {
    const c = context({ processing: jest.fn(async () => ({ processing: { document_id: "one", stage: "text", status: "completed", failure_code: null, retry_allowed: false } })) });
    render(<RecordsPanelV2 {...c} />);
    await screen.findByText("one.pdf");
    expect(screen.getByText("Lab Report · 5 Mar 2026")).toBeTruthy();
    await waitFor(() => expect(screen.getAllByText("Text extracted").length).toBeGreaterThan(0));
    expect(screen.getAllByText("Searchable by AI").length).toBeGreaterThan(0);
    expect(screen.getByText(/2 of 2 loaded records/)).toBeTruthy();
  });

  test("unknown status is shown as unavailable, never as success", async () => {
    const c = context({
      processing: jest.fn(async () => { throw new ApiError(503, "X"); }),
      indexingStatus: jest.fn(async () => { throw new ApiError(503, "X"); }),
    });
    render(<RecordsPanelV2 {...c} />);
    await screen.findByText("one.pdf");
    await waitFor(() => expect(screen.getAllByText("Status unavailable").length).toBeGreaterThan(0));
    expect(screen.queryByText("Text extracted")).toBeNull();
    expect(screen.queryByText("Searchable by AI")).toBeNull();
  });

  test("search, category, document-date filter and clear filters", async () => {
    const c = context();
    render(<RecordsPanelV2 {...c} />);
    await screen.findByText("one.pdf");
    fireEvent.changeText(screen.getByLabelText("Search loaded records"), "nothing-here");
    expect(screen.queryByRole("button", { name: "Open one.pdf" })).toBeNull();
    expect(screen.getByText("No loaded records match this search.")).toBeTruthy();
    fireEvent.press(screen.getByRole("button", { name: "Clear filters" }));
    expect(screen.getByRole("button", { name: "Open one.pdf" })).toBeTruthy();
    fireEvent.press(screen.getByRole("radio", { name: "Prescription 1" }));
    expect(screen.queryByRole("button", { name: "Open one.pdf" })).toBeNull();
    expect(screen.getByRole("button", { name: "Open two.pdf" })).toBeTruthy();
    fireEvent.press(screen.getByRole("radio", { name: "All 2" }));
    fireEvent.press(screen.getByRole("button", { name: "Filters" }));
    fireEvent.changeText(screen.getByLabelText("Document date from"), "2026-01-01");
    expect(screen.queryByRole("button", { name: "Open two.pdf" })).toBeNull();
    expect(screen.getByRole("button", { name: "Open one.pdf" })).toBeTruthy();
  });

  test("compact shell navigation focuses the Records search field", async () => {
    render(<RecordsPanelV2 {...context()} initialFocusSearch />);
    const search = await screen.findByLabelText("Search loaded records");
    expect(search.props.autoFocus).toBe(true);
    await waitFor(() =>
      expect(screen.getAllByText("Searchable by AI")).toHaveLength(2)
    );
  });

  test("opening a record shows the detail, and failed reads show an inline error with retry", async () => {
    const c = context();
    render(<RecordsPanelV2 {...c} />);
    await screen.findByText("one.pdf");
    fireEvent.press(screen.getByRole("button", { name: "Open one.pdf" }));
    await waitFor(() => expect(c.api.record).toHaveBeenCalledWith("one"));
    await screen.findByText("Text extraction: failed · timeout");
  });

  test("a failed list read shows an inline error with Try again", async () => {
    const bad = context({ records: jest.fn(async () => { throw new ApiError(500, "X"); }) });
    render(<RecordsPanelV2 {...bad} />);
    await screen.findByText("Records could not be loaded");
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  });

  test("load more appends and the empty state offers upload", async () => {
    const records = jest.fn()
      .mockResolvedValueOnce({ documents: [base], pagination: { has_more: true } })
      .mockResolvedValueOnce({ documents: [two], pagination: { has_more: false } });
    const c = context({ records });
    render(<RecordsPanelV2 {...c} />);
    await screen.findByText("one.pdf");
    fireEvent.press(screen.getByRole("button", { name: "Load more records" }));
    await screen.findByText("two.pdf");
  });

  test("the empty state offers upload", async () => {
    const onNavigate = jest.fn();
    render(<RecordsPanelV2 {...context({ records: jest.fn(async () => ({ documents: [], pagination: { has_more: false } })) })} onNavigate={onNavigate} />);
    await screen.findByText("No records");
    fireEvent.press(screen.getAllByRole("button", { name: "Upload a record" })[0]);
    expect(onNavigate).toHaveBeenCalledWith("Upload");
  });
});

describe("Record detail V2", () => {
  const fact = (id: string) => ({
    id, kind: "measurement", evidence: { quote: "Glucose: <5.0 mg/dL (70 - 99)" }, certainty: "explicit", conflict_group: null, reported_flag: "H",
    measurement: {
      label: { text: "Glucose", evidence: { quote: "Glucose", start_byte: 0, end_byte: 7 } },
      value: { decimal: "5.0", evidence: { quote: "5.0", start_byte: 10, end_byte: 13 } },
      operator: { symbol: "<" },
      unit: { text: "mg/dL", evidence: { quote: "mg/dL", start_byte: 14, end_byte: 19 } },
      reported_range: { text: "70 - 99", evidence: { quote: "70 - 99", start_byte: 21, end_byte: 28 } },
    },
  });

  test("shows exact printed values, range, quotation and source id, and no judgement", async () => {
    const c = context({
      summary: jest.fn(async () => ({ summary: { text: "Report text", mode: "m", generated_at: "2026-04-01T00:00:00Z", limitations: [], reported_information: [fact("F7")] } })),
    });
    render(<RecordDetailV2 {...c} document={base} onRemoved={jest.fn()} />);
    await screen.findByText("Text extraction: failed · timeout");
    fireEvent.press(screen.getByRole("button", { name: "Load report summary" }));
    await screen.findByLabelText(/Glucose: <5.0 mg\/dL, range printed in report 70 - 99\. Source F7/);
    expect(screen.getByText(/Source F7/, { hidden: true })).toBeTruthy();
    expect(screen.getByText("“Glucose: <5.0 mg/dL (70 - 99)”", { hidden: true })).toBeTruthy();
    expect(screen.queryByText(/\b(normal|abnormal|high|low)\b/i, { hidden: true })).toBeNull();
    expect(screen.queryByText(/page \d/i, { hidden: true })).toBeNull();
    expect(screen.queryByText("H", { hidden: true })).toBeNull();
  });

  test("a 503 summary is shown honestly and is not retried", async () => {
    const summary = jest.fn(async () => { throw new ApiError(503, "SUMMARY_UNAVAILABLE"); });
    const c = context({ summary });
    render(<RecordDetailV2 {...c} document={base} onRemoved={jest.fn()} />);
    await screen.findByText("Text extraction: failed · timeout");
    fireEvent.press(screen.getByRole("button", { name: "Load report summary" }));
    await screen.findByText(/Summaries are unavailable for this record right now/);
    await act(async () => {});
    expect(summary).toHaveBeenCalledTimes(1);
  });

  test("retry extraction, indexing unavailable, and delete confirmation keep working", async () => {
    jest.spyOn(Alert, "alert").mockImplementation((_t, _m, b) => b?.find((x) => x.text === "Confirm")?.onPress?.());
    const removed = jest.fn();
    const c = context({ indexingStatus: jest.fn(async () => { throw new ApiError(0, "X"); }) });
    render(<RecordDetailV2 {...c} document={base} onRemoved={removed} />);
    await screen.findByText("Text extraction: failed · timeout");
    await waitFor(() => expect(screen.getAllByText("Status unavailable").length).toBeGreaterThan(0));
    fireEvent.press(screen.getByRole("button", { name: "Retry extraction" }));
    await waitFor(() => expect(c.api.retry).toHaveBeenCalledWith("one"));
    fireEvent.press(screen.getByRole("button", { name: "Delete record access" }));
    await waitFor(() => expect(removed).toHaveBeenCalled());
    expect(c.api.remove).toHaveBeenCalledWith("one");
  });
});
