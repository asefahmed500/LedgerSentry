import { NextResponse } from "next/server"

import { prisma } from "@/lib/db"

export const dynamic = "force-dynamic"

/**
 * Liveness + readiness probe: process is up and the database answers.
 * Intentionally unauthenticated and free of secrets.
 */
export async function GET() {
  const started = Date.now()
  const base = {
    service: "ledgersentry",
    version: process.env.npm_package_version ?? "0.0.1",
    uptimeSeconds: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
  }

  try {
    await prisma.$queryRaw`SELECT 1`
    return NextResponse.json({
      ...base,
      ok: true,
      status: "healthy",
      db: "up",
      latencyMs: Date.now() - started,
    })
  } catch {
    return NextResponse.json(
      {
        ...base,
        ok: false,
        status: "unhealthy",
        db: "down",
        latencyMs: Date.now() - started,
      },
      { status: 503 },
    )
  }
}
