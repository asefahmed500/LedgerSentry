import type { Prisma } from "@/generated/client"

import { accountByCode, postJournalEntry, toCents } from "@/lib/accounting/ledger"

type Db = Prisma.TransactionClient

/**
 * Business event: a sales invoice was issued.
 * Dr Accounts Receivable / Cr Sales Revenue.
 */
export async function postInvoiceIssued(
  client: Db,
  input: {
    orgId: string
    invoiceId: string
    invoiceNumber: string
    issueDate: Date
    amount: number | string
    postedBy?: string | null
  },
) {
  if (toCents(input.amount) <= 0) return null
  const [receivable, revenue] = await Promise.all([
    accountByCode(client, input.orgId, "1100"),
    accountByCode(client, input.orgId, "4000"),
  ])
  return postJournalEntry(
    {
      orgId: input.orgId,
      date: input.issueDate,
      memo: `Sales invoice ${input.invoiceNumber}`,
      source: "invoice",
      sourceRef: input.invoiceId,
      postedBy: input.postedBy ?? null,
      lines: [
        {
          accountId: receivable.id,
          debit: input.amount,
          description: `Receivable from ${input.invoiceNumber}`,
        },
        {
          accountId: revenue.id,
          credit: input.amount,
          description: `Revenue from ${input.invoiceNumber}`,
        },
      ],
    },
    client,
  )
}

/**
 * Business event: a human approved a matched payment.
 * Dr Cash/Bank / Cr Accounts Receivable.
 */
export async function postPaymentReceived(
  client: Db,
  input: {
    orgId: string
    matchId: string
    invoiceNumber: string
    amount: number | string
    date: Date
    reference: string
    channel?: string
    postedBy?: string | null
  },
) {
  if (toCents(input.amount) <= 0) return null
  const cashCode = input.channel === "bank" ? "1010" : "1000"
  const [cash, receivable] = await Promise.all([
    accountByCode(client, input.orgId, cashCode),
    accountByCode(client, input.orgId, "1100"),
  ])
  return postJournalEntry(
    {
      orgId: input.orgId,
      date: input.date,
      memo: `Payment ${input.reference} for ${input.invoiceNumber}`,
      source: "payment",
      sourceRef: input.matchId,
      postedBy: input.postedBy ?? null,
      lines: [
        {
          accountId: cash.id,
          debit: input.amount,
          description: `Received ${input.reference}`,
        },
        {
          accountId: receivable.id,
          credit: input.amount,
          description: `Settled ${input.invoiceNumber}`,
        },
      ],
    },
    client,
  )
}
