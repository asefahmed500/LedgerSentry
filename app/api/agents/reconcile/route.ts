import { NextResponse } from "next/server"

import { prisma } from "@/lib/db"
import { requireApiOrg } from "@/lib/org"
import { errorMessage, log } from "@/lib/logger"
import { rateLimit, tooManyRequests } from "@/lib/rate-limit"

export const maxDuration = 300

import { runReconciliationAgent } from "@/lib/agent/reconciliation"

const STALE_RUN_MS = 15 * 60 * 1000

export async function POST(request: Request) {
  const auth = await requireApiOrg("write_books")
  if ("response" in auth) return auth.response
  const { context } = auth

  const limit = rateLimit(`agent-reconcile:${context.user.id}`, 15, 60_000)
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

  const invoice = await prisma.invoice.findFirst({
    where: { id: body.invoiceId, orgId: context.org.id },
    select: { id: true },
  })
  if (!invoice) {
    return NextResponse.json({ ok: false, error: "Invoice not found" }, { status: 404 })
  }

  const running = await prisma.agentRun.findFirst({
    where: {
      orgId: context.org.id,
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
    const output = await runReconciliationAgent(invoice.id, context.org.id)
    return NextResponse.json({ ok: true, output })
  } catch (error) {
    log("error", "reconciliation_agent_failed", {
      orgId: context.org.id,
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
