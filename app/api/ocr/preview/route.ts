import { NextResponse } from "next/server"

import { getCurrentUser } from "@/lib/auth"
import { extractFromBuffer, extractRawTextFromBuffer } from "@/lib/agent/ocr"
import { detectImage } from "@/lib/file-signatures"
import { clientIp, rateLimit, tooManyRequests } from "@/lib/rate-limit"

export const maxDuration = 120

const MAX_BYTES = 8 * 1024 * 1024

export async function POST(request: Request) {
  const limit = rateLimit(`ocr:${clientIp(request)}`, 30, 60_000)
  if (!limit.ok) return tooManyRequests(limit)

  const user = await getCurrentUser()
  if (!user) {
    return NextResponse.json({ ok: false, error: "Sign in to continue." }, { status: 401 })
  }

  let form: FormData
  try {
    form = await request.formData()
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid form data" }, { status: 400 })
  }

  const file = form.get("file")
  const mode = String(form.get("mode") || "fields")
  if (!(file instanceof File) || file.size === 0) {
    return NextResponse.json({ ok: false, error: "File is required" }, { status: 400 })
  }
  if (file.size > MAX_BYTES) {
    return NextResponse.json({ ok: false, error: "File too large (max 8MB)" }, { status: 400 })
  }

  const buffer = Buffer.from(await file.arrayBuffer())
  if (!detectImage(buffer)) {
    return NextResponse.json(
      { ok: false, error: "Only PNG, JPG or WebP images can be read" },
      { status: 400 },
    )
  }

  try {
    if (mode === "text") {
      const { text, source } = await extractRawTextFromBuffer(buffer)
      return NextResponse.json({ ok: true, text, source })
    }
    const fallback = {
      vendor: "",
      invoiceNumber: "",
      amount: 0,
      issueDate: "",
      dueDate: "",
      confidence: 0,
    }
    const fields = await extractFromBuffer(buffer, fallback)
    return NextResponse.json({ ok: true, fields })
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    return NextResponse.json({ ok: false, error: message }, { status: 500 })
  }
}
