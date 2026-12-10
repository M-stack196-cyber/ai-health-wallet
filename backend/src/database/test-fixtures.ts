import { createHash } from "node:crypto";

export type SyntheticDocumentFileType = "pdf" | "png" | "jpg" | "jpeg";

const defaultOriginal = Buffer.from("Synthetic medical document original fixture");

export function syntheticOriginalMetadata(
  fileType: SyntheticDocumentFileType,
  bytes: Uint8Array = defaultOriginal,
): { contentType: string; sizeBytes: number; sha256: string } {
  const contentType = fileType === "pdf"
    ? "application/pdf"
    : fileType === "png"
      ? "image/png"
      : "image/jpeg";
  return {
    contentType,
    sizeBytes: bytes.byteLength,
    sha256: createHash("sha256").update(bytes).digest("hex"),
  };
}
