import "dotenv/config"
import { unlink } from "node:fs/promises"
import path from "node:path"
import { PrismaPg } from "@prisma/adapter-pg"
import { PrismaClient } from "../../generated/client"

/**
 * Database access for test setup/cleanup only. Assertions go through the UI or
 * the app's own APIs; this exists so QA records can be removed afterwards.
 */
export const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
})

export const QA_PREFIX = "QA-"

export async function getDefaultOrgId(): Promise<string> {
  const org = await prisma.organization.findFirst({
    where: { slug: "default" },
    select: { id: true },
  })
  if (!org) throw new Error("Default workspace not found. Run `npm run db:seed` first.")
  return org.id
}

export function qaSuffix() {
  return `${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`
}

export async function cleanupQaRules() {
  const rules = await prisma.rule.findMany({
    where: { code: { startsWith: QA_PREFIX } },
    select: { id: true },
  })
  const ids = rules.map((r) => r.id)
  if (ids.length) {
    await prisma.complianceResult.deleteMany({ where: { ruleId: { in: ids } } })
    await prisma.rule.deleteMany({ where: { id: { in: ids } } })
  }
}

export async function cleanupQaInvoices() {
  const invoices = await prisma.invoice.findMany({
    where: { number: { startsWith: QA_PREFIX } },
    select: { id: true, imagePath: true, matchResults: { select: { id: true } } },
  })
  const matchIds = invoices.flatMap((i) => i.matchResults.map((m) => m.id))
  const invoiceIds = invoices.map((i) => i.id)
  if (matchIds.length) {
    await prisma.reviewItem.deleteMany({ where: { refId: { in: matchIds } } })
    await prisma.journalEntry.deleteMany({ where: { sourceRef: { in: matchIds } } })
    await prisma.matchResult.deleteMany({ where: { id: { in: matchIds } } })
  }
  if (invoiceIds.length) {
    await prisma.journalEntry.deleteMany({ where: { sourceRef: { in: invoiceIds } } })
  }
  await prisma.invoice.deleteMany({
    where: { number: { startsWith: QA_PREFIX } },
  })
  for (const invoice of invoices) {
    if (!invoice.imagePath?.startsWith("/api/files/uploads/")) continue
    const name = invoice.imagePath.split("/").pop()
    if (!name) continue
    await unlink(path.join(process.cwd(), "storage", "uploads", name)).catch(() => {})
  }
}

export async function cleanupQaDocuments() {
  const docs = await prisma.policyDocument.findMany({
    where: { title: { startsWith: QA_PREFIX } },
    select: { id: true, pdfPath: true },
  })
  const ids = docs.map((d) => d.id)
  if (ids.length) {
    await prisma.reviewItem.deleteMany({ where: { refId: { in: ids } } })
    await prisma.policyDocument.deleteMany({ where: { id: { in: ids } } })
  }
  for (const doc of docs) {
    if (!doc.pdfPath?.startsWith("/api/files/uploads/")) continue
    const name = doc.pdfPath.split("/").pop()
    if (!name) continue
    await unlink(path.join(process.cwd(), "storage", "uploads", name)).catch(() => {})
  }
}

export async function disconnectDb() {
  await prisma.$disconnect()
}
