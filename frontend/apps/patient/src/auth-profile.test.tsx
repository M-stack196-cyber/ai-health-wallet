import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { Alert } from "react-native";
import { Auth, passwordChecks, passwordAcceptable } from "./Auth";
import { ProfilePanelV2 } from "./Profile";
import { PatientSession, type patientApi } from "@health-wallet/api";

jest.mock("expo-secure-store", () => ({ getItemAsync: jest.fn(), setItemAsync: jest.fn(), deleteItemAsync: jest.fn() }));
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
const storage = { read: async () => null, write: async () => {}, remove: async () => {} };
const sessionWith = (fetchFn: unknown) => new PatientSession({ baseUrl: "", fetch: fetchFn as typeof fetch }, storage);
async function waitForAuthReady() {
  await waitFor(() =>
    expect(
      screen.getByRole("button", { name: "Sign in" }).props.accessibilityState?.disabled,
    ).toBeFalsy(),
  );
}

describe("password policy shown to the person matches the server", () => {
  test("15 to 128 characters, not blank, not one repeated character", () => {
    expect(passwordAcceptable("a".repeat(15))).toBe(false);
    expect(passwordAcceptable("Synthetic passphrase 42!")).toBe(true);
    expect(passwordAcceptable("short one")).toBe(false);
    expect(passwordAcceptable(" ".repeat(20))).toBe(false);
    expect(passwordAcceptable("x".repeat(129))).toBe(false);
    expect(passwordAcceptable("é".repeat(14) + "a")).toBe(true);
    expect(passwordChecks("").every((c) => c.state === "pending")).toBe(true);
  });
});

describe("Auth", () => {
  test("sign in shows the heading and no password rules, and the password can be shown", async () => {
    render(<Auth session={sessionWith(jest.fn())} onLogin={jest.fn()} />);
    await waitForAuthReady();
    expect(screen.getByText("Welcome back.")).toBeTruthy();
    expect(screen.getByText("YOUR RECORDS. YOUR CONTROL.")).toBeTruthy();
    expect(screen.queryByLabelText("Password requirements")).toBeNull();
    expect(screen.getByLabelText("Password").props.secureTextEntry).toBe(true);
    fireEvent.press(screen.getByRole("button", { name: "Show password" }));
    expect(screen.getByLabelText("Password").props.secureTextEntry).toBe(false);
    expect(screen.getByRole("button", { name: "Hide password" })).toBeTruthy();
  });
  test("empty sign in is stopped with readable errors and sends nothing", async () => {
    const f = jest.fn();
    render(<Auth session={sessionWith(f)} onLogin={jest.fn()} />);
    await waitForAuthReady();
    fireEvent.press(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByText("Enter your email address.")).toBeTruthy();
    expect(screen.getByText("Enter your password.")).toBeTruthy();
    expect(f).not.toHaveBeenCalled();
  });
  test("register blocks a short password and lists the real rules", async () => {
    const f = jest.fn();
    render(<Auth session={sessionWith(f)} onLogin={jest.fn()} />);
    await waitForAuthReady();
    fireEvent.press(screen.getByRole("button", { name: "Register" }));
    fireEvent.changeText(screen.getByLabelText("Email"), "x@example.invalid");
    fireEvent.changeText(screen.getByLabelText("Full name"), "Synthetic User");
    fireEvent.changeText(screen.getByLabelText("Password"), "too short");
    expect(screen.getByText("At least 15 characters")).toBeTruthy();
    expect(screen.getByText("No more than 128 characters")).toBeTruthy();
    fireEvent.press(screen.getByRole("button", { name: "Register" }));
    expect(await screen.findByText("This password does not meet the requirements listed below.")).toBeTruthy();
    expect(f).not.toHaveBeenCalled();
  });
  test("a server failure shows a safe message and the form stays usable", async () => {
    const f = jest.fn(async () => new Response("{}", { status: 401 }));
    render(<Auth session={sessionWith(f)} onLogin={jest.fn()} />);
    await waitForAuthReady();
    fireEvent.changeText(screen.getByLabelText("Email"), "a@example.invalid");
    fireEvent.changeText(screen.getByLabelText("Password"), "Synthetic wrong password");
    fireEvent.press(screen.getByRole("button", { name: "Sign in" }));
    await waitFor(() => expect(f).toHaveBeenCalled());
    await waitFor(() => expect(screen.getByRole("button", { name: "Sign in" }).props.accessibilityState?.disabled).toBeFalsy());
    expect(screen.queryByText(/Synthetic wrong password/)).toBeNull();
  });
  test("verify and recover modes keep their labels and the resend control", async () => {
    render(<Auth session={sessionWith(jest.fn())} onLogin={jest.fn()} />);
    await waitForAuthReady();
    fireEvent.press(screen.getByRole("button", { name: "Verify email" }));
    expect(screen.getByLabelText("Six-digit code, six digits")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Resend code" })).toBeTruthy();
    fireEvent.press(screen.getByRole("button", { name: "Recover password" }));
    expect(screen.getByRole("button", { name: "Send recovery email" })).toBeTruthy();
    expect(screen.getByLabelText("Email")).toBeTruthy();
    expect(screen.queryByLabelText("New password")).toBeNull();
  });
});

function profileContext(overrides: Record<string, unknown> = {}) {
  const api = {
    profile: jest.fn(async () => ({ patient: { email: "a@example.invalid", full_name: "Synthetic Person", date_of_birth: null, phone_number: null, sex_gender: null } })),
    guardian: jest.fn(async () => ({ guardian: { status: "NONE" } })),
    allergies: jest.fn(async () => ({ allergies: [] })),
    addAllergy: jest.fn(async (b: Record<string, unknown>) => ({ allergy: { id: "a1", reaction: null, onset_date: null, notes: null, source: "patient_reported", created_at: "", updated_at: "", ...b } })),
    removeAllergy: jest.fn(async () => ({ deleted: true })),
    updateAllergy: jest.fn(),
    familyHistory: jest.fn(async () => ({ family_history: [] })),
    addFamilyHistory: jest.fn(async (b: Record<string, unknown>) => ({ family_history_entry: { id: "f1", notes: null, source: "patient_reported", created_at: "", updated_at: "", age_at_onset: null, ...b } })),
    updateFamilyHistory: jest.fn(),
    removeFamilyHistory: jest.fn(),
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

describe("ProfilePanelV2", () => {
  test("has the seven sections as tabs", async () => {
    render(<ProfilePanelV2 {...profileContext()} />);
    for (const n of ["Personal details", "Allergies", "Family medical history", "Guardian", "Account security", "Privacy", "Data controls"])
      expect(screen.getByRole("tab", { name: n })).toBeTruthy();
    await screen.findByText("Synthetic Person");
  });
  test("allergy: labelled patient-reported, validated, added, then deleted after confirmation", async () => {
    const c = profileContext();
    jest.spyOn(Alert, "alert").mockImplementation((_t, _m, b) => b?.find((x) => x.text === "Confirm")?.onPress?.());
    render(<ProfilePanelV2 {...c} />);
    fireEvent.press(screen.getByRole("tab", { name: "Allergies" }));
    expect(await screen.findByText(/Not checked by a doctor/)).toBeTruthy();
    fireEvent.press(await screen.findByRole("button", { name: "Add allergy" }));
    fireEvent.press(screen.getByRole("button", { name: "Save allergy" }));
    expect(await screen.findByText("Enter what you are allergic to.")).toBeTruthy();
    expect((c.api as any).addAllergy).not.toHaveBeenCalled();
    fireEvent.changeText(screen.getByLabelText("Allergen"), "Synthetic pollen");
    fireEvent.press(screen.getByRole("radio", { name: "Environmental" }));
    fireEvent.press(screen.getByRole("button", { name: "Save allergy" }));
    await waitFor(() => expect((c.api as any).addAllergy).toHaveBeenCalledWith(expect.objectContaining({ allergen: "Synthetic pollen", category: "environmental", reaction: null })));
    await screen.findByText("Synthetic pollen");
    fireEvent.press(screen.getByRole("button", { name: "Delete Synthetic pollen" }));
    await waitFor(() => expect((c.api as any).removeAllergy).toHaveBeenCalledWith("a1"));
  });
  test("family history uses a closed list of relatives and rejects a bad age", async () => {
    const c = profileContext();
    render(<ProfilePanelV2 {...c} />);
    fireEvent.press(screen.getByRole("tab", { name: "Family medical history" }));
    fireEvent.press(await screen.findByRole("button", { name: "Add family history" }));
    expect(screen.getByRole("radio", { name: "Maternal grandmother" })).toBeTruthy();
    expect(screen.queryByLabelText(/name/i)).toBeNull();
    fireEvent.changeText(screen.getByLabelText("Condition"), "Synthetic condition");
    fireEvent.changeText(screen.getByLabelText("Age when it began (optional)"), "150");
    fireEvent.press(screen.getByRole("button", { name: "Save family history" }));
    expect(await screen.findByText("Age must be a whole number from 0 to 120.")).toBeTruthy();
    fireEvent.changeText(screen.getByLabelText("Age when it began (optional)"), "40");
    fireEvent.press(screen.getByRole("radio", { name: "Father" }));
    fireEvent.press(screen.getByRole("button", { name: "Save family history" }));
    await waitFor(() => expect((c.api as any).addFamilyHistory).toHaveBeenCalledWith({ relative: "father", condition: "Synthetic condition", age_at_onset: 40, notes: null }));
  });
  test("when the client has no allergy/family endpoints the section says so and offers no fake form", async () => {
    const c = profileContext({ allergies: undefined, familyHistory: undefined });
    render(<ProfilePanelV2 {...c} />);
    fireEvent.press(screen.getByRole("tab", { name: "Allergies" }));
    expect(await screen.findAllByText("Not available yet")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Add allergy" })).toBeNull();
  });
  test("guardian states stay honest and deletion stays guarded", async () => {
    render(<ProfilePanelV2 {...profileContext({ guardian: jest.fn(async () => ({ guardian: { status: "PENDING", email: "g@example.invalid" } })) })} />);
    fireEvent.press(screen.getByRole("tab", { name: "Guardian" }));
    await screen.findByText("Status: PENDING");
    expect(screen.getByRole("button", { name: "Replace guardian" })).toBeTruthy();
    expect(screen.getByText(/never receive report content or values/)).toBeTruthy();
    fireEvent.press(screen.getByRole("tab", { name: "Data controls" }));
    expect(screen.getByRole("button", { name: "Start deletion request" })).toBeTruthy();
  });
});
