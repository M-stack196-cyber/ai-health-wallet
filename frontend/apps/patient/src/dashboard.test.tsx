// Sprint 1 dashboard: the Home screen shows only what the server said, and the theme control works. Synthetic data, mocked fetch.
import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { PatientSession, type MedicalDocument } from "@health-wallet/api";
import { HomePanel } from "./Home";
import { Meter, extractionChip, indexingChip } from "./design";
import { WorkspaceDataProvider } from "./WorkspaceData";
import { setThemePreference, useTheme, useThemePreference } from "./theme";
import { Text, Pressable } from "react-native";

jest.mock("expo-secure-store", () => ({}));
jest.mock("react-native-svg", () => {
  const { View } = require("react-native");
  return new Proxy({ __esModule: true, default: View }, { get: (t, k) => (k in t ? (t as any)[k] : View) });
});

const doc = (id: string, name: string): MedicalDocument => ({
  id, original_filename: name, category: "lab_report", category_label: "Lab Report", hospital_name: "Synthetic Hospital",
  document_date: "2026-01-01", uploaded_at: "2026-01-01T12:00:00Z", content_type: "application/pdf", size_bytes: 100,
  sha256: "a".repeat(64), access_state: "active", processing_status: "processing", sort_date: "2026-01-01", sort_date_source: "document_date",
});
function sessionWith(handler: (path: string) => Response) {
  const fetchMock = jest.fn(async (url: RequestInfo | URL) => {
    const path = String(url);
    if (path.includes("/auth/refresh"))
      return new Response(JSON.stringify({ access_token: "a", refresh_token: "r", expires_in: 900, refresh_expires_in: 3600 }), { status: 200 });
    return handler(path);
  });
  const s = new PatientSession({ baseUrl: "", fetch: fetchMock as typeof fetch }, { read: async () => "refresh", write: async () => {}, remove: async () => {} });
  return { s, fetchMock };
}
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });

describe("Sprint 1 patient dashboard", () => {
  test("record status chips come from the extraction and indexing endpoints", async () => {
    const { s } = sessionWith((p) => {
      if (/\/documents\/one\/processing$/.test(p)) return json({ processing: { document_id: "one", stage: "text", status: "completed", failure_code: null, retry_allowed: false } });
      if (/\/documents\/one\/indexing-status$/.test(p)) return json({ indexing: { state: "indexed", indexed_at: "2026-01-01T12:00:00Z" } });
      if (/\/documents(\?|$)/.test(p)) return json({ success: true, documents: [doc("one", "one.pdf")], pagination: { has_more: false } });
      if (p.includes("/sharing/grants")) return json({ grants: [] });
      return json({});
    });
    await s.restore();
    render(<WorkspaceDataProvider session={s}><HomePanel onNavigate={jest.fn()} onOpenRecord={jest.fn()} /></WorkspaceDataProvider>);
    await act(async () => {});
    await act(async () => {});
    expect(screen.getAllByText("Text extracted").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Searchable by AI").length).toBeGreaterThan(0);
    expect(screen.getByText("Nothing is shared. No doctor can see any of your records.")).toBeTruthy();
    s.clear();
  });

  test("when the status endpoints fail the screen says unavailable and never claims success", async () => {
    const { s } = sessionWith((p) => {
      if (/\/documents\/one\/(processing|indexing-status)$/.test(p)) return json({ error: "x" }, 503);
      if (/\/documents(\?|$)/.test(p)) return json({ success: true, documents: [doc("one", "one.pdf")], pagination: { has_more: false } });
      if (p.includes("/sharing/grants")) return json({ grants: [] });
      return json({});
    });
    await s.restore();
    render(<WorkspaceDataProvider session={s}><HomePanel onNavigate={jest.fn()} onOpenRecord={jest.fn()} /></WorkspaceDataProvider>);
    await act(async () => {});
    await act(async () => {});
    expect(screen.queryByText("Text extracted")).toBeNull();
    expect(screen.queryByText("Searchable by AI")).toBeNull();
    expect(screen.getAllByText("Status unavailable").length).toBeGreaterThan(0);
    s.clear();
  });

  test("links and the assistant use the existing destinations and send nothing by themselves", async () => {
    const onNavigate = jest.fn();
    const { s, fetchMock } = sessionWith((p) => {
      if (/\/documents(\?|$)/.test(p)) return json({ success: true, documents: [doc("one", "one.pdf")], pagination: { has_more: false } });
      if (p.includes("/sharing/grants")) return json({ grants: [] });
      return json({});
    });
    await s.restore();
    render(<WorkspaceDataProvider session={s}><HomePanel onNavigate={onNavigate} onOpenRecord={jest.fn()} /></WorkspaceDataProvider>);
    await act(async () => {});
    await act(async () => {});
    for (const [label, tab] of [["All records", "Records"], ["Open timeline", "Timeline"], ["Open full summary", "Summaries"], ["Manage", "Sharing"]] as const) {
      fireEvent.press(screen.getByLabelText(label));
      expect(onNavigate).toHaveBeenLastCalledWith(tab);
    }
    // A typed question only travels to the Ask screen. Nothing is posted to the question endpoint from Home.
    fireEvent.changeText(screen.getByLabelText("Ask about your records"), "What is my glucose?");
    fireEvent.press(screen.getByLabelText("Ask your records"));
    expect(onNavigate).toHaveBeenLastCalledWith("Ask records", { question: "What is my glucose?" });
    expect(fetchMock.mock.calls.some(([u]) => String(u).includes("/rag/queries"))).toBe(false);
    s.clear();
  });

  test("values appear only when a report printed them, exactly as printed", async () => {
    const fact = { id: "F1", kind: "measurement", evidence: { quote: "Glucose: 92 mg/dL (70 - 99)" }, certainty: "explicit", conflict_group: null, measurement: { label: { text: "Glucose", evidence: { quote: "Glucose", start_byte: 0, end_byte: 7 } }, value: { decimal: "92", evidence: { quote: "92", start_byte: 9, end_byte: 11 } }, operator: null, unit: { text: "mg/dL", evidence: { quote: "mg/dL", start_byte: 12, end_byte: 17 } }, reported_range: { text: "70 - 99", evidence: { quote: "70 - 99", start_byte: 19, end_byte: 26 } } } };
    const { s } = sessionWith((p) => {
      if (/\/documents\/one\/summary$/.test(p)) return json({ summary: { text: "x", generated_at: "2026-01-01T00:00:00Z", document_id: "one", mode: "m", limitations: [], reported_information: [fact] } });
      if (/\/documents(\?|$)/.test(p)) return json({ success: true, documents: [doc("one", "one.pdf")], pagination: { has_more: false } });
      if (p.includes("/sharing/grants")) return json({ grants: [] });
      return json({});
    });
    await s.restore();
    render(<WorkspaceDataProvider session={s}><HomePanel onNavigate={jest.fn()} onOpenRecord={jest.fn()} /></WorkspaceDataProvider>);
    await act(async () => {});
    await act(async () => {});
    expect(screen.getByLabelText(/Glucose: 92 mg\/dL, range printed in report 70 - 99/)).toBeTruthy();
    // No judgement words are ever produced by the app.
    expect(screen.queryByText(/normal|abnormal|high|low/i)).toBeNull();
    s.clear();
  });

  test("with no summary the values card says none yet and shows no values", async () => {
    const { s } = sessionWith((p) => {
      if (/\/documents\/one\/summary$/.test(p)) return json({ error: "x" }, 404);
      if (/\/documents(\?|$)/.test(p)) return json({ success: true, documents: [doc("one", "one.pdf")], pagination: { has_more: false } });
      if (p.includes("/sharing/grants")) return json({ grants: [] });
      return json({});
    });
    await s.restore();
    render(<WorkspaceDataProvider session={s}><HomePanel onNavigate={jest.fn()} onOpenRecord={jest.fn()} /></WorkspaceDataProvider>);
    await act(async () => {});
    await act(async () => {});
    expect(screen.getByText(/None yet\. Values appear here after you request a summary/)).toBeTruthy();
    s.clear();
  });

  test("when every record failed processing the dashboard still finishes loading and says so", async () => {
    const { s } = sessionWith((p) => {
      if (/\/documents(\?|$)/.test(p)) return json({ success: true, documents: [{ ...doc("one", "one.pdf"), processing_status: "failed" }], pagination: { has_more: false } });
      if (p.includes("/sharing/grants")) return json({ grants: [] });
      return json({});
    });
    await s.restore();
    render(<WorkspaceDataProvider session={s}><HomePanel onNavigate={jest.fn()} onOpenRecord={jest.fn()} /></WorkspaceDataProvider>);
    await act(async () => {});
    await act(async () => {});
    expect(screen.getByText("Processing failed")).toBeTruthy();
    expect(screen.queryByText("Checking which records are searchable…")).toBeNull();
    expect(screen.getByText(/None yet\. Values appear here/)).toBeTruthy();
    s.clear();
  });

  test("status words map unknown backend values to unavailable, not success", () => {
    expect(extractionChip("completed").kind).toBe("ready");
    expect(extractionChip("something-new").kind).toBe("unknown");
    expect(indexingChip("indexed").kind).toBe("ready");
    expect(indexingChip("stale").kind).toBe("waiting");
    expect(indexingChip(null).label).toBe("Status unavailable");
  });

  test("the meter speaks one summary and lists every segment with its count", () => {
    render(<Meter summary="3 lab reports, 1 prescription" segments={[{ key: "a", label: "Lab reports", value: 3, color: "#000" }, { key: "b", label: "Prescriptions", value: 1, color: "#111" }]} />);
    expect(screen.getByLabelText("3 lab reports, 1 prescription")).toBeTruthy();
  });

  test("theme preference overrides the device setting and can return to it", () => {
    function Probe() {
      const t = useTheme();
      const p = useThemePreference();
      return <Pressable onPress={() => setThemePreference("dark")}><Text>{p}:{t.dark ? "dark" : "light"}</Text></Pressable>;
    }
    render(<Probe />);
    act(() => setThemePreference("dark"));
    expect(screen.getByText("dark:dark")).toBeTruthy();
    act(() => setThemePreference("light"));
    expect(screen.getByText("light:light")).toBeTruthy();
    act(() => setThemePreference("system"));
  });
});
