// Sprint 2: Summaries (history) and Sharing screens. Synthetic data, mocked API.
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import * as Clipboard from "expo-clipboard";
import { Alert } from "react-native";
import { HistoryPanelV2 } from "./Summaries";
import { SharingPanelV2 } from "./Sharing";
import type { PatientSession, MedicalDocument, patientApi } from "@health-wallet/api";

jest.mock("expo-secure-store", () => ({}));
jest.mock("./platform", () => ({
  presentOriginal: jest.fn(async () => {}),
  clearFiles: jest.fn(async () => {}),
  previewCitationOriginal: jest.fn(),
  closeCitationPreview: jest.fn(),
  pickedForm: jest.fn(),
}));
jest.mock("expo-clipboard", () => ({ setStringAsync: jest.fn(async () => true) }));
jest.mock("react-native-svg", () => ({
  __esModule: true,
  SvgXml: () => <></>,
  default: ({ children }: { children?: React.ReactNode }) => <>{children}</>,
  Path: () => null,
}));
afterEach(() => {
  cleanup();
  jest.restoreAllMocks();
});

const doc: MedicalDocument = {
  id: "selected", original_filename: "selected.pdf", category: "lab_report", category_label: "Lab Report",
  hospital_name: "Synthetic Hospital", document_date: null, uploaded_at: "2026-01-01T12:00:00Z",
  content_type: "application/pdf", size_bytes: 100, sha256: "a".repeat(64), access_state: "active",
  processing_status: "processing", sort_date: "2026-01-01", sort_date_source: "uploaded_at",
};
const grant = (over: Record<string, unknown> = {}) => ({
  id: "g1", sharing_method: "unique_link", created_at: "2026-12-01T10:00:00Z", expires_at: "2099-01-01T00:00:00Z",
  revoked_at: null, ...over,
});
function ctx(api: Record<string, unknown>) {
  return {
    api: api as unknown as ReturnType<typeof patientApi>,
    session: {} as PatientSession,
    busy: false,
    run: async (fn: () => Promise<void>) => { await fn(); },
    setMessage: jest.fn(),
    live: () => true,
  };
}
const baseApi = (extra: Record<string, unknown> = {}) => ({
  records: jest.fn(async () => ({ documents: [doc], pagination: { has_more: false } })),
  record: jest.fn(async () => ({ document: doc })),
  grants: jest.fn(async () => ({ grants: [] })),
  share: jest.fn(async () => ({ grant: grant(), share_url: "https://doctor.invalid/#/share/opaque" })),
  shareFull: jest.fn(async () => ({ grant: grant({ mode: "full" }), share_url: "https://doctor.invalid/#/share/full" })),
  revoke: jest.fn(async () => ({})),
  ...extra,
});

describe("history summaries", () => {
  const completed = {
    id: "h", status: "completed", source_count: 1, assembled_at: "2026-12-01T10:00:00Z",
    entries: [{
      source_document_id: "selected", date: "2026-01-01", date_source: "uploaded_at", text: "Supported report section",
      reported_information: [{
        id: "f1", kind: "measurement", evidence: { quote: "Glucose: 92 mg/dL (70 - 99)" }, certainty: "explicit", conflict_group: null,
        measurement: {
          label: { text: "Glucose", evidence: { quote: "Glucose", start_byte: 0, end_byte: 7 } },
          value: { decimal: "92", evidence: { quote: "92", start_byte: 9, end_byte: 11 } }, operator: null,
          unit: { text: "mg/dL", evidence: { quote: "mg/dL", start_byte: 12, end_byte: 17 } },
          reported_range: { evidence: { quote: "70 - 99", start_byte: 19, end_byte: 26 } },
        },
      }],
    }],
    timeline: { tests: [{ test: "Glucose", points: [{ date: "2026-01-01", date_source: "uploaded_at", value: "92", operator: null, unit: "mg/dL", source_document_ids: ["selected"], quotes: ["Glucose: 92 mg/dL"], conflicts_with_same_date: true, position: "most_recent" }], unavailable_in: [] }], repeated_statements: [], date_notice: "Some records have no report date." },
    limitations: ["Not a diagnosis"],
  };
  const make = (history: unknown) => ctx(baseApi({
    requestHistory: jest.fn(async () => ({ history: { id: "h", source_count: 1, omitted_unsupported_records: 2, more_older_records_not_included: true } })),
    history: jest.fn(async () => ({ history })),
  }));

  test("shows status, date, coverage, quotes, conflicts and opens the source", async () => {
    const c = make(completed);
    render(<HistoryPanelV2 {...c} />);
    fireEvent.press(screen.getByRole("button", { name: "Request history summary" }));
    await screen.findByText("Status: completed");
    expect(screen.getByText("Supported report section")).toBeTruthy();
    expect(screen.getByText("Glucose: 92 mg/dL")).toBeTruthy();
    expect(screen.getByText(/Range printed in the report: 70 - 99/)).toBeTruthy();
    expect(screen.getByText("Different values on the same date")).toBeTruthy();
    expect(screen.getByText(/2 records were left out/)).toBeTruthy();
    expect(screen.getByText(/Older records beyond the 20 newest/)).toBeTruthy();
    expect(screen.getByText("Some records have no report date.")).toBeTruthy();
    expect(screen.getByText(/does not keep a list of past history summaries/)).toBeTruthy();
    fireEvent.press(screen.getByRole("button", { name: "Check history source [1]" }));
    await waitFor(() => expect(c.api.record).toHaveBeenCalledWith("selected"));
    expect(await screen.findByText("File name")).toBeTruthy();
  });

  test.each(["failed", "queued"])("%s history never shows invented sections", async (status) => {
    const c = make({ id: "h", status, entries: [], limitations: [] });
    render(<HistoryPanelV2 {...c} />);
    fireEvent.press(screen.getByRole("button", { name: "Request history summary" }));
    await screen.findByText("Status: " + status);
    expect(screen.getByText("No completed source sections yet.")).toBeTruthy();
    expect(screen.queryByText("Reported in the document")).toBeNull();
  });
});

describe("sharing", () => {
  test("restricted share sends exact selection and no clinical data by default", async () => {
    const c = ctx(baseApi());
    render(<SharingPanelV2 {...c} />);
    await screen.findByText("0 records selected (maximum 20)");
    expect(screen.getByRole("button", { name: "Create selected-record share" }).props.accessibilityState.disabled).toBe(true);
    fireEvent.press(screen.getByRole("button", { name: "selected.pdf" }));
    fireEvent.press(screen.getByRole("button", { name: "Create selected-record share" }));
    await waitFor(() => expect(c.api.share).toHaveBeenCalledWith(["selected"], "unique_link"));
    await screen.findByText(/Share created · expires/);
    fireEvent.press(screen.getByRole("button", { name: "Copy link for the share you just created" }));
    await waitFor(() => expect(Clipboard.setStringAsync).toHaveBeenCalledWith("https://doctor.invalid/#/share/opaque"));
  });

  test("allergies and family history need their own ticks and are sent only then", async () => {
    const c = ctx(baseApi());
    render(<SharingPanelV2 {...c} />);
    await screen.findByText("0 records selected (maximum 20)");
    fireEvent.press(screen.getByRole("button", { name: "selected.pdf" }));
    fireEvent.press(screen.getByRole("checkbox", { name: "Include my allergies" }));
    fireEvent.press(screen.getByRole("button", { name: "Create selected-record share" }));
    await waitFor(() => expect(c.api.share).toHaveBeenCalledWith(["selected"], "unique_link", { include_allergies: true }));
  });

  test("full access asks first, then calls shareFull without a record list", async () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation((_t, _m, buttons) => buttons?.find((b) => b.style !== "cancel")?.onPress?.());
    const c = ctx(baseApi());
    render(<SharingPanelV2 {...c} />);
    await screen.findByText("0 records selected (maximum 20)");
    fireEvent.press(screen.getByRole("radio", { name: "All records now" }));
    expect(screen.getByText(/Records you upload after that are not added/)).toBeTruthy();
    fireEvent.press(screen.getByRole("button", { name: "Create full-access share" }));
    expect(alert).toHaveBeenCalledWith("Share all your records?", expect.stringContaining("Records you upload later are not included"), expect.anything());
    await waitFor(() => expect(c.api.shareFull).toHaveBeenCalledWith("unique_link", {}));
    expect(c.api.share).not.toHaveBeenCalled();
  });

  test("shares are told apart by name; expired and revoked are shown plainly; revoke asks first", async () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation((_t, _m, buttons) => buttons?.find((b) => b.style !== "cancel")?.onPress?.());
    const grants = [
      grant(),
      grant({ id: "g2", label: "Dr Test", created_at: "2026-12-02T10:00:00Z" }),
      grant({ id: "g3", expires_at: "2020-01-01T00:00:00Z" }),
      grant({ id: "g4", revoked_at: "2026-12-03T00:00:00Z" }),
    ];
    const c = ctx(baseApi({ grants: jest.fn(async () => ({ grants })) }));
    render(<SharingPanelV2 {...c} />);
    await screen.findByText("2 active");
    expect(screen.getByText("Expired")).toBeTruthy();
    expect(screen.getByText("Revoked")).toBeTruthy();
    const revokes = screen.getAllByRole("button", { name: /^Revoke share / });
    expect(revokes).toHaveLength(2);
    expect(new Set(revokes.map((r) => r.props.accessibilityLabel)).size).toBe(2);
    expect(screen.queryAllByRole("button", { name: "Copy link" })).toHaveLength(0);
    fireEvent.press(revokes[0]);
    expect(alert).toHaveBeenCalledWith("Revoke this share?", expect.any(String), expect.anything());
    await waitFor(() => expect(c.api.revoke).toHaveBeenCalled());
  });
});
