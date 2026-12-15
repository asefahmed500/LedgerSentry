import { NextResponse } from "next/server"

import { getCurrentUser } from "@/lib/auth"
import { errorMessage, log } from "@/lib/logger"
import { rateLimit, tooManyRequests } from "@/lib/rate-limit"
import { runBaselineComplianceAll } from "@/lib/baseline/compliance"

export async function POST() {
  const user = await getCurrentUser()
  if (!user) {
    return NextResponse.json({ ok: false, error: "Sign in to continue." }, { status: 401 })
  }
  const limit = rateLimit(`baseline-compliance:${user.id}`, 10, 60_000)
  if (!limit.ok) return tooManyRequests(limit)

  try {
    const count = await runBaselineComplianceAll()
    return NextResponse.json({ ok: true, count })
  } catch (error) {
    log("error", "baseline_compliance_failed", { error: errorMessage(error) })
    return NextResponse.json(
      { ok: false, error: "The baseline compliance run failed." },
      { status: 500 },
    )
  }
}
