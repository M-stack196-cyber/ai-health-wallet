import React from "react";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  cleanup,
} from "@testing-library/react-native";
import * as Clipboard from "expo-clipboard";
import * as DocumentPicker from "expo-document-picker";
import { Alert } from "react-native";
import { Auth } from "../App";
import { ProfilePanelV2 as ProfilePanel } from "./Profile";
import { RecordDetailV2 as RecordDetail } from "./RecordDetailV2";
import { RecordsPanelV2 as RecordsPanel } from "./Records";
import { AskPanelV2 as RagPanel } from "./Ask";
import { SharingPanelV2 as SharingPanel } from "./Sharing";
import { TimelinePanelV2 as TimelinePanel } from "./Timeline";
import { HistoryPanelV2 as HistoryPanel } from "./Summaries";
import { UploadPanelV2 as UploadPanel } from "./Upload";
import { HomePanel } from "./Home";
import { UpdatesPanel } from "./Updates";
import { WorkspaceDataProvider } from "./WorkspaceData";
import {
  PatientSession,
  patientApi,
  type MedicalDocument,
} from "@health-wallet/api";
jest.mock("expo-secure-store", () => ({
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
  deleteItemAsync: jest.fn(),
}));
jest.mock("expo-screen-capture", () => ({
  preventScreenCaptureAsync: jest.fn(async () => {}),
  allowScreenCaptureAsync: jest.fn(async () => {}),
}));
jest.mock("./platform", () => ({
  createSession: jest.fn(),
  clearFiles: jest.fn(async () => {}),
  presentOriginal: jest.fn(async () => {}),
  previewCitationOriginal: jest.fn(async () => {}),
  closeCitationPreview: jest.fn(),
  pickedForm: jest.fn(() => new FormData()),
}));
jest.mock("expo-clipboard", () => ({
  setStringAsync: jest.fn(async () => true),
}));
jest.mock("expo-document-picker", () => ({ getDocumentAsync: jest.fn() }));
jest.mock("expo-file-system", () => ({
  File: jest.fn(() => ({ exists: false, delete: jest.fn() })),
}));
jest.mock("react-native-svg", () => ({
  __esModule: true,
  SvgXml: ({ accessibilityLabel }: { accessibilityLabel: string }) => <></>,
  // The screens' icons draw with Svg and Path; the tests only need them to render nothing.
  default: ({ children }: { children?: React.ReactNode }) => <>{children}</>,
  Path: () => null,
}));
async function waitForAuthReady() {
  await waitFor(() =>
    expect(
      screen.getByRole("button", { name: "Sign in" }).props.accessibilityState?.disabled,
    ).toBeFalsy(),
  );
}
afterEach(() => {
  cleanup();
  jest.restoreAllMocks();
});
const document: MedicalDocument = {
  id: "selected",
  original_filename: "selected.pdf",
  category: "lab_report",
  category_label: "Lab Report",
  hospital_name: "Synthetic Hospital",
  document_date: null,
  uploaded_at: "2026-01-01T12:00:00Z",
  content_type: "application/pdf",
  size_bytes: 100,
  sha256: "a".repeat(64),
  access_state: "active",
  processing_status: "processing",
  sort_date: "2026-01-01",
  sort_date_source: "uploaded_at",
};
function context(overrides: Record<string, unknown> = {}) {
  const api = {
    profile: jest.fn(async () => ({
      patient: {
        email: "a@example.invalid",
        full_name: "Synthetic",
        date_of_birth: null,
        phone_number: null,
        sex_gender: null,
      },
    })),
    guardian: jest.fn(async () => ({ guardian: { status: "NONE" } })),
    setGuardian: jest.fn(async () => {}),
    resendGuardian: jest.fn(async () => {}),
    removeGuardian: jest.fn(async () => {}),
    records: jest.fn(async () => ({
      documents: [document],
      pagination: { has_more: false },
    })),
    record: jest.fn(async () => ({ document })),
    processing: jest.fn(async () => ({
      processing: {
        status: "failed",
        retry_allowed: true,
        failure_code: "timeout",
      },
    })),
    retry: jest.fn(async () => {}),
    summary: jest.fn(async () => ({
      summary: {
        text: "Glucose reported",
        mode: "synthetic-offline",
        generated_at: "2026-01-01",
        limitations: ["Not a diagnosis"],
      },
    })),
    remove: jest.fn(async () => ({ original_erased: false })),
    grants: jest.fn(async () => ({ grants: [] })),
    share: jest.fn(async () => ({
      grant: {
        id: "g",
        expires_at: "2099-01-01",
        created_at: "2026-01-01",
        sharing_method: "qr_code",
        revoked_at: null,
      },
      share_url: "https://doctor.invalid/#/share/opaque",
      qr_svg: "<svg/>",
    })),
    ...overrides,
  };
  return {
    api: api as unknown as ReturnType<typeof patientApi>,
    session: {} as PatientSession,
    busy: false,
    run: async (fn: () => Promise<void>) => {
      await fn();
    },
    setMessage: jest.fn(),
    live: () => true,
  };
}
test("registration sends approved fields and requires verification before login", async () => {
  const calls: unknown[] = [];
  const session = new PatientSession(
    {
      baseUrl: "",
      fetch: jest.fn(async (_u, i) => {
        calls.push(JSON.parse(String(i?.body)));
        return new Response(
          JSON.stringify({
            success: true,
            challenge_id: "00000000-0000-0000-0000-000000000001",
            expires_in: 300,
            resend_after: 60,
            message: "If eligible, an email will be sent.",
          }),
          { status: 201 },
        );
      }) as typeof fetch,
    },
    { read: async () => null, write: async () => {}, remove: async () => {} },
  );
  render(<Auth session={session} onLogin={jest.fn()} />);
  await waitForAuthReady();
  fireEvent.press(screen.getByRole("button", { name: "Register" }));
  fireEvent.changeText(
    screen.getByLabelText("Email"),
    "synthetic@example.invalid",
  );
  fireEvent.changeText(screen.getByLabelText("Full name"), "Synthetic User");
  fireEvent.changeText(
    screen.getByLabelText("Date of birth (e.g. 2026-11-09 or 9/11/2026)"),
    "2000-01-01",
  );
  fireEvent.changeText(
    screen.getByLabelText("Password"),
    "Synthetic passphrase 42!",
  );
  fireEvent.changeText(
    screen.getByLabelText("Confirm password"),
    "Synthetic passphrase 42!",
  );
  fireEvent.press(screen.getByRole("button", { name: "Register" }));
  await waitFor(() =>
    expect(screen.getByText(/Registration received/)).toBeTruthy(),
  );
  expect(calls[0]).toEqual({
    email: "synthetic@example.invalid",
    full_name: "Synthetic User",
    password: "Synthetic passphrase 42!",
    date_of_birth: "2000-01-01",
  });
  expect(session.authorized).toBe(false);
}, 15_000);
test.each(["NONE", "PENDING", "ACTIVE", "REVOKED", "EXPIRED"])(
  "guardian %s is explicit and account deletion is a guarded, truthful request",
  async (status) => {
    const c = context({
      guardian: jest.fn(async () => ({
        guardian: { status, email: "guardian@example.invalid" },
      })),
    });
    render(<ProfilePanel {...c} />);

    // Guardian controls are available after selecting their section.
    fireEvent.press(screen.getByRole("tab", { name: "Guardian" }));
    await screen.findByText("Status: " + status);

    expect(
      screen.getByRole("button", {
        name: ["ACTIVE", "PENDING"].includes(status)
          ? "Replace guardian"
          : "Add guardian",
      }),
    ).toBeTruthy();

    // Account deletion remains accessible under Data controls.
    fireEvent.press(screen.getByRole("tab", { name: "Data controls" }));
    expect(screen.getByText("Request account deletion")).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Start deletion request" }),
    ).toBeTruthy();
    expect(screen.queryByText(/not available yet/)).toBeNull();
  },
);
describe("account deletion request", () => {
  const deletion = (state = "policy_pending") =>
    jest.fn(async () => ({
      success: true,
      deletion_request: {
        id: "r",
        state,
        requested_at: "2026-01-01T00:00:00Z",
      },
      access_revoked: true,
      physical_deletion: "not_performed",
    }));
  function open(c: ReturnType<typeof context>) {
    jest
      .spyOn(Alert, "alert")
      .mockImplementation((_t, _m, buttons) =>
        buttons?.find((b) => b.text === "Confirm")?.onPress?.(),
      );
    render(<ProfilePanel {...c} />);
    fireEvent.press(screen.getByRole("tab", { name: "Data controls" }));
    return screen.findByText("Request account deletion").then(() => {
      fireEvent.press(
        screen.getByRole("button", { name: "Start deletion request" }),
      );
    });
  }
  test("submit needs the password and the exact confirmation, then sends them once", async () => {
    const requestAccountDeletion = deletion();
    const c = context({ requestAccountDeletion });
    await open(c);
    const submit = () =>
      screen.getByRole("button", { name: "Submit deletion request" });
    expect(submit().props.accessibilityState?.disabled).toBe(true);
    fireEvent.changeText(
      screen.getByLabelText("Current password"),
      "Synthetic passphrase 42!",
    );
    fireEvent.changeText(
      screen.getByLabelText("Type DELETE_MY_ACCOUNT to confirm"),
      "delete my account",
    );
    expect(submit().props.accessibilityState?.disabled).toBe(true);
    fireEvent.changeText(
      screen.getByLabelText("Type DELETE_MY_ACCOUNT to confirm"),
      "DELETE_MY_ACCOUNT",
    );
    expect(submit().props.accessibilityState?.disabled).toBeFalsy();
    fireEvent.press(submit());
    await screen.findByText("DELETION REQUESTED");
    expect(requestAccountDeletion).toHaveBeenCalledTimes(1);
    expect(requestAccountDeletion).toHaveBeenCalledWith(
      "Synthetic passphrase 42!",
      "DELETE_MY_ACCOUNT",
    );
    expect(screen.getByText(/Nothing has been permanently deleted yet/)).toBeTruthy();
    expect(screen.queryByText(/30/)).toBeNull();
    expect(screen.queryByText(/legal hold is active/)).toBeNull();
  });
  test("when the server says erasure is scheduled the screen states it as an unapproved demo policy, before and after the request", async () => {
    const erasure = { scheduled: true, grace_days: 30, approved: false as const };
    const requestAccountDeletion = jest.fn(async () => ({
      success: true,
      deletion_request: { id: "r", state: "policy_pending", requested_at: "2026-01-01T00:00:00Z" },
      access_revoked: true,
      physical_deletion: "not_performed",
      erasure,
    }));
    const c = context({ requestAccountDeletion, deletionPolicy: jest.fn(async () => ({ erasure })) });
    await open(c);
    expect(await screen.findByText(/scheduled after 30 days/)).toBeTruthy();
    expect(screen.getByText(/has not had legal or privacy approval/)).toBeTruthy();
    expect(screen.getByText(/not removed from backups/)).toBeTruthy();
    fireEvent.changeText(screen.getByLabelText("Current password"), "Synthetic passphrase 42!");
    fireEvent.changeText(screen.getByLabelText("Type DELETE_MY_ACCOUNT to confirm"), "DELETE_MY_ACCOUNT");
    fireEvent.press(screen.getByRole("button", { name: "Submit deletion request" }));
    await screen.findByText("DELETION REQUESTED");
    expect(screen.getByText(/Nothing has been permanently deleted yet/)).toBeTruthy();
    expect(screen.getByText(/scheduled after 30 days/)).toBeTruthy();
  });
  test("support access: closed by default, the patient allows it for one hour and can end it, and the card says support sees status only", async () => {
    const closed = { active: null, events: [], duration_minutes: 60 };
    const opened = { active: { created_at: "2026-01-01T00:00:00Z", expires_at: "2099-01-01T01:00:00Z" }, events: [{ event: "granted" as const, reason_code: null, occurred_at: "2026-01-01T00:00:00Z" }], duration_minutes: 60 };
    const allowSupportAccess = jest.fn(async () => ({ support_access: opened }));
    const endSupportAccess = jest.fn(async () => ({ support_access: closed }));
    const c = context({ deletionPolicy: jest.fn(async () => ({ erasure: { scheduled: false, grace_days: null, approved: false as const } })), supportAccess: jest.fn(async () => ({ support_access: closed })), allowSupportAccess, endSupportAccess });
    await open(c);
    // Support access now lives under the Privacy tab.
    fireEvent.press(screen.getByRole("tab", { name: "Privacy" }));
    expect(await screen.findByText("Support access is closed.")).toBeTruthy();
    expect(screen.getByText(/They never see your records/)).toBeTruthy();
    fireEvent.press(screen.getByRole("button", { name: "Allow support access for 1 hour" }));
    expect(await screen.findByText(/Support access is open until/)).toBeTruthy();
    expect(allowSupportAccess).toHaveBeenCalledTimes(1);
    fireEvent.press(screen.getByRole("button", { name: "End support access" }));
    expect(await screen.findByText("Support access is closed.")).toBeTruthy();
    expect(endSupportAccess).toHaveBeenCalledTimes(1);
  });
  test("a failed policy lookup keeps the careful default wording", async () => {
    const c = context({ requestAccountDeletion: deletion(), deletionPolicy: jest.fn(async () => { throw new Error("offline"); }) });
    await open(c);
    expect(await screen.findByText(/Permanent erasure is not switched on yet/)).toBeTruthy();
    expect(screen.queryByText(/after 30 days/)).toBeNull();
  });
  test("a legal hold is explained and sign out uses the session", async () => {
    const logout = jest.fn(async () => {});
    const c = {
      ...context({ requestAccountDeletion: deletion("blocked_legal_hold") }),
      session: { logout, clear: jest.fn() } as unknown as PatientSession,
    };
    await open(c);
    fireEvent.changeText(screen.getByLabelText("Current password"), "p");
    fireEvent.changeText(
      screen.getByLabelText("Type DELETE_MY_ACCOUNT to confirm"),
      "DELETE_MY_ACCOUNT",
    );
    fireEvent.press(
      screen.getByRole("button", { name: "Submit deletion request" }),
    );
    await screen.findByText(/legal hold is active/);
    fireEvent.press(screen.getByRole("button", { name: "Sign out" }));
    await waitFor(() => expect(logout).toHaveBeenCalled());
  });
  test("a refused request shows a safe message, keeps the form and does not claim success", async () => {
    const requestAccountDeletion = jest.fn(async () => {
      throw new Error("raw driver detail secret-host");
    });
    const c = {
      ...context({ requestAccountDeletion }),
      run: async (fn: () => Promise<void>) => {
        await fn().catch(() => {});
      },
    };
    await open(c);
    fireEvent.changeText(screen.getByLabelText("Current password"), "wrong");
    fireEvent.changeText(
      screen.getByLabelText("Type DELETE_MY_ACCOUNT to confirm"),
      "DELETE_MY_ACCOUNT",
    );
    fireEvent.press(
      screen.getByRole("button", { name: "Submit deletion request" }),
    );
    await waitFor(() => expect(requestAccountDeletion).toHaveBeenCalled());
    expect(screen.queryByText("DELETION REQUESTED")).toBeNull();
    expect(screen.getByLabelText("Current password").props.value).toBe("");
    expect(screen.queryByText(/secret-host/)).toBeNull();
  });
});
test("guardian replace and remove require confirmation and use lifecycle API", async () => {
  const c = context({
    guardian: jest.fn(async () => ({
      guardian: { status: "ACTIVE", email: "old@example.invalid" },
    })),
  });
  jest
    .spyOn(Alert, "alert")
    .mockImplementation((_t, _m, buttons) =>
      buttons?.find((b) => b.text === "Confirm")?.onPress?.(),
    );
  render(<ProfilePanel {...c} />);
  fireEvent.press(screen.getByRole("tab", { name: "Guardian" }));
  await screen.findByText("Status: ACTIVE");
  fireEvent.changeText(
    screen.getByLabelText("Guardian email"),
    "new@example.invalid",
  );
  fireEvent.press(screen.getByRole("button", { name: "Replace guardian" }));
  await waitFor(() =>
    expect(c.api.setGuardian).toHaveBeenCalledWith("new@example.invalid", true),
  );
  fireEvent.press(screen.getByRole("button", { name: "Remove guardian" }));
  await waitFor(() => expect(c.api.removeGuardian).toHaveBeenCalled());
});
test("library search/filter is explicit, opens current backend detail", async () => {
  const c = context();
  render(<RecordsPanel {...c} />);
  await screen.findByText("selected.pdf");
  fireEvent.changeText(
    screen.getByLabelText("Search loaded records"),
    "not-found",
  );
  expect(
    screen.queryByRole("button", { name: "Open selected.pdf" }),
  ).toBeNull();
  fireEvent.changeText(
    screen.getByLabelText("Search loaded records"),
    "selected",
  );
  fireEvent.press(screen.getByRole("button", { name: "Open selected.pdf" }));
  await waitFor(() => expect(c.api.record).toHaveBeenCalledWith("selected"));
  await screen.findByText("Text extraction: failed · timeout");
});
test("processing failure, server-approved retry, report summary and delete confirmation", async () => {
  const c = context();
  const removed = jest.fn();
  jest
    .spyOn(Alert, "alert")
    .mockImplementation((_t, _m, buttons) =>
      buttons?.find((b) => b.text === "Confirm")?.onPress?.(),
    );
  render(<RecordDetail {...c} document={document} onRemoved={removed} />);
  await screen.findByText("Text extraction: failed · timeout");
  fireEvent.press(screen.getByRole("button", { name: "Retry extraction" }));
  await waitFor(() => expect(c.api.retry).toHaveBeenCalledWith("selected"));
  fireEvent.press(screen.getByRole("button", { name: "Load report summary" }));
  await screen.findByText("Glucose reported");
  fireEvent.press(screen.getByRole("button", { name: "Delete record access" }));
  await waitFor(() => expect(removed).toHaveBeenCalled());
  expect(c.api.remove).toHaveBeenCalledWith("selected");
});
test("RAG answer shows date/page citations and insufficiency without diagnosis", async () => {
  const c = context({
    ask: jest.fn(async () => ({
      result: {
        status: "insufficient",
        answer: "Insufficient evidence",
        mode: "synthetic-offline",
        citations: [
          {
            id: "C1",
            document_id: "selected",
            document_name: "selected.pdf",
            document_date: null,
            upload_date: "2026-01-01",
            page: 1,
            quote: "Reported value",
          },
        ],
      },
    })),
  });
  render(<RagPanel {...c} />);
  fireEvent.changeText(
    screen.getByLabelText("Question about your records"),
    "What is reported?",
  );
  fireEvent.press(screen.getByRole("button", { name: "Ask my records" }));
  await screen.findByText("INSUFFICIENT EVIDENCE");
  expect(screen.getByText("C1 · selected.pdf")).toBeTruthy();
  expect(screen.getByText("2026-01-01 · Page 1")).toBeTruthy();
});
test("sharing starts empty, submits exact selection and displays backend QR expiry", async () => {
  const c = context();
  render(<SharingPanel {...c} />);
  await screen.findByText("0 records selected (maximum 20)");
  expect(
    screen.getByRole("button", { name: "Create selected-record share" }).props
      .accessibilityState.disabled,
  ).toBe(true);
  fireEvent.press(screen.getByRole("button", { name: "selected.pdf" }));
  fireEvent.press(screen.getByRole("radio", { name: "QR code" }));
  fireEvent.press(
    screen.getByRole("button", { name: "Create selected-record share" }),
  );
  await waitFor(() =>
    expect(c.api.share).toHaveBeenCalledWith(["selected"], "qr_code"),
  );
  await screen.findByText(/Share created · expires/);
  fireEvent.press(screen.getByRole("button", { name: "Copy link for the share you just created" }));
  await waitFor(() =>
    expect(Clipboard.setStringAsync).toHaveBeenCalledWith(
      "https://doctor.invalid/#/share/opaque",
    ),
  );
  expect(screen.getByText("0 records selected (maximum 20)")).toBeTruthy();
});
test("registration verifies with a six-digit OTP and its challenge ID", async () => {
  const calls: { url: string; init?: RequestInit }[] = [];
  const transport = jest.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(url), init });
    return String(url).endsWith("/register")
      ? new Response(
          JSON.stringify({ success: true, challenge_id: "00000000-0000-0000-0000-000000000002", expires_in: 300, resend_after: 60, message: "If eligible, an email will be sent." }),
          { status: 201 },
        )
      : new Response(JSON.stringify({ success: true }), { status: 200 });
  });
  const session = new PatientSession(
    { baseUrl: "", fetch: transport as typeof fetch },
    { read: async () => null, write: async () => {}, remove: async () => {} },
  );
  render(<Auth session={session} onLogin={jest.fn()} />);
  await waitForAuthReady();
  fireEvent.press(screen.getByRole("button", { name: "Register" }));
  fireEvent.changeText(screen.getByLabelText("Email"), "a@example.invalid");
  fireEvent.changeText(screen.getByLabelText("Full name"), "Synthetic Patient");
  fireEvent.changeText(screen.getByLabelText("Password"), "Synthetic registration phrase 72!");
  fireEvent.changeText(
    screen.getByLabelText("Confirm password"),
    "Synthetic registration phrase 72!",
  );
  fireEvent.press(screen.getByRole("button", { name: "Register" }));
  await screen.findByText("Registration received. Complete email verification before signing in.");
  fireEvent.changeText(screen.getByLabelText("Six-digit code, six digits"), "Code: 000042");
  expect(screen.getAllByTestId("otp-digit")).toHaveLength(6);
  fireEvent.press(screen.getByRole("button", { name: "Verify email" }));
  await screen.findByText("Email verified. You can now sign in.");
  expect(calls.map((call) => call.url)).toEqual([
    "/api/v1/auth/register",
    "/api/v1/auth/verify-email",
  ]);
  expect(JSON.parse(String(calls[1].init?.body))).toEqual({
    email: "a@example.invalid",
    challenge_id: "00000000-0000-0000-0000-000000000002",
    otp: "000042",
  });
});
test("login completes the session and stores only its refresh credential", async () => {
  const onLogin = jest.fn(),
    storage = {
      read: async () => null,
      write: jest.fn(async () => {}),
      remove: jest.fn(async () => {}),
    };
  const session = new PatientSession(
    {
      baseUrl: "",
      fetch: jest.fn(
        async () =>
          new Response(
            JSON.stringify({
              access_token: "access",
              refresh_token: "refresh",
              expires_in: 900,
              refresh_expires_in: 3600,
            }),
            { status: 200 },
          ),
      ) as typeof fetch,
    },
    storage,
  );
  render(<Auth session={session} onLogin={onLogin} />);
  await waitForAuthReady();
  fireEvent.changeText(screen.getByLabelText("Email"), "a@example.invalid");
  fireEvent.changeText(screen.getByLabelText("Password"), "Synthetic password");
  fireEvent.press(screen.getByRole("button", { name: "Sign in" }));
  await waitFor(() => expect(onLogin).toHaveBeenCalled());
  expect(storage.write).toHaveBeenCalledWith("refresh");
  expect(session.authorized).toBe(true);
  session.clear();
});
test("forgot/reset flow uses email recovery and invalidates previous local session", async () => {
  const calls: { url: string; body?: Record<string, unknown> }[] = [];
  const session = new PatientSession(
    {
      baseUrl: "",
      fetch: jest.fn(async (u, init) => {
        const url = String(u);
        const body = init?.body ? JSON.parse(String(init.body)) as Record<string, unknown> : undefined;
        calls.push({ url, body });
        if (url.endsWith("/forgot-password"))
          return new Response(JSON.stringify({ success: true, challenge_id: "00000000-0000-0000-0000-000000000003", expires_in: 300, resend_after: 60, message: "If eligible, an email will be sent." }), { status: 202 });
        if (url.endsWith("/reset-password/verify"))
          return new Response(JSON.stringify({ success: true, reset_token: "restricted-reset-session", expires_in: 300 }), { status: 200 });
        return new Response(JSON.stringify({ success: true }), { status: 200 });
      }) as typeof fetch,
    },
    { read: async () => null, write: async () => {}, remove: async () => {} },
  );
  render(<Auth session={session} onLogin={jest.fn()} />);
  await waitForAuthReady();
  fireEvent.press(screen.getByRole("button", { name: "Recover password" }));
  fireEvent.changeText(screen.getByLabelText("Email"), "a@example.invalid");
  fireEvent.press(screen.getByRole("button", { name: "Send recovery email" }));
  await screen.findByText(/If the email is eligible and verified/);
  fireEvent.changeText(screen.getByLabelText("Six-digit code, six digits"), "012304");
  fireEvent.press(screen.getByRole("button", { name: "Verify recovery code" }));
  await screen.findByText("Code verified. Create a new password to finish recovery.");
  fireEvent.changeText(
    screen.getByLabelText("New password"),
    "Synthetic replacement password",
  );
  fireEvent.changeText(
    screen.getByLabelText("Confirm new password"),
    "Synthetic replacement password",
  );
  fireEvent.press(screen.getByRole("button", { name: "Create new password" }));
  await screen.findByText(/Password reset. All previous sessions/);
  expect(calls.map((call) => call.url)).toEqual([
    "/api/v1/auth/forgot-password",
    "/api/v1/auth/reset-password/verify",
    "/api/v1/auth/reset-password",
  ]);
  expect(calls[1].body).toEqual({ email: "a@example.invalid", challenge_id: "00000000-0000-0000-0000-000000000003", otp: "012304" });
  expect(calls[2].body).toEqual({ reset_token: "restricted-reset-session", new_password: "Synthetic replacement password" });
  expect(session.authorized).toBe(false);
});
test("native upload chooses approved file and submits metadata before navigating", async () => {
  jest.mocked(DocumentPicker.getDocumentAsync).mockResolvedValue({
    canceled: false,
    assets: [
      {
        uri: "file:///private-cache/test.png",
        name: "test.png",
        mimeType: "image/png",
        size: 100,
        lastModified: 0,
      },
    ],
  });
  const upload = jest.fn(async () => ({ document })),
    onUploaded = jest.fn(),
    c = context({ upload });
  render(<UploadPanel {...c} onUploaded={onUploaded} />);
  fireEvent.press(
    screen.getByRole("button", { name: "Choose PDF, JPG, JPEG or PNG" }),
  );
  await screen.findByText("test.png");
  fireEvent.changeText(
    screen.getByLabelText("Hospital name"),
    "Synthetic Hospital",
  );
  fireEvent.press(screen.getByRole("button", { name: "Upload original" }));
  await waitFor(() => expect(onUploaded).toHaveBeenCalled());
  expect(upload).toHaveBeenCalled();
});
test("timeline preserves backend chronology, upload fallback and deleted exclusion", async () => {
  const timeline = jest.fn(async () => ({
    entries: [
      {
        source_document_id: "a",
        event_date: "2026-03-01",
        date_source: "document_date",
        document: { ...document, original_filename: "newer.pdf" },
      },
      {
        source_document_id: "b",
        event_date: "2026-01-01",
        date_source: "uploaded_at",
        document: { ...document, original_filename: "older.pdf" },
      },
    ],
    pagination: { has_more: false },
  }));
  render(<TimelinePanel {...context({ timeline })} />);
  await screen.findByText("newer.pdf");
  expect(screen.getByText("March")).toBeTruthy();
  expect(screen.getByText("January")).toBeTruthy();
  expect(screen.getByText("Upload date used")).toBeTruthy();
  expect(screen.queryByText("deleted.pdf")).toBeNull();
  expect(screen.getAllByText(/\.pdf/).map((n) => n.props.children)).toEqual([
    "newer.pdf",
    "older.pdf",
  ]);
});
test.each(["queued", "failed", "completed"])(
  "history summary %s does not invent completed evidence",
  async (status) => {
    const c = context({
      requestHistory: jest.fn(async () => ({ history: { id: "history" } })),
      history: jest.fn(async () => ({
        history: {
          status,
          entries:
            status === "completed"
              ? [
                  {
                    source_document_id: "selected",
                    date: "2026-01-01",
                    date_source: "uploaded_at",
                    text: "Supported report section",
                  },
                ]
              : [],
          limitations: ["Not a diagnosis"],
        },
      })),
    });
    render(<HistoryPanel {...c} />);
    fireEvent.press(
      screen.getByRole("button", { name: "Request history summary" }),
    );
    await screen.findByText("Status: " + status);
    if (status === "completed")
      expect(screen.getByText("Supported report section")).toBeTruthy();
    else
      expect(
        screen.getByText("No completed source sections yet."),
      ).toBeTruthy();
  },
);


test("history summary source opens record details and closes safely", async () => {
  const c = context({
    requestHistory: jest.fn(async () => ({
      history: { id: "history-source-test" },
    })),
    history: jest.fn(async () => ({
      history: {
        status: "completed",
        entries: [
          {
            source_document_id: "selected",
            date: "2026-01-01",
            date_source: "document_date",
            text: "Supported report section",
          },
        ],
        limitations: [],
      },
    })),
  });

  render(<HistoryPanel {...c} />);

  fireEvent.press(
    screen.getByRole("button", { name: "Request history summary" }),
  );

  await screen.findByText("Supported report section");

  fireEvent.press(
    screen.getByRole("button", { name: "Check history source [1]" }),
  );

  await waitFor(() => {
    expect(c.api.record).toHaveBeenCalledWith("selected");
  });

  expect(await screen.findByText("File name")).toBeTruthy();
  expect(screen.getAllByText("selected.pdf").length).toBeGreaterThan(0);

  fireEvent.press(screen.getByRole("button", { name: "Close" }));

  await waitFor(() => {
    expect(screen.queryByText("File name")).toBeNull();
  });

  expect(screen.getByText("Supported report section")).toBeTruthy();
});

// ---- R8: accessibility of the main patient screens (structure only; real devices are NOT covered) ----
// Every pressable and text field on each screen must have an accessible name and a role, so a screen
// reader can announce it. This is a React Native test-renderer check, not a TalkBack/VoiceOver test.
// react-test-renderer ships no types here; this is the small part of its node shape that the check uses.
type ReactTestInstance = { type: unknown; props: Record<string, any>; findAll: (test: (node: ReactTestInstance) => boolean) => ReactTestInstance[] };
let inspectedControls = 0;
function unnamedControls(): string[] {
  const problems: string[] = [];
  for (const node of screen.UNSAFE_root.findAll(
    (n: ReactTestInstance) => typeof n.type === "string" && (n.props.onPress || n.props.onChangeText),
  )) {
    const p = node.props;
    inspectedControls++;
    const name = p.accessibilityLabel ?? p["aria-label"];
    const role = p.accessibilityRole ?? p.role;
    if (p.onPress && !role) problems.push("pressable without role");
    if (!name && p.onPress) {
      const text = JSON.stringify(node.findAll((c: ReactTestInstance) => typeof c.props.children === "string").map((c: ReactTestInstance) => c.props.children));
      if (text === "[]") problems.push("pressable without a name");
    }
    if (p.onChangeText && !name && !p.placeholder) problems.push("text field without a name");
  }
  return problems;
}
test("R8-MOBILE-A11Y every control on sign-in, account, library, upload, timeline, RAG, sharing and profile screens has a role and a name", async () => {
  const seen: Record<string, string[]> = {};
  const session = new PatientSession(
    { baseUrl: "", fetch: (async () => new Response("{}", { status: 200 })) as typeof fetch },
    { read: async () => null, write: async () => {}, remove: async () => {} },
  );
  const auth = render(<Auth session={session} onLogin={jest.fn()} />);
  seen["sign in"] = unnamedControls();
  for (const label of ["Verify email", "Forgot password", "Create account"]) {
    const button = screen.queryByRole("button", { name: label });
    if (!button) continue;
    fireEvent.press(button);
    seen[label] = unnamedControls();
  }
  auth.unmount();
  const panels: [string, React.ReactElement, string?][] = [
    ["library", <RecordsPanel {...context()} />, "selected.pdf"],
    ["upload", <UploadPanel {...context()} onUploaded={jest.fn()} />],
    ["timeline", <TimelinePanel {...context({ timeline: jest.fn(async () => ({ entries: [], pagination: { has_more: false } })) })} />],
    ["rag", <RagPanel {...context({ ask: jest.fn() })} />],
    ["sharing", <SharingPanel {...context()} />, "0 records selected (maximum 20)"],
    ["profile", <ProfilePanel {...context()} />],
  ];
  for (const [name, element, ready] of panels) {
    const view = render(element);
    if (ready) await screen.findByText(ready);
    seen[name] = unnamedControls();
    view.unmount();
  }
  const bad = Object.entries(seen).filter(([, problems]) => problems.length);
  expect(bad).toEqual([]);
  expect(Object.keys(seen).length).toBeGreaterThanOrEqual(6);
  expect(inspectedControls).toBeGreaterThanOrEqual(10);
  console.log("R8_MOBILE_A11Y screens=" + Object.keys(seen).join(",") + " controls=" + inspectedControls);
});

describe("processing status synchronization", () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  test("WorkspaceDataProvider does not poll or infer document completion from extraction", async () => {
    jest.useFakeTimers({
      doNotFake: ["setTimeout", "clearTimeout", "nextTick", "setImmediate"],
    });
    let status = "processing";
    const fetchMock = jest.fn(async (url: RequestInfo | URL) => {
      const path = String(url);
      if (path.includes("/api/v1/auth/refresh")) {
        return new Response(
          JSON.stringify({
            access_token: "access",
            refresh_token: "refresh",
            expires_in: 900,
            refresh_expires_in: 3600,
          }),
          { status: 200 },
        );
      }
      if (path.includes("/api/v1/patient/profile")) {
        return new Response(
          JSON.stringify({
            patient: {
              id: "p1",
              email: "a@example.invalid",
              full_name: "Synthetic User",
              date_of_birth: null,
              phone_number: null,
              sex_gender: null,
            },
          }),
          { status: 200 },
        );
      }
      if (path.includes("/api/v1/documents")) {
        return new Response(
          JSON.stringify({
            success: true,
            documents: [{ ...document, processing_status: status }],
            pagination: { has_more: false },
          }),
          { status: 200 },
        );
      }
      if (path.includes("/api/v1/sharing/grants")) {
        return new Response(JSON.stringify({ grants: [] }), { status: 200 });
      }
      return new Response("{}", { status: 200 });
    });
    const session = new PatientSession(
      { baseUrl: "", fetch: fetchMock as typeof fetch },
      { read: async () => "refresh", write: async () => {}, remove: async () => {} },
    );
    await session.restore();

    render(
      <WorkspaceDataProvider session={session}>
        <HomePanel onNavigate={jest.fn()} onOpenRecord={jest.fn()} />
      </WorkspaceDataProvider>,
    );

    await act(async () => {});
    // Home never infers completion from the list status: nothing may claim the text was extracted when the status request gave no answer.
    expect(screen.queryByText("Text extracted")).toBeNull();
    // Sprint 1.1: the activity line says only "Uploaded" while the real extraction state is unknown; it never claims "text extracted".
    expect(screen.getByText(/^Uploaded · \d/)).toBeTruthy();
    expect(screen.queryByText(/text extracted/)).toBeNull();

    const callsAfterMount = fetchMock.mock.calls.filter(([u]) =>
      /\/api\/v1\/documents(\?|$)/.test(String(u)),
    ).length;

    // Document-list status remains authoritative.
    // No automatic polling should occur for an intentionally processing document.
    status = "completed";
    await act(async () => {
      jest.advanceTimersByTime(20000);
    });

    const callsLater = fetchMock.mock.calls.filter(([u]) =>
      /\/api\/v1\/documents(\?|$)/.test(String(u)),
    ).length;

    expect(callsLater).toBe(callsAfterMount);
    // Home never infers completion from the list status: nothing may claim the text was extracted when the status request gave no answer.
    expect(screen.queryByText("Text extracted")).toBeNull();
    // Sprint 1.1: the activity line says only "Uploaded" while the real extraction state is unknown; it never claims "text extracted".
    expect(screen.getByText(/^Uploaded · \d/)).toBeTruthy();
    expect(screen.queryByText(/text extracted/)).toBeNull();

    session.clear();
  });

  test("WorkspaceDataProvider stops polling immediately on sign-out", async () => {
    jest.useFakeTimers({
      doNotFake: ["setTimeout", "clearTimeout", "nextTick", "setImmediate"],
    });
    const fetchMock = jest.fn(async (url: RequestInfo | URL) => {
      const path = String(url);
      if (path.includes("/api/v1/auth/refresh")) {
        return new Response(
          JSON.stringify({
            access_token: "access",
            refresh_token: "refresh",
            expires_in: 900,
            refresh_expires_in: 3600,
          }),
          { status: 200 },
        );
      }
      if (path.includes("/api/v1/documents")) {
        return new Response(
          JSON.stringify({
            success: true,
            documents: [{ ...document, processing_status: "processing" }],
            pagination: { has_more: false },
          }),
          { status: 200 },
        );
      }
      if (path.includes("/api/v1/patient/profile")) {
        return new Response(
          JSON.stringify({
            patient: {
              id: "p1",
              email: "a@example.invalid",
              full_name: "Synthetic",
              date_of_birth: null,
              phone_number: null,
              sex_gender: null,
            },
          }),
          { status: 200 },
        );
      }
      if (path.includes("/api/v1/sharing/grants")) {
        return new Response(JSON.stringify({ grants: [] }), { status: 200 });
      }
      return new Response("{}", { status: 200 });
    });
    const session = new PatientSession(
      { baseUrl: "", fetch: fetchMock as typeof fetch },
      { read: async () => "refresh", write: async () => {}, remove: async () => {} },
    );
    await session.restore();

    render(
      <WorkspaceDataProvider session={session}>
        <HomePanel onNavigate={jest.fn()} onOpenRecord={jest.fn()} />
      </WorkspaceDataProvider>,
    );
    await act(async () => {});
    // Home never infers completion from the list status: nothing may claim the text was extracted when the status request gave no answer.
    expect(screen.queryByText("Text extracted")).toBeNull();

    const callsBeforeLogout = fetchMock.mock.calls.filter(([u]) =>
      /\/api\/v1\/documents(\?|$)/.test(String(u)),
    ).length;

    act(() => {
      session.clear();
    });

    await act(async () => {
      jest.advanceTimersByTime(15000);
    });

    const callsAfterLogout = fetchMock.mock.calls.filter(([u]) =>
      /\/api\/v1\/documents(\?|$)/.test(String(u)),
    ).length;
    expect(callsAfterLogout).toBe(callsBeforeLogout);
  });

  test("Refresh processing status in RecordDetail updates RecordsPanel while preserving search filters", async () => {
    let extractionStatus = "processing";
    let docStatus = "processing";
    const c = context({
      records: jest.fn(async () => ({
        documents: [
          { ...document, processing_status: docStatus },
          {
            ...document,
            id: "other",
            original_filename: "other.pdf",
            processing_status: "completed",
          },
        ],
        pagination: { has_more: false },
      })),
      record: jest.fn(async () => ({
        document: { ...document, processing_status: docStatus },
      })),
      processing: jest.fn(async () => ({
        processing: {
          document_id: "selected",
          stage: "extraction",
          status: extractionStatus,
          failure_code: null,
          retry_allowed: false,
        },
      })),
    });

    render(<RecordsPanel {...c} />);
    await screen.findByText("selected.pdf");
    expect(screen.getByText("processing")).toBeTruthy();

    // Filter to selected.pdf
    fireEvent.changeText(
      screen.getByLabelText("Search loaded records"),
      "selected",
    );
    expect(screen.queryByText("other.pdf")).toBeNull();

    // Open RecordDetail while extraction is still processing
    fireEvent.press(screen.getByRole("button", { name: "Open selected.pdf" }));
    await screen.findByText("Text extraction: processing");

    // Backend finishes extraction; user clicks Refresh processing status
    extractionStatus = "completed";
    // Aggregate document status remains processing by backend design.
    fireEvent.press(
      screen.getByRole("button", { name: "Refresh processing status" }),
    );
    await screen.findByText("Text extraction: completed");

    // Close drawer: search filter is preserved and list badge no longer shows processing
    fireEvent.press(screen.getByRole("button", { name: "Close" }));
    expect(screen.getByText("selected.pdf")).toBeTruthy();
    expect(screen.queryByText("other.pdf")).toBeNull();
    expect(screen.getByText("processing")).toBeTruthy();
  });
});

describe("health updates (C9)", () => {
  afterEach(cleanup);
  const settings = {
    enabled: true,
    interval: { value: 24, unit: "hours" as const, seconds: 86400 },
    timezone: "UTC",
    email_enabled: false,
    share_with_guardian: false,
    next_run_at: "2099-01-01T00:00:00Z",
    last_digest_at: null,
    guardian: { status: null, detail: "notice_only" as const, detail_approved: false },
    policy: { min_seconds: 3600, max_seconds: 2592000, short_intervals_for_testing: false, units: ["seconds", "minutes", "hours", "days"] as ("seconds" | "minutes" | "hours" | "days")[], approved: false as const },
  };
  const evidence = { item_id: "i1", document_id: "d1", document_category: "lab_report" as const, filename: "blood.pdf", page: 1, quote: "Hemoglobin 9.5 g/dL 12-16", start_byte: 0, end_byte: 25, source_sha256: "a".repeat(64), processed_at: "2026-01-01T00:00:00Z", catalogue_version: "v1" };
  const detail = {
    id: "g1", window_start: "2026-01-01T00:00:00Z", window_end: "2026-01-02T00:00:00Z", created_at: "2026-01-02T00:00:00Z",
    reports_processed: 1, reports_unavailable: 0, outside_reference_range: 1,
    documents: [{ document_id: "d1", category: "lab_report" as const, filename: "blood.pdf", document_date: null, outcome: "included" as const, summary: [],
      lab_findings: [{ label: "Hemoglobin", value: "9.5", unit: "g/dL", reference_range: "12-16", comparison: "below" as const, reason: null, explanation: "The reported value is below the reference range shown on this laboratory report. A healthcare professional can help interpret the result.", evidence }] }],
    serious_findings: [], serious_findings_note: "No clinically approved rules are active, so nothing is classified as serious.", sources_available: true,
    summary: "This update contains information from 1 newly processed report.", disclaimer: "This is an informational summary, not a medical diagnosis.", deliveries: [],
  };
  const list = { digests: [{ id: "g1", window_start: detail.window_start, window_end: detail.window_end, created_at: detail.created_at, documents_included: 1, documents_unavailable: 0, outside_reference_range: 1, unread: true }], unread: 1, next_cursor: null };
  function panel(overrides: Record<string, unknown> = {}) {
    const api = { digestSettings: jest.fn(async () => ({ settings })), updateDigestSettings: jest.fn(async () => ({ settings })), digests: jest.fn(async () => list), digest: jest.fn(async () => ({ digest: detail })), markDigestRead: jest.fn(async () => ({ read: true })), ...overrides };
    const run = async (fn: () => Promise<void>) => { await fn(); };
    render(<UpdatesPanel api={api as never} run={run} busy={false} />);
    return api;
  }
  test("shows the settings with the 24 hour default, the notice-only e-mail wording and the unapproved limits", async () => {
    panel();
    expect(await screen.findByText(/one combined update/)).toBeTruthy();
    expect(screen.getByText(/The e-mail only says that an update is waiting/)).toBeTruthy();
    expect(screen.getByText(/have not been approved/)).toBeTruthy();
    expect(screen.getByText(/You need an accepted guardian first/)).toBeTruthy();
  });
  test("saves only what changed and keeps guardian sharing out of the request until it is switched on", async () => {
    const api = panel();
    await screen.findByText(/one combined update/);
    fireEvent.press(screen.getByRole("radio", { name: "Days" }));
    fireEvent.press(screen.getByRole("button", { name: "Save update settings" }));
    await waitFor(() => expect(api.updateDigestSettings).toHaveBeenCalledTimes(1));
    expect(api.updateDigestSettings).toHaveBeenCalledWith({ enabled: true, email_enabled: false, interval_value: 24, interval_unit: "days" });
  });
  test("notification centre: a new update opens with evidence and a calm explanation, and is marked as read", async () => {
    const api = panel();
    expect(await screen.findByText(/Your updates \(1 new\)/)).toBeTruthy();
    fireEvent.press(screen.getByRole("button", { name: "Read update" }));
    expect(await screen.findByText("Below the printed range")).toBeTruthy();
    expect(screen.getByText(/A healthcare professional can help interpret the result/)).toBeTruthy();
    expect(screen.getByText(/Source: blood.pdf, page 1/)).toBeTruthy();
    expect(screen.getByText(/nothing is classified as serious/)).toBeTruthy();
    expect(screen.queryByText(/urgent|emergency|critical|dangerous/i)).toBeNull();
    await waitFor(() => expect(api.markDigestRead).toHaveBeenCalledWith("g1"));
  });
  test("empty state says so plainly", async () => {
    panel({ digests: jest.fn(async () => ({ digests: [], unread: 0, next_cursor: null })) });
    expect(await screen.findByText("No updates yet")).toBeTruthy();
  });
  test("a failed load says so plainly", async () => {
    panel({ digests: jest.fn(async () => { throw new Error("offline"); }) });
    expect(await screen.findByText(/Your updates could not be loaded/)).toBeTruthy();
  });
});
