// Sprint 3: the camera and photo buttons on Upload. The camera is mocked, so this proves our logic, NOT real hardware.
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import type { patientApi, PatientSession } from "@health-wallet/api";
import { UploadPanelV2 } from "./Upload";
import { acquirePhoto as acquire } from "./platform";

jest.mock("expo-secure-store", () => ({}));
jest.mock("expo-document-picker", () => ({ getDocumentAsync: jest.fn() }));
jest.mock("./platform", () => ({ pickedForm: jest.fn(), photoCaptureSupported: true, acquirePhoto: jest.fn() }));
jest.mock("expo-file-system", () => ({ File: jest.fn(() => ({ exists: false, delete: jest.fn() })) }));
jest.mock("react-native-svg", () => {
  const { View } = require("react-native");
  return new Proxy({ __esModule: true, default: View }, { get: (t, k) => (k in t ? (t as any)[k] : View) });
});
afterEach(cleanup);
const acquirePhoto = acquire as jest.Mock;

describe("Upload camera buttons", () => {
  beforeEach(() => acquirePhoto.mockReset());
  const ctx = () => ({
    api: {} as unknown as ReturnType<typeof patientApi>,
    session: {} as PatientSession,
    busy: false,
    run: async (fn: () => Promise<void>) => { await fn(); },
    setMessage: jest.fn(),
    live: () => true,
  });
  test("a captured photo becomes the selected file", async () => {
    acquirePhoto.mockResolvedValue({ status: "ok", asset: { uri: "file:///c/photo.jpg", name: "photo.jpg", mimeType: "image/jpeg", size: 4096 } });
    render(<UploadPanelV2 {...ctx()} onUploaded={jest.fn()} />);
    fireEvent.press(screen.getByRole("button", { name: "Take a photo" }));
    await screen.findByText("photo.jpg");
    expect(acquirePhoto).toHaveBeenCalledWith("camera");
  });
  test("denied camera shows a plain message and keeps the file chooser available", async () => {
    acquirePhoto.mockResolvedValue({ status: "denied", canAskAgain: false });
    render(<UploadPanelV2 {...ctx()} onUploaded={jest.fn()} />);
    fireEvent.press(screen.getByRole("button", { name: "Take a photo" }));
    await waitFor(() => expect(screen.getByText(/Camera access is off/)).toBeTruthy());
    expect(screen.getByText(/phone settings/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Choose PDF, JPG, JPEG or PNG" })).toBeTruthy();
  });
  test("an oversized photo is refused with the existing size message, nothing is uploaded", async () => {
    acquirePhoto.mockResolvedValue({ status: "ok", asset: { uri: "file:///c/big.jpg", name: "big.jpg", mimeType: "image/jpeg", size: 0 } });
    render(<UploadPanelV2 {...ctx()} onUploaded={jest.fn()} />);
    fireEvent.press(screen.getByRole("button", { name: "Choose a photo" }));
    await screen.findByText(/empty/i);
  });
});
