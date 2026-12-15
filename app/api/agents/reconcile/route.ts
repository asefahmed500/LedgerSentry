import { NextResponse } from "next/server"

import { getCurrentUser } from "@/lib/auth"
import { prisma } from "@/lib/db"
import { errorMessage, log } from "@/lib/logger"
import { rateLimit, tooManyRequests } from "@/lib/rate-limit"

export const maxDuration = 300

import { runReconciliationAgent } from "@/lib/agent/reconciliation"

const STALE_RUN_MS = 15 * 60 * 1000

export async function POST(request: Request) {
  const user = await getCurrentUser()
  if (!user) {
    return NextResponse.json({ ok: false, error: "Sign in to continue." }, { status: 401 })
  }

  const limit = rateLimit(`agent-reconcile:${user.id}`, 15, 60_000)
  if (!limit.ok) return tooManyRequests(limit)

  let body: { invoiceId?: string }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON body" }, { status: 400 })
  }

  if (!body.invoiceId || typeof body.invoiceId !== "string") {
    return NextResponse.json({ ok: false, error: "invoiceId is required" }, { status: 400 })
  }

  const invoice = await prisma.invoice.findUnique({
    where: { id: body.invoiceId },
    select: { id: true },
  })
  if (!invoice) {
    return NextResponse.json({ ok: false, error: "Invoice not found" }, { status: 404 })
  }

  const running = await prisma.agentRun.findFirst({
    where: {
      kind: "reconciliation",
      inputRef: invoice.id,
      status: "running",
      startedAt: { gt: new Date(Date.now() - STALE_RUN_MS) },
    },
    select: { id: true },
  })
  if (running) {
    return NextResponse.json(
      { ok: false, error: "An agent run for this invoice is already in progress." },
      { status: 409 },
    )
  }

  try {
    const output = await runReconciliationAgent(invoice.id)
    return NextResponse.json({ ok: true, output })
  } catch (error) {
    log("error", "reconciliation_agent_failed", {
      invoiceId: invoice.id,
      error: errorMessage(error),
    })
    const missingKey = !process.env.ZHIPU_API_KEY
    return NextResponse.json(
      {
        ok: false,
        error: missingKey
          ? "ZHIPU_API_KEY is not set — add it to .env and restart the dev server."
          : "The reconciliation agent failed. Open Trajectories for the run details.",
      },
      { status: missingKey ? 503 : 500 },
    )
  }
}
