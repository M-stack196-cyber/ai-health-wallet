// Ask your records (Sprint 2). Synthetic data, mocked fetch. The app is rendered at the default phone-sized window,
// so evidence opens in the bottom sheet.
import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { PatientSession, patientApi, type MedicalDocument } from "@health-wallet/api";
import { AskPanelV2 } from "./Ask";
import { WorkspaceDataProvider } from "./WorkspaceData";
import { previewCitationOriginal } from "./platform";

jest.mock("expo-secure-store", () => ({}));
jest.mock("./platform", () => ({
  closeCitationPreview: jest.fn(),
  previewCitationOriginal: jest.fn(async () => {}),
}));
jest.mock("react-native-svg", () => ({
  __esModule: true,
  default: ({ children }: { children?: React.ReactNode }) => <>{children}</>,
  Path: () => null,
}));

const doc = (id: string, category: MedicalDocument["category"], label: string, hospital: string): MedicalDocument => ({
  id, original_filename: id + ".pdf", category, category_label: label, hospital_name: hospital,
  document_date: "2026-01-01", uploaded_at: "2026-01-01T12:00:00Z", content_type: "application/pdf", size_bytes: 100,
  sha256: "a".repeat(64), access_state: "active", processing_status: "completed", sort_date: "2026-01-01", sort_date_source: "document_date",
});
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });
const citation = { id: "C1", document_id: "lab", document_name: "lab.pdf", document_date: "2026-01-01", upload_date: "2026-01-02", page: 2, quote: "Glucose 92 mg/dL" };

function setup(opts: { indexing?: Record<string, string>; ask?: (n: number) => Response; docs?: MedicalDocument[] } = {}) {
  const docs = opts.docs ?? [doc("lab", "lab_report", "Lab Report", "Synthetic Hospital"), doc("rx", "prescription", "Prescription", "Other Clinic")];
  const indexing = opts.indexing ?? { lab: "indexed", rx: "pending" };
  let asks = 0;
  const fetchMock = jest.fn(async (url: RequestInfo | URL) => {
    const p = String(url);
    if (p.includes("/auth/refresh")) return json({ access_token: "a", refresh_token: "r", expires_in: 900, refresh_expires_in: 3600 });
    if (p.includes("/rag/queries")) return (opts.ask ?? (() => json({ result: { id: "q", status: "insufficient", answer: "None", mode: "m", citations: [] } })))(++asks);
    const idx = /\/documents\/(\w+)\/indexing-status$/.exec(p);
    if (idx) return json({ indexing: { state: indexing[idx[1]], indexed_at: null } });
    if (/\/documents\/\w+\/processing$/.test(p)) return json({ processing: { status: "completed" } });
    if (/\/documents\/\w+\/summary$/.test(p)) return json({}, 404);
    if (/\/documents\/lab\/original/.test(p)) return new Response("x");
    if (/\/documents\/lab$/.test(p)) return json({ document: docs[0] });
    if (/\/documents(\?|$)/.test(p)) return json({ success: true, documents: docs, pagination: { has_more: false } });
    if (p.includes("/sharing/grants")) return json({ grants: [] });
    return json({});
  });
  const s = new PatientSession({ baseUrl: "", fetch: fetchMock as typeof fetch }, { read: async () => "refresh", write: async () => {}, remove: async () => {} });
  const ctx = {
    api: patientApi(s), session: s, busy: false, setMessage: jest.fn(), live: () => true,
    run: async (fn: () => Promise<void>) => { await fn(); },
  };
  return { s, fetchMock, ctx };
}
async function mount(ctx: ReturnType<typeof setup>["ctx"], s: PatientSession, extra: Record<string, unknown> = {}) {
  await s.restore();
  render(<WorkspaceDataProvider session={s}><AskPanelV2 {...ctx} {...extra} /></WorkspaceDataProvider>);
  for (let i = 0; i < 4; i++) await act(async () => {});
}
const send = async (q: string) => {
  fireEvent.changeText(screen.getByLabelText("Question about your records"), q);
  fireEvent.press(screen.getByRole("button", { name: "Ask my records" }));
  await act(async () => {});
};

test("a question from Home only fills the composer and nothing is sent", async () => {
  const { s, ctx, fetchMock } = setup();
  await mount(ctx, s, { initialQuestion: "What is my glucose?" });
  expect(screen.getByLabelText("Question about your records").props.value).toBe("What is my glucose?");
  expect(fetchMock.mock.calls.some(([u]) => String(u).includes("/rag/queries"))).toBe(false);
  s.clear();
});

test("availability and suggestions come only from records whose indexing status is indexed", async () => {
  const { s, ctx } = setup();
  await mount(ctx, s);
  expect(screen.getByLabelText("1 of 2 checked records are searchable")).toBeTruthy();
  expect(screen.getByLabelText("Ask: What results are reported in my latest lab report?")).toBeTruthy();
  expect(screen.getByLabelText("Ask: What does the report from Synthetic Hospital say?")).toBeTruthy();
  // The prescription is only pending, so no prescription question and no claim about it.
  expect(screen.queryByLabelText(/prescriptions/)).toBeNull();
  expect(screen.queryByLabelText(/Other Clinic/)).toBeNull();
  s.clear();
});

test("when no record is confirmed searchable no question is suggested and the panel says so", async () => {
  const { s, ctx } = setup({ indexing: { lab: "pending", rx: "failed" } });
  await mount(ctx, s);
  expect(screen.queryByLabelText(/^Ask: /)).toBeNull();
  expect(screen.getByLabelText("0 of 2 checked records are searchable")).toBeTruthy();
  expect(screen.getAllByText(/not searchable yet|No record is confirmed searchable/).length).toBeGreaterThan(0);
  s.clear();
});

test("a grounded answer shows its sources and opens the original report", async () => {
  const onOpenRecord = jest.fn();
  const { s, ctx } = setup({
    ask: () => json({ result: { id: "q", status: "answered", mode: "synthetic-offline", answer: "The records report:\n• Glucose: 92 mg/dL [C1]", citations: [citation] } }),
  });
  await mount(ctx, s, { onOpenRecord });
  await send("What was my glucose?");
  await screen.findByText("GROUNDED RESPONSE");
  expect(screen.getByText("Glucose: 92 mg/dL")).toBeTruthy();
  expect(screen.getByText("C1 · lab.pdf")).toBeTruthy();
  expect(screen.getByText("2026-01-01 · Page 2")).toBeTruthy();
  fireEvent.press(screen.getByLabelText("Show evidence C1 from lab.pdf"));
  fireEvent.press(await screen.findByRole("button", { name: "Check citation C1" }));
  await waitFor(() => expect(previewCitationOriginal).toHaveBeenCalled());
  fireEvent.press(screen.getByRole("button", { name: "Open record C1" }));
  expect(onOpenRecord).toHaveBeenCalledWith("lab");
  fireEvent.press(screen.getAllByRole("button", { name: "Close" })[0]);
  s.clear();
});

test("insufficient evidence and the backend safety sentence are shown as separate, honest notices", async () => {
  const { s, ctx } = setup({
    ask: () => json({ result: { id: "q", status: "insufficient", mode: "m", citations: [], answer: "Not enough evidence.\n\nThis service does not diagnose or give medical advice about symptoms. Seek care." } }),
  });
  await mount(ctx, s);
  await send("I have a headache");
  await screen.findByText("INSUFFICIENT EVIDENCE");
  expect(screen.getByText("Not enough evidence.")).toBeTruthy();
  expect(screen.getByText(/^This service does not diagnose/)).toBeTruthy();
  expect(screen.getByText("The records did not support an answer, so none is given.")).toBeTruthy();
  s.clear();
});

test("a failed request shows a plain message with no raw error text, and Retry sends the same question again", async () => {
  const { s, ctx, fetchMock } = setup({
    ask: (n) => n === 1
      ? json({ success: false, error: { code: "RAG_UNAVAILABLE", message: "SECRET stack text" } }, 503)
      : json({ result: { id: "q", status: "insufficient", answer: "None", mode: "m", citations: [] } }),
  });
  await mount(ctx, s);
  await send("What is my sodium?");
  await screen.findByText("Record questions are unavailable right now");
  expect(screen.queryByText(/SECRET/)).toBeNull();
  fireEvent.press(screen.getByRole("button", { name: "Retry question" }));
  await screen.findByText("INSUFFICIENT EVIDENCE");
  const posts = fetchMock.mock.calls.filter(([u]) => String(u).includes("/rag/queries"));
  expect(posts).toHaveLength(2);
  expect(JSON.parse(String((posts[1] as unknown as [string, RequestInit])[1]?.body))).toEqual({ question: "What is my sodium?" });
  s.clear();
});
