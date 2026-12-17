// Sprint 3 native pieces: phone theme file, camera / photo helper, and the camera buttons on Upload.
// Synthetic data. The camera and file system are mocked: this proves our logic, NOT real hardware (no device was available).
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import type { patientApi, PatientSession } from "@health-wallet/api";

jest.mock("expo-secure-store", () => ({}));
jest.mock("expo-document-picker", () => ({ getDocumentAsync: jest.fn() }));
jest.mock("react-native-svg", () => {
  const { View } = require("react-native");
  return new Proxy({ __esModule: true, default: View }, { get: (t, k) => (k in t ? (t as any)[k] : View) });
});
afterEach(cleanup);

describe("phone theme store (themeStore.ts)", () => {
  let disk: Record<string, string>;
  beforeEach(() => {
    disk = {};
    jest.resetModules();
    jest.doMock("expo-file-system", () => ({
      Paths: { document: "doc" },
      File: class {
        constructor(public dir: string, public name: string) {}
        get exists() { return this.name in disk; }
        create() { disk[this.name] = ""; }
        write(v: string) { disk[this.name] = v; }
        textSync() { return disk[this.name]; }
        delete() { delete disk[this.name]; }
      },
    }));
  });
  test("remembers only the word light or dark, and clears it for system", () => {
    const { loadThemeChoice, saveThemeChoice } = require("./themeStore");
    expect(loadThemeChoice()).toBeNull();
    saveThemeChoice("dark");
    expect(disk).toEqual({ "theme-preference.txt": "dark" });
    expect(loadThemeChoice()).toBe("dark");
    saveThemeChoice("light");
    expect(loadThemeChoice()).toBe("light");
    saveThemeChoice(null);
    expect(disk).toEqual({});
    expect(loadThemeChoice()).toBeNull();
  });
  test("ignores any other file content (a restart never reads anything but light or dark)", () => {
    const { loadThemeChoice } = require("./themeStore");
    disk["theme-preference.txt"] = "token=abc";
    expect(loadThemeChoice()).toBeNull();
  });
  test("a broken file system never throws", () => {
    jest.resetModules();
    jest.doMock("expo-file-system", () => ({ Paths: {}, File: class { constructor() { throw new Error("no disk"); } } }));
    const { loadThemeChoice, saveThemeChoice } = require("./themeStore");
    expect(loadThemeChoice()).toBeNull();
    expect(() => saveThemeChoice("dark")).not.toThrow();
  });
});

describe("acquirePhoto (platform.ts)", () => {
  const picker = {
    requestCameraPermissionsAsync: jest.fn(),
    requestMediaLibraryPermissionsAsync: jest.fn(),
    launchCameraAsync: jest.fn(),
    launchImageLibraryAsync: jest.fn(),
  };
  let acquirePhoto: (s: "camera" | "library") => Promise<any>;
  beforeEach(() => {
    Object.values(picker).forEach((m) => m.mockReset());
    jest.resetModules();
    jest.doMock("expo-image-picker", () => picker);
    jest.doMock("expo-file-system", () => ({ File: class { size = 10; }, Paths: {}, Directory: class {} }));
    jest.doMock("expo-sharing", () => ({}));
    jest.doMock("expo-image-manipulator", () => ({}));
    acquirePhoto = require("./platform").acquirePhoto;
  });
  test("camera permission denied: asks nothing further and reports whether it can be asked again", async () => {
    picker.requestCameraPermissionsAsync.mockResolvedValue({ granted: false, canAskAgain: false });
    expect(await acquirePhoto("camera")).toEqual({ status: "denied", canAskAgain: false });
    expect(picker.launchCameraAsync).not.toHaveBeenCalled();
  });
  test("granted camera returns a named JPEG asset", async () => {
    picker.requestCameraPermissionsAsync.mockResolvedValue({ granted: true, canAskAgain: true });
    picker.launchCameraAsync.mockResolvedValue({ canceled: false, assets: [{ uri: "file:///c/p.jpg", fileSize: 1234, mimeType: "image/jpeg" }] });
    const r = await acquirePhoto("camera");
    expect(r.status).toBe("ok");
    expect(r.asset).toMatchObject({ uri: "file:///c/p.jpg", size: 1234, mimeType: "image/jpeg" });
    expect(r.asset.name).toMatch(/^photo-\d{4}-\d{2}-\d{2}\.jpg$/);
  });
  test("cancel and limited photo access", async () => {
    picker.requestMediaLibraryPermissionsAsync.mockResolvedValue({ granted: false, canAskAgain: true, accessPrivileges: "limited" });
    picker.launchImageLibraryAsync.mockResolvedValue({ canceled: true, assets: null });
    expect(await acquirePhoto("library")).toEqual({ status: "cancelled" });
    expect(picker.launchImageLibraryAsync).toHaveBeenCalled();
  });
  test("a thrown error becomes 'unavailable', never a crash", async () => {
    picker.requestCameraPermissionsAsync.mockRejectedValue(new Error("no camera"));
    expect(await acquirePhoto("camera")).toEqual({ status: "unavailable" });
  });
});
