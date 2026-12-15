import "dotenv/config"

import { PrismaPg } from "@prisma/adapter-pg"
import { PrismaClient } from "../generated/client"

/**
 * Repairs review-queue entries written by the old `flag_for_human_review`
 * tool, which stored an invoice number / PO title instead of the underlying
 * record id. Idempotent: entries already pointing at a real record are left
 * alone.
 */
const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
})

const items = await prisma.reviewItem.findMany()
let repaired = 0
let merged = 0
let unresolved = 0

for (const item of items) {
  if (item.kind === "reconciliation") {
    const direct = await prisma.matchResult.findUnique({ where: { id: item.refId } })
    if (direct) continue

    const invoice = await prisma.invoice.findUnique({
      where: { number: item.refId },
      include: { matchResults: { where: { engine: "agent" } } },
    })
    const match = invoice?.matchResults[0]
    if (!match) {
      unresolved++
      console.log(`unresolved reconciliation item ${item.id}: ${item.refId}`)
      continue
    }

    const duplicate = await prisma.reviewItem.findFirst({
      where: { kind: item.kind, refId: match.id, status: item.status, id: { not: item.id } },
    })
    if (duplicate) {
      await prisma.reviewItem.delete({ where: { id: item.id } })
      merged++
    } else {
      await prisma.reviewItem.update({ where: { id: item.id }, data: { refId: match.id } })
      repaired++
    }
  } else if (item.kind === "compliance") {
    const direct = await prisma.policyDocument.findUnique({ where: { id: item.refId } })
    if (direct) continue

    const document = await prisma.policyDocument.findUnique({ where: { title: item.refId } })
    if (!document) {
      unresolved++
      console.log(`unresolved compliance item ${item.id}: ${item.refId}`)
      continue
    }

    const duplicate = await prisma.reviewItem.findFirst({
      where: { kind: item.kind, refId: document.id, status: item.status, id: { not: item.id } },
    })
    if (duplicate) {
      await prisma.reviewItem.delete({ where: { id: item.id } })
      merged++
    } else {
      await prisma.reviewItem.update({ where: { id: item.id }, data: { refId: document.id } })
      repaired++
    }
  }
}

console.log({ total: items.length, repaired, merged, unresolved })
await prisma.$disconnect()
