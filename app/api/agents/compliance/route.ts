import { NextResponse } from "next/server"

import { getCurrentUser } from "@/lib/auth"
import { prisma } from "@/lib/db"
import { errorMessage, log } from "@/lib/logger"
import { rateLimit, tooManyRequests } from "@/lib/rate-limit"

export const maxDuration = 300

import { runComplianceAgent } from "@/lib/agent/compliance"

const STALE_RUN_MS = 15 * 60 * 1000
const MIN_TEXT_CHARS = 40

export async function POST(request: Request) {
  const user = await getCurrentUser()
  if (!user) {
    return NextResponse.json({ ok: false, error: "Sign in to continue." }, { status: 401 })
  }

  const limit = rateLimit(`agent-compliance:${user.id}`, 15, 60_000)
  if (!limit.ok) return tooManyRequests(limit)

  let body: { documentId?: string }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON body" }, { status: 400 })
  }

  if (!body.documentId || typeof body.documentId !== "string") {
    return NextResponse.json({ ok: false, error: "documentId is required" }, { status: 400 })
  }

  const document = await prisma.policyDocument.findUnique({
    where: { id: body.documentId },
    select: { id: true, text: true },
  })
  if (!document) {
    return NextResponse.json({ ok: false, error: "Document not found" }, { status: 404 })
  }
  if (document.text.trim().length < MIN_TEXT_CHARS) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "This document has no readable text (likely an unreadable scan). Recover the text before running the compliance agent.",
      },
      { status: 422 },
    )
  }

  const running = await prisma.agentRun.findFirst({
    where: {
      kind: "compliance",
      inputRef: document.id,
      status: "running",
      startedAt: { gt: new Date(Date.now() - STALE_RUN_MS) },
    },
    select: { id: true },
  })
  if (running) {
    return NextResponse.json(
      { ok: false, error: "A compliance run for this document is already in progress." },
      { status: 409 },
    )
  }

  try {
    const output = await runComplianceAgent(document.id)
    return NextResponse.json({ ok: true, output })
  } catch (error) {
    log("error", "compliance_agent_failed", {
      documentId: document.id,
      error: errorMessage(error),
    })
    const missingKey = !process.env.ZHIPU_API_KEY
    return NextResponse.json(
      {
        ok: false,
        error: missingKey
          ? "ZHIPU_API_KEY is not set — add it to .env and restart the dev server."
          : "The compliance agent failed. Open Trajectories for the run details.",
      },
      { status: missingKey ? 503 : 500 },
    )
  }
}
