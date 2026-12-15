import { NextResponse } from "next/server"

import { requireApiOrg } from "@/lib/org"
import { errorMessage, log } from "@/lib/logger"
import { rateLimit, tooManyRequests } from "@/lib/rate-limit"
import { runBaselineComplianceAll } from "@/lib/baseline/compliance"

export async function POST() {
  const auth = await requireApiOrg("write_books")
  if ("response" in auth) return auth.response
  const { context } = auth

  const limit = rateLimit(`baseline-compliance:${context.user.id}`, 10, 60_000)
  if (!limit.ok) return tooManyRequests(limit)

  try {
    const count = await runBaselineComplianceAll(context.org.id)
    return NextResponse.json({ ok: true, count })
  } catch (error) {
    log("error", "baseline_compliance_failed", { error: errorMessage(error) })
    return NextResponse.json(
      { ok: false, error: "The baseline compliance run failed." },
      { status: 500 },
    )
  }
}
