// Web only (Metro picks this file instead of platform.ts when the platform is "web"). Native builds never load it.
// Sign-in credentials remain in memory; only the non-secret OTP challenge reference/timing is kept, by authChallengeStore.web.ts.
import {
  PatientSession,
  InputError,
  type MedicalDocument,
} from "@health-wallet/api";

// The only copy of the refresh credential on web: a variable inside this module.
let held: string | null = null;
const urls = new Set<string>();
let exporting = false;
let activeCitationClose: (() => void) | undefined;

export function closeCitationPreview() {
  activeCitationClose?.();
}


export async function clearFiles(force = false) {
  closeCitationPreview();
  if (!force && exporting) return;
  for (const url of urls) URL.revokeObjectURL(url);
  urls.clear();
}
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
    {
      read: async () => held,
      write: async (value: string) => {
        held = value;
      },
      remove: async () => {
        held = null;
      },
    },
  );
  session.onClear(() => {
    held = null;
    void clearFiles(true);
  });
  return session;
}
/** Called only after authenticated byte retrieval. The browser saves a copy; no bearer token is passed anywhere. */
export async function presentOriginal(
  blob: Blob,
  doc: MedicalDocument,
  isAuthorized: () => boolean,
) {
  if (!isAuthorized()) return;
  await clearFiles();
  const suffix =
    doc.content_type === "application/pdf"
      ? "pdf"
      : doc.content_type === "image/png"
        ? "png"
        : "jpg";
  const url = URL.createObjectURL(new Blob([blob], { type: doc.content_type }));
  urls.add(url);
  if (!isAuthorized()) {
    URL.revokeObjectURL(url);
    urls.delete(url);
    return;
  }
  exporting = true;
  try {
    const link = document.createElement("a");
    link.href = url;
    link.download = "original." + suffix;
    link.rel = "noopener";
    link.style.display = "none";
    document.body.appendChild(link);
    link.click();
    link.remove();
  } finally {
    // Give the browser a moment to start the download before the temporary address is released.
    setTimeout(() => {
      exporting = false;
      URL.revokeObjectURL(url);
      urls.delete(url);
    }, 5000);
  }
}
export function pickedForm(
  asset: { uri: string; name: string; mimeType?: string; file?: File },
  metadata: { category: string; hospital_name: string; document_date?: string },
) {
  if (!asset.file)
    throw new InputError("The selected file is no longer available. Choose it again.");
  const form = new FormData();
  form.append("file", asset.file, asset.name);
  form.append("category", metadata.category);
  form.append("hospital_name", metadata.hospital_name);
  if (metadata.document_date)
    form.append("document_date", metadata.document_date);
  return form;
}


/**
 * Authenticated citation preview, web only.
 * The source bytes are retrieved by the patient API before reaching this function.
 * No bearer token or public document URL is exposed to the PDF viewer.
 */
export async function previewCitationOriginal(
  blob: Blob,
  doc: MedicalDocument,
  isAuthorized: () => boolean,
  page: number | null,
  quote: string,
) {
  if (!isAuthorized()) return;

  closeCitationPreview();

  const contentType = doc.content_type;
  if (!["application/pdf", "image/png", "image/jpeg"].includes(contentType)) {
    throw new InputError("Preview is unavailable for this file type.");
  }

  const url = URL.createObjectURL(new Blob([blob], { type: contentType }));
  urls.add(url);

  if (!isAuthorized()) {
    URL.revokeObjectURL(url);
    urls.delete(url);
    return;
  }

  const overlay = document.createElement("div");
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-label", "Citation source preview");
  Object.assign(overlay.style, {
    position: "fixed",
    inset: "0",
    zIndex: "2147483000",
    background: "rgba(0, 0, 0, 0.88)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    padding: "12px",
    boxSizing: "border-box",
  });

  const panel = document.createElement("div");
  Object.assign(panel.style, {
    background: "#10251f",
    color: "#e5f5ed",
    width: "100%",
    maxWidth: "1100px",
    height: "min(94dvh, 920px)",
    borderRadius: "16px",
    border: "1px solid #31554a",
    display: "flex",
    flexDirection: "column",
    overflow: "hidden",
    fontFamily: "system-ui, sans-serif",
  });

  const header = document.createElement("div");
  Object.assign(header.style, {
    padding: "14px 18px",
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "12px",
    borderBottom: "1px solid #31554a",
  });

  const details = document.createElement("div");
  details.style.minWidth = "0";
  const filename = document.createElement("div");
  filename.textContent = doc.original_filename;
  filename.style.fontWeight = "700";
  filename.style.overflowWrap = "anywhere";

  const metadata = document.createElement("div");
  metadata.textContent =
    doc.hospital_name +
    (page && Number.isSafeInteger(page) && page > 0
      ? " · Page " + page
      : " · Page unavailable");
  metadata.style.fontSize = "12px";
  metadata.style.color = "#a6c5b8";

  details.append(filename, metadata);

  const controls = document.createElement("div");
  Object.assign(controls.style, {
    display: "flex",
    flexWrap: "wrap",
    gap: "8px",
  });

  function makeButton(label: string) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = label;
    Object.assign(button.style, {
      background: "#43be9b",
      color: "#06271d",
      border: "0",
      borderRadius: "8px",
      fontWeight: "700",
      padding: "10px 14px",
      cursor: "pointer",
    });
    return button;
  }

  const download = makeButton("Download original");
  const close = makeButton("Close");

  download.addEventListener("click", () => {
    if (!isAuthorized()) return;
    const link = document.createElement("a");
    link.href = url;
    link.download = doc.original_filename;
    link.rel = "noopener";
    document.body.appendChild(link);
    link.click();
    link.remove();
  });

  const quotation = document.createElement("div");
  quotation.textContent = 'Cited evidence: "' + quote + '"';
  Object.assign(quotation.style, {
    padding: "12px 18px",
    color: "#d5eee3",
    fontSize: "13px",
    borderBottom: "1px solid #31554a",
    overflowWrap: "anywhere",
    maxHeight: "95px",
    overflowY: "auto",
  });

  const viewer = document.createElement("iframe");
  viewer.title = "Original medical document";
  viewer.src =
    contentType === "application/pdf" && page && Number.isSafeInteger(page) && page > 0
      ? url + "#page=" + page
      : url;
  viewer.style.width = "100%";
  viewer.style.flex = "1";
  viewer.style.minHeight = "0";
  viewer.style.border = "0";
  viewer.style.background = "#fff";
  viewer.setAttribute("referrerpolicy", "no-referrer");

  const previousFocus = document.activeElement;

  const cleanup = () => {
    overlay.remove();
    URL.revokeObjectURL(url);
    urls.delete(url);
    if (activeCitationClose === cleanup) activeCitationClose = undefined;
    document.removeEventListener("keydown", onKeyDown);
    if (previousFocus instanceof HTMLElement && previousFocus.isConnected)
      previousFocus.focus();
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Escape") cleanup();
    if (event.key === "Tab") {
      const buttons = [download, close];
      if (event.shiftKey && document.activeElement === download) {
        close.focus();
        event.preventDefault();
      } else if (!event.shiftKey && document.activeElement === close) {
        download.focus();
        event.preventDefault();
      }
    }
  };

  close.addEventListener("click", cleanup);
  controls.append(download, close);
  header.append(details, controls);
  panel.append(header, quotation, viewer);
  overlay.appendChild(panel);

  activeCitationClose = cleanup;
  document.body.appendChild(overlay);
  document.addEventListener("keydown", onKeyDown);
  close.focus();
}

// Phones only. The browser build uses its own file chooser, so these helpers just say "not available here".
export type PhotoResult =
  | { status: "ok"; asset: { uri: string; name: string; mimeType: string; size: number } }
  | { status: "cancelled" }
  | { status: "denied"; canAskAgain: boolean }
  | { status: "unavailable" };
export const photoCaptureSupported = false;
export async function acquirePhoto(_source: "camera" | "library"): Promise<PhotoResult> {
  return { status: "unavailable" };
}
