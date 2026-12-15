import { NextResponse } from "next/server"

import { requireApiOrg } from "@/lib/org"
import { errorMessage, log } from "@/lib/logger"
import { rateLimit, tooManyRequests } from "@/lib/rate-limit"
import { runBaselineReconciliationAll } from "@/lib/baseline/reconciler"

export async function POST() {
  const auth = await requireApiOrg("write_books")
  if ("response" in auth) return auth.response
  const { context } = auth

  const limit = rateLimit(`baseline-reconcile:${context.user.id}`, 10, 60_000)
  if (!limit.ok) return tooManyRequests(limit)

  try {
    const count = await runBaselineReconciliationAll(context.org.id)
    return NextResponse.json({ ok: true, count })
  } catch (error) {
    log("error", "baseline_reconcile_failed", { error: errorMessage(error) })
    return NextResponse.json(
      { ok: false, error: "The baseline reconciliation run failed." },
      { status: 500 },
    )
  }
}
