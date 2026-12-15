import "dotenv/config"

import { PrismaPg } from "@prisma/adapter-pg"
import { PrismaClient } from "../generated/client"

/**
 * Reaps runs abandoned mid-flight (process crash, deploy, provider hang) so the
 * workspace stops showing them as "running" and their input is not treated as
 * busy by the concurrency guard. Error history is preserved by default.
 *
 * Usage:
 *   npx tsx scripts/cleanup-runs.ts               # reap stale running runs
 *   npx tsx scripts/cleanup-runs.ts --delete-errors  # also delete error runs
 */
const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
})

const STALE_AFTER_MS = 30 * 60 * 1000

async function main() {
  const stale = await prisma.agentRun.updateMany({
    where: {
      status: "running",
      startedAt: { lt: new Date(Date.now() - STALE_AFTER_MS) },
    },
    data: {
      status: "error",
      error: "Run abandoned: no completion after 30 minutes",
      finishedAt: new Date(),
    },
  })
  console.log(`marked ${stale.count} stale running run(s) as error`)

  if (process.argv.includes("--delete-errors")) {
    const removed = await prisma.agentRun.deleteMany({ where: { status: "error" } })
    console.log(`removed ${removed.count} error agent run(s)`)
  }
}

main()
  .finally(() => prisma.$disconnect())
  .then(() => process.exit(0))
