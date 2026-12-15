import { readFile } from "node:fs/promises"
import { NextResponse } from "next/server"

import { prisma } from "@/lib/db"
import { requireApiOrg } from "@/lib/org"
import {
  contentTypeForUpload,
  isSafeUploadName,
  uploadFilePath,
} from "@/lib/storage"

/**
 * Authenticated access to private uploaded documents. Access requires a
 * session AND membership of the organization that owns the document, so a
 * valid session from another workspace cannot read it.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ name: string }> },
) {
  const auth = await requireApiOrg("read")
  if ("response" in auth) return auth.response
  const { context } = auth

  const { name } = await params
  if (!isSafeUploadName(name)) {
    return NextResponse.json({ ok: false, error: "File not found" }, { status: 404 })
  }
  const filePath = uploadFilePath(name)
  if (!filePath) {
    return NextResponse.json({ ok: false, error: "File not found" }, { status: 404 })
  }

  const url = `/api/files/uploads/${name}`
  const [invoiceOwners, documentOwners] = await Promise.all([
    prisma.invoice.count({ where: { orgId: context.org.id, imagePath: url } }),
    prisma.policyDocument.count({ where: { orgId: context.org.id, pdfPath: url } }),
  ])
  if (invoiceOwners + documentOwners === 0) {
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
