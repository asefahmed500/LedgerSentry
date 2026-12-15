export type ImageKind = "png" | "jpeg" | "webp"

export interface DetectedImage {
  kind: ImageKind
  ext: ".png" | ".jpg" | ".webp"
  mime: "image/png" | "image/jpeg" | "image/webp"
}

/**
 * Sniffs an image from its magic bytes instead of trusting the client-supplied
 * MIME type on a multipart upload.
 */
export function detectImage(buffer: Buffer): DetectedImage | null {
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return { kind: "png", ext: ".png", mime: "image/png" }
  }
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { kind: "jpeg", ext: ".jpg", mime: "image/jpeg" }
  }
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return { kind: "webp", ext: ".webp", mime: "image/webp" }
  }
  return null
}

export function isPdf(buffer: Buffer): boolean {
  return buffer.length >= 5 && buffer.subarray(0, 5).toString("ascii") === "%PDF-"
}
