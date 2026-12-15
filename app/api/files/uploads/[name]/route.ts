import { readFile } from "node:fs/promises"
import { NextResponse } from "next/server"

import { getCurrentUser } from "@/lib/auth"
import {
  contentTypeForUpload,
  isSafeUploadName,
  uploadFilePath,
} from "@/lib/storage"

/**
 * Authenticated access to private uploaded documents. The file name is
 * whitelisted (no separators, no `..`) and resolved inside the uploads root.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ name: string }> },
) {
  const user = await getCurrentUser()
  if (!user) {
    return NextResponse.json({ ok: false, error: "Sign in to continue." }, { status: 401 })
  }

  const { name } = await params
  if (!isSafeUploadName(name)) {
    return NextResponse.json({ ok: false, error: "File not found" }, { status: 404 })
  }
  const filePath = uploadFilePath(name)
  if (!filePath) {
    return NextResponse.json({ ok: false, error: "File not found" }, { status: 404 })
  }

  try {
    const data = await readFile(filePath)
    return new NextResponse(new Uint8Array(data), {
      headers: {
        "content-type": contentTypeForUpload(name),
        "content-length": String(data.byteLength),
        "cache-control": "private, no-store",
        "x-content-type-options": "nosniff",
        "content-disposition": `inline; filename="${name}"`,
      },
    })
  } catch {
    return NextResponse.json({ ok: false, error: "File not found" }, { status: 404 })
  }
}
