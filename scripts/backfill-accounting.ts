import "dotenv/config"

import { PrismaPg } from "@prisma/adapter-pg"
import { PrismaClient } from "../generated/client"

import { seedChartOfAccounts } from "../lib/accounting/accounts"
import { postInvoiceIssued } from "../lib/accounting/posting"

/**
 * Idempotently opens the books for existing invoices: seeds the chart of
 * accounts and posts Dr AR / Cr Revenue once per invoice (sourceRef = invoice
 * id). Safe to re-run.
 */
const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
})

const org = await prisma.organization.findFirst({ where: { slug: "default" } })
if (!org) throw new Error("Default workspace not found")

await prisma.$transaction((tx) => seedChartOfAccounts(tx, org.id))

const invoices = await prisma.invoice.findMany({
  where: { orgId: org.id },
  select: { id: true, number: true, issueDate: true, amount: true },
  orderBy: { number: "asc" },
})

let posted = 0
for (const invoice of invoices) {
  const before = await prisma.journalEntry.findUnique({
    where: {
      orgId_source_sourceRef: {
        orgId: org.id,
        source: "invoice",
        sourceRef: invoice.id,
      },
    },
    select: { id: true },
  })
  if (before) continue
  await prisma.$transaction((tx) =>
    postInvoiceIssued(tx, {
      orgId: org.id,
      invoiceId: invoice.id,
      invoiceNumber: invoice.number,
      issueDate: invoice.issueDate,
      amount: invoice.amount.toString(),
      postedBy: "backfill",
    }),
  )
  posted++
}

const totals = await prisma.journalLine.aggregate({
  where: { entry: { orgId: org.id } },
  _sum: { debit: true, credit: true },
})

console.log(
  JSON.stringify(
    {
      invoices: invoices.length,
      posted,
      debit: totals._sum.debit?.toString(),
      credit: totals._sum.credit?.toString(),
    },
    null,
    1,
  ),
)
await prisma.$disconnect()
