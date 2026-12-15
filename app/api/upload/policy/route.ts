import { NextResponse } from "next/server"
import { Prisma } from "@/generated/client"

import { prisma } from "@/lib/db"
import { requireApiOrg } from "@/lib/org"
import { isPdf } from "@/lib/file-signatures"
import { errorMessage, log } from "@/lib/logger"
import { rateLimit, tooManyRequests } from "@/lib/rate-limit"
import { removeUpload, saveUpload } from "@/lib/storage"

const MAX_BYTES = 20 * 1024 * 1024
const MAX_TEXT_CHARS = 2_000_000

function bad(error: string, status = 400) {
  return NextResponse.json({ ok: false, error }, { status })
}

export async function POST(request: Request) {
  const auth = await requireApiOrg("write_books")
  if ("response" in auth) return auth.response
  const { context } = auth
  const orgId = context.org.id

  const limit = rateLimit(`upload-policy:${context.user.id}`, 20, 60_000)
  if (!limit.ok) return tooManyRequests(limit)

  let form: FormData
  try {
    form = await request.formData()
  } catch {
    return bad("Invalid form data")
  }

  const file = form.get("file")
  const vendor = String(form.get("vendor") || "").trim()
  const rawTitle = String(form.get("title") || "").trim()
  const text = String(form.get("text") || "")

  if (!(file instanceof File) || file.size === 0) return bad("PO PDF is required")
  if (file.size > MAX_BYTES) return bad("File too large (max 20MB)")
  if (!vendor) return bad("Vendor is required")
  if (vendor.length > 200) return bad("Vendor name too long")
  if (rawTitle.length > 120) return bad("Title too long")
  if (text.length > MAX_TEXT_CHARS) return bad("Extracted text is too large")

  const buffer = Buffer.from(await file.arrayBuffer())
  if (!isPdf(buffer)) return bad("Only PDF files are supported")

  const count = await prisma.policyDocument.count({ where: { orgId } })
  const title = rawTitle || `PO-UPLOAD-${String(count + 1).padStart(3, "0")}`

  const existing = await prisma.policyDocument.findUnique({
    where: { orgId_title: { orgId, title } },
  })
  if (existing) return bad(`A document titled ${title} already exists`, 409)

  const saved = await saveUpload(buffer, ".pdf")

  try {
    const doc = await prisma.policyDocument.create({
      data: {
        orgId,
        title,
        vendor,
        text,
        pdfPath: saved.url,
        expectedViolations: [],
      },
    })

    return NextResponse.json({
      ok: true,
      document: { id: doc.id, title: doc.title },
      textExtracted: text.trim().length > 0,
    })
  } catch (error) {
    await removeUpload(saved.name)
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return bad(`A document titled ${title} already exists`, 409)
    }
    log("error", "policy_upload_failed", { error: errorMessage(error) })
    return bad("Could not save the document. Try again.", 500)
  }
}
