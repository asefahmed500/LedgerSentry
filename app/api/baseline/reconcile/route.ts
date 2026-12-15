import { NextResponse } from "next/server"

import { getCurrentUser } from "@/lib/auth"
import { errorMessage, log } from "@/lib/logger"
import { rateLimit, tooManyRequests } from "@/lib/rate-limit"
import { runBaselineReconciliationAll } from "@/lib/baseline/reconciler"

export async function POST() {
  const user = await getCurrentUser()
  if (!user) {
    return NextResponse.json({ ok: false, error: "Sign in to continue." }, { status: 401 })
  }
  const limit = rateLimit(`baseline-reconcile:${user.id}`, 10, 60_000)
  if (!limit.ok) return tooManyRequests(limit)

  try {
    const count = await runBaselineReconciliationAll()
    return NextResponse.json({ ok: true, count })
  } catch (error) {
    log("error", "baseline_reconcile_failed", { error: errorMessage(error) })
    return NextResponse.json(
      { ok: false, error: "The baseline reconciliation run failed." },
      { status: 500 },
    )
  }
}
