import { mkdir, unlink, writeFile } from "node:fs/promises"
import path from "node:path"
import { randomUUID } from "node:crypto"

/**
 * Uploaded documents are private business records: they live outside the
 * public web root and are only served through the authenticated
 * /api/files/uploads/[name] route.
 */
export const STORAGE_ROOT = path.join(process.cwd(), "storage")
export const UPLOADS_ROOT = path.join(STORAGE_ROOT, "uploads")

const SAFE_NAME = /^[a-zA-Z0-9][a-zA-Z0-9._-]*\.(png|jpe?g|webp|pdf)$/i

export function isSafeUploadName(name: string): boolean {
  return SAFE_NAME.test(name) && !name.includes("..")
}

export function uploadFilePath(name: string): string | null {
  if (!isSafeUploadName(name)) return null
  const resolved = path.resolve(UPLOADS_ROOT, name)
  if (!resolved.startsWith(UPLOADS_ROOT + path.sep)) return null
  return resolved
}

export function uploadUrl(name: string): string {
  return `/api/files/uploads/${encodeURIComponent(name)}`
}

export function contentTypeForUpload(name: string): string {
  const ext = path.extname(name).toLowerCase()
  switch (ext) {
    case ".png":
      return "image/png"
    case ".jpg":
    case ".jpeg":
      return "image/jpeg"
    case ".webp":
      return "image/webp"
    case ".pdf":
      return "application/pdf"
    default:
      return "application/octet-stream"
  }
}

export async function saveUpload(buffer: Buffer, ext: string) {
  await mkdir(UPLOADS_ROOT, { recursive: true })
  const name = `${randomUUID()}${ext}`
  await writeFile(path.join(UPLOADS_ROOT, name), buffer)
  return { name, url: uploadUrl(name) }
}

export async function removeUpload(name: string) {
  const filePath = uploadFilePath(name)
  if (!filePath) return
  await unlink(filePath).catch(() => {})
}
