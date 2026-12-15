import { NextResponse } from "next/server"
import { Prisma } from "@/generated/client"

import { prisma } from "@/lib/db"
import { requireApiOrg } from "@/lib/org"
import { postInvoiceIssued } from "@/lib/accounting/posting"
import { detectImage } from "@/lib/file-signatures"
import { normalizeEntityName } from "@/lib/fuzzy"
import { errorMessage, log } from "@/lib/logger"
import { rateLimit, tooManyRequests } from "@/lib/rate-limit"
import { removeUpload, saveUpload } from "@/lib/storage"

const MAX_BYTES = 10 * 1024 * 1024
const MAX_AMOUNT = 1_000_000_000

function bad(error: string, status = 400) {
  return NextResponse.json({ ok: false, error }, { status })
}

export async function POST(request: Request) {
  const auth = await requireApiOrg("write_books")
  if ("response" in auth) return auth.response
  const { context } = auth
  const orgId = context.org.id

  const limit = rateLimit(`upload-invoice:${context.user.id}`, 20, 60_000)
  if (!limit.ok) return tooManyRequests(limit)

  let form: FormData
  try {
    form = await request.formData()
  } catch {
    return bad("Invalid form data")
  }

  const file = form.get("file")
  const vendor = String(form.get("vendor") || "").trim()
  const amount = Number(form.get("amount"))
  const issueDate = String(form.get("issueDate") || "")
  const dueDate = String(form.get("dueDate") || "")
  const rawNumber = String(form.get("invoiceNumber") || "").trim()
  const poIdRaw = String(form.get("poId") || "").trim()

  if (!(file instanceof File) || file.size === 0) return bad("Invoice image is required")
  if (file.size > MAX_BYTES) return bad("Invoice image is too large (max 10MB)")
  if (!vendor) return bad("Vendor is required")
  if (vendor.length > 200) return bad("Vendor name too long")
  if (!Number.isFinite(amount) || amount <= 0) return bad("Amount must be a positive number")
  if (amount > MAX_AMOUNT) return bad("Amount is unrealistically large")
  const issue = new Date(issueDate)
  const due = new Date(dueDate)
  if (Number.isNaN(issue.getTime())) return bad("Valid issue date is required")
  if (Number.isNaN(due.getTime())) return bad("Valid due date is required")
  if (due < issue) return bad("Due date cannot be before the issue date")
  if (rawNumber.length > 60) return bad("Invoice number too long")

  const buffer = Buffer.from(await file.arrayBuffer())
  const image = detectImage(buffer)
  if (!image) return bad("Only PNG, JPG or WebP invoice images are supported")

  let poId: string | null = null
  if (poIdRaw) {
    const po = await prisma.policyDocument.findFirst({
      where: { id: poIdRaw, orgId },
      select: { id: true },
    })
    if (!po) return bad("Linked PO not found", 404)
    poId = po.id
  }

  const saved = await saveUpload(buffer, image.ext)

  const base = {
    orgId,
    vendor,
    vendorClean: normalizeEntityName(vendor),
    amount,
    issueDate: issue,
    dueDate: due,
    isScanned: true,
    imagePath: saved.url,
    expectedMatch: "",
    poId,
  }

  async function createInvoice(number: string) {
    return prisma.$transaction(async (tx) => {
      const invoice = await tx.invoice.create({ data: { ...base, number } })
      await postInvoiceIssued(tx, {
        orgId,
        invoiceId: invoice.id,
        invoiceNumber: invoice.number,
        issueDate: invoice.issueDate,
        amount: invoice.amount.toString(),
        postedBy: context.user.email,
      })
      return invoice
    })
  }

  if (rawNumber) {
    const existing = await prisma.invoice.findUnique({
      where: { orgId_number: { orgId, number: rawNumber } },
    })
    if (existing) {
      await removeUpload(saved.name)
      return bad(`Invoice number ${rawNumber} already exists`, 409)
    }
    try {
      const invoice = await createInvoice(rawNumber)
      return NextResponse.json({ ok: true, invoice: { id: invoice.id, number: invoice.number } })
    } catch (error) {
      await removeUpload(saved.name)
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        return bad(`Invoice number ${rawNumber} already exists`, 409)
      }
      log("error", "invoice_upload_failed", { error: errorMessage(error) })
      return bad("Could not save the invoice. Try again.", 500)
    }
  }

  // Auto-number: retry on the unique constraint instead of failing a race.
  const count = await prisma.invoice.count({ where: { orgId } })
  for (let attempt = 0; attempt < 5; attempt++) {
    const number = `INV-2026-${String(count + 1 + attempt).padStart(4, "0")}`
    try {
      const invoice = await createInvoice(number)
      return NextResponse.json({ ok: true, invoice: { id: invoice.id, number: invoice.number } })
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        continue
      }
      await removeUpload(saved.name)
      log("error", "invoice_upload_failed", { error: errorMessage(error) })
      return bad("Could not save the invoice. Try again.", 500)
    }
  }

  await removeUpload(saved.name)
  return bad("Could not allocate a unique invoice number. Try again.", 409)
}
