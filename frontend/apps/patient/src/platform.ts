import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";
import { File, Paths, Directory } from "expo-file-system";
import * as Sharing from "expo-sharing";
import * as ImageManipulator from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import {
  PatientSession,
  InputError,
  type MedicalDocument,
} from "@health-wallet/api";
const key = "health-wallet-refresh-v1";
const isWeb = Platform.OS === "web";
// expo-file-system has no web implementation, so build the directory lazily and never on web.
let transientDir: Directory | undefined;
function transient() {
  return (transientDir ??= new Directory(Paths.cache, "health-wallet-private"));
}
let exporting = false;
export async function clearFiles(force = false) {
  if (isWeb) return;
  const dir = transient();
  if ((force || !exporting) && dir.exists) dir.delete();
}
// Web has no secure store, so the refresh token is kept in memory only; it is never written to browser storage.
// A page reload signs the user out; this is intentional and required by the R8-BUILD-02 quality gate.
let webToken: string | null = null;
const storage = isWeb
  ? {
      read: async () => webToken,
      write: async (value: string) => {
        webToken = value;
      },
      remove: async () => {
        webToken = null;
      },
    }
  : {
      read: () => SecureStore.getItemAsync(key),
      write: (value: string) =>
        SecureStore.setItemAsync(key, value, {
          keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
        }),
      remove: () => SecureStore.deleteItemAsync(key),
    };
export function createSession() {
  const dev = typeof __DEV__ !== "undefined" && __DEV__;
  // Development only: fall back to the local backend on the LAN.
  let base =
    process.env.EXPO_PUBLIC_API_URL ||
    process.env.EXPO_PUBLIC_API_BASE_URL ||
    (dev ? "http://192.168.18.18:5000" : undefined);
  if (base) {
    base = base.replace(/\/api\/v1\/?$/, "");
  }
  // Development web only: the local API listens on loopback, so when the page itself is
  // opened on localhost / 127.0.0.1, use that same host for the API. One env value then
  // works on web (loopback) and on a phone (LAN address).
  if (
    dev &&
    isWeb &&
    base?.startsWith("http://") &&
    typeof window !== "undefined"
  ) {
    const host = window.location.hostname;
    if (host === "localhost" || host === "127.0.0.1")
      base = base.replace(
        /^http:\/\/(?:192\.168|10)\.\d{1,3}\.\d{1,3}\.\d{1,3}(?=[:/]|$)/,
        "http://" + host,
      );
  }
  if (
    !base ||
    (!base.startsWith("https://") &&
      !(
        dev &&
        /^http:\/\/(localhost|127\.0\.0\.1|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3})(:\d+)?(\/.*)?$/.test(
          base,
        )
      ))
  )
    throw new InputError(
      "Configure a HTTPS EXPO_PUBLIC_API_URL. Loopback HTTP is allowed in development only.",
    );
  const session = new PatientSession(
    { baseUrl: base, timeoutMs: 60000 },
    storage,
  );
  session.onClear(() => {
    void clearFiles(true);
  });
  return session;
}
/** Called only after authenticated byte retrieval. No bearer token is passed to an external viewer. */
export async function presentOriginal(
  blob: Blob,
  document: MedicalDocument,
  isAuthorized: () => boolean,
) {
  if (!isAuthorized()) return;
  if (isWeb) throw new InputError("File viewing/export is unavailable on web.");
  await clearFiles();
  transient().create({ intermediates: true, idempotent: true });
  const suffix =
    document.content_type === "application/pdf"
      ? "pdf"
      : document.content_type === "image/png"
        ? "png"
        : "jpg";
  const file = new File(transient(), "original." + suffix);
  file.create();
  const bytes = await new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () =>
      reject(new Error("Unable to read the original file."));
    reader.readAsArrayBuffer(blob);
  });
  if (!isAuthorized()) {
    if (file.exists) file.delete();
    return;
  }
  file.write(new Uint8Array(bytes));
  try {
    if (!(await Sharing.isAvailableAsync()))
      throw new InputError(
        "File viewing/export is unavailable on this device.",
      );
    if (!isAuthorized()) return;
    exporting = true;
    await Sharing.shareAsync(file.uri, {
      mimeType: document.content_type,
      dialogTitle:
        "View or save original (exported copies remain outside this app)",
    });
  } finally {
    exporting = false;
    if (file.exists) file.delete();
  }
}
export async function pickedForm(
  asset: { uri: string; name: string; mimeType?: string; file?: Blob },
  metadata: { category: string; hospital_name: string; document_date?: string },
) {
  const form = new FormData();
  if (isWeb) {
    // Browsers cannot send the React Native { uri, name, type } shape; FormData needs a real File/Blob.
    const blob: Blob =
      asset.file ??
      (await fetch(asset.uri)
        .then((r) => r.blob())
        .catch(() => {
          throw new InputError("Choose the file again, then retry the upload.");
        }));
    // The server requires the part's content type to match the file extension, so set it if the browser left it blank.
    const type = asset.mimeType || blob.type;
    form.append(
      "file",
      blob.type === type ? blob : new Blob([blob], { type }),
      asset.name,
    );
  } else {
    let uri = asset.uri;
    let name = asset.name || "report.jpg";
    const lower = name.toLowerCase();
    let isPdf =
      asset.mimeType === "application/pdf" || lower.endsWith(".pdf");

    try {
      const localFile = new File(uri);
      if (localFile.exists) {
        const header = await localFile.bytes();
        if (
          header.length >= 5 &&
          header[0] === 0x25 &&
          header[1] === 0x50 &&
          header[2] === 0x44 &&
          header[3] === 0x46 &&
          header[4] === 0x2d
        ) {
          isPdf = true;
        } else if (header.length >= 4) {
          isPdf = false;
        }
      }
    } catch {
      /* fall back to mimeType/extension */
    }

    let uploadType = isPdf ? "application/pdf" : "image/jpeg";
    if (isPdf) {
      if (!lower.endsWith(".pdf")) {
        name = name.replace(/\.[^.]+$/, "") + ".pdf";
      }
    } else {
      // Normalize mobile photos/screenshots to a clean JPEG well within the server's 16 MP & strict sharp limits
      const normalized = await ImageManipulator.manipulateAsync(
        uri,
        [{ resize: { width: 2200 } }],
        { compress: 0.88, format: ImageManipulator.SaveFormat.JPEG },
      );
      uri = normalized.uri;
      name = name.replace(/\.[^.]+$/, "") + ".jpg";
      uploadType = "image/jpeg";
    }

    form.append("file", {
      uri,
      name,
      type: uploadType,
    } as unknown as Blob);
  }
  form.append("category", metadata.category);
  form.append("hospital_name", metadata.hospital_name);
  if (metadata.document_date)
    form.append("document_date", metadata.document_date);
  return form;
}

export function closeCitationPreview() {
  // Native uses the operating system's file-sharing UI.
}

export async function previewCitationOriginal(
  blob: Blob,
  doc: MedicalDocument,
  isAuthorized: () => boolean,
  _page: number | null,
  _quote: string,
) {
  await presentOriginal(blob, doc, isAuthorized);
}

/** A photo taken with the camera or chosen from the photo library. Same shape the document picker gives. */
export type PhotoResult =
  | { status: "ok"; asset: { uri: string; name: string; mimeType: string; size: number } }
  | { status: "cancelled" }
  | { status: "denied"; canAskAgain: boolean }
  | { status: "unavailable" };
export const photoCaptureSupported = true;
/** Asks the system for permission each time (the system remembers a past answer). Nothing is uploaded here. */
export async function acquirePhoto(source: "camera" | "library"): Promise<PhotoResult> {
  try {
    const permission =
      source === "camera"
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();
    // "limited" (iOS partial photo access) still lets the system picker show the photos the person allowed.
    const limited = (permission as { accessPrivileges?: string }).accessPrivileges === "limited";
    if (!permission.granted && !limited)
      return { status: "denied", canAskAgain: permission.canAskAgain };
    const options: ImagePicker.ImagePickerOptions = {
      mediaTypes: ["images"],
      quality: 0.8,
      allowsMultipleSelection: false,
    };
    const result =
      source === "camera"
        ? await ImagePicker.launchCameraAsync(options)
        : await ImagePicker.launchImageLibraryAsync(options);
    if (result.canceled || !result.assets?.[0]) return { status: "cancelled" };
    const a = result.assets[0];
    const stamp = new Date().toISOString().slice(0, 10);
    return {
      status: "ok",
      asset: {
        uri: a.uri,
        name: a.fileName || (source === "camera" ? "photo-" + stamp + ".jpg" : "image-" + stamp + ".jpg"),
        mimeType: a.mimeType || "image/jpeg",
        size: a.fileSize ?? new File(a.uri).size ?? 1,
      },
    };
  } catch {
    return { status: "unavailable" };
  }
}
