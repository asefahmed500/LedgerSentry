import type { Prisma } from "@/generated/client"

import { prisma } from "@/lib/db"

export class AccountingError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message)
    this.name = "AccountingError"
  }
}

type Db = Prisma.TransactionClient

export interface JournalLineInput {
  accountId: string
  debit?: number | string
  credit?: number | string
  description?: string
}

export interface PostJournalInput {
  orgId: string
  date: Date
  memo: string
  lines: JournalLineInput[]
  source?: string
  sourceRef?: string
  postedBy?: string | null
  reversalOfId?: string
}

/** Integer cents avoid floating-point drift in balance checks. */
export function toCents(value: number | string | null | undefined): number {
  if (value === null || value === undefined || value === "") return 0
  const n = typeof value === "number" ? value : Number(value)
  if (!Number.isFinite(n)) throw new AccountingError("Amount must be a number")
  const cents = Math.round(n * 100)
  if (Math.abs(n * 100 - cents) > 0.001) {
    throw new AccountingError("Amounts support at most two decimal places")
  }
  return cents
}

export function centsToString(cents: number): string {
  return (cents / 100).toFixed(2)
}

export function formatCents(cents: number): string {
  return new Intl.NumberFormat("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(cents / 100)
}

/**
 * Posts an immutable, balanced double-entry journal.
 * Rules: at least two lines, each line exactly one of debit/credit, debits ==
 * credits, accounts belong to the same org, and the date is not in closed books.
 */
export async function postJournalEntry(
  input: PostJournalInput,
  client: Db = prisma,
) {
  const memo = input.memo.trim()
  if (!memo) throw new AccountingError("A memo is required")
  if (input.lines.length < 2) {
    throw new AccountingError("A journal entry needs at least two lines")
  }
  if (Number.isNaN(input.date.getTime())) {
    throw new AccountingError("A valid entry date is required")
  }

  const org = await client.organization.findUnique({
    where: { id: input.orgId },
    select: { booksLockedThrough: true },
  })
  if (!org) throw new AccountingError("Workspace not found", 404)
  if (org.booksLockedThrough && input.date <= org.booksLockedThrough) {
    throw new AccountingError(
      `The books are closed through ${org.booksLockedThrough.toISOString().slice(0, 10)}. Post a reversal in the open period instead.`,
      409,
    )
  }

  const source = input.source ?? "manual"
  const sourceRef = input.sourceRef ?? null
  if (sourceRef) {
    const existing = await client.journalEntry.findUnique({
      where: { orgId_source_sourceRef: { orgId: input.orgId, source, sourceRef } },
      include: { lines: true },
    })
    if (existing) return existing
  }

  const accountIds = [...new Set(input.lines.map((line) => line.accountId))]
  const accounts = await client.account.findMany({
    where: { orgId: input.orgId, id: { in: accountIds } },
    select: { id: true, archived: true },
  })
  if (accounts.length !== accountIds.length) {
    throw new AccountingError("One or more accounts do not belong to this workspace", 404)
  }
  if (accounts.some((account) => account.archived)) {
    throw new AccountingError("An archived account cannot receive new lines")
  }

  let totalDebit = 0
  let totalCredit = 0
  const lines = input.lines.map((line, index) => {
    const debit = toCents(line.debit)
    const credit = toCents(line.credit)
    if (debit < 0 || credit < 0) {
      throw new AccountingError("Debit and credit amounts cannot be negative")
    }
    if ((debit > 0) === (credit > 0)) {
      throw new AccountingError(
        `Line ${index + 1} must have exactly one of debit or credit`,
      )
    }
    totalDebit += debit
    totalCredit += credit
    return {
      accountId: line.accountId,
      debit: centsToString(debit),
      credit: centsToString(credit),
      description: line.description?.trim() || null,
    }
  })

  if (totalDebit !== totalCredit) {
    throw new AccountingError(
      `Entry is unbalanced: debits ${formatCents(totalDebit)} ≠ credits ${formatCents(totalCredit)}`,
    )
  }
  if (totalDebit === 0) throw new AccountingError("Entry has no amount")

  try {
    return await client.journalEntry.create({
      data: {
        orgId: input.orgId,
        date: input.date,
        memo,
        source,
        sourceRef,
        postedBy: input.postedBy ?? null,
        reversalOfId: input.reversalOfId ?? null,
        lines: { create: lines },
      },
      include: { lines: true },
    })
  } catch (error) {
    // A concurrent request posted the same business event first: return it.
    if (
      error instanceof Object &&
      "code" in error &&
      (error as { code?: string }).code === "P2002" &&
      sourceRef
    ) {
      const existing = await client.journalEntry.findUnique({
        where: { orgId_source_sourceRef: { orgId: input.orgId, source, sourceRef } },
        include: { lines: true },
      })
      if (existing) return existing
    }
    throw error
  }
}

/**
 * Reverses a posted entry in the current open period. The original stays in the
 * ledger marked "reversed"; the two entries net to zero.
 */
export async function reverseJournalEntry(
  input: { orgId: string; entryId: string; postedBy?: string | null; date?: Date },
  client: Db = prisma,
) {
  const entry = await client.journalEntry.findFirst({
    where: { id: input.entryId, orgId: input.orgId },
    include: { lines: true, reversedBy: true },
  })
  if (!entry) throw new AccountingError("Journal entry not found", 404)
  if (entry.status === "reversed" || entry.reversedBy) {
    throw new AccountingError("This entry was already reversed", 409)
  }

  const reversal = await postJournalEntry(
    {
      orgId: input.orgId,
      date: input.date ?? new Date(),
      memo: `Reversal of: ${entry.memo}`,
      source: "reversal",
      sourceRef: entry.id,
      postedBy: input.postedBy ?? null,
      reversalOfId: entry.id,
      lines: entry.lines.map((line) => ({
        accountId: line.accountId,
        debit: line.credit.toString(),
        credit: line.debit.toString(),
        description: `Reversal of ${line.description ?? entry.memo}`,
      })),
    },
    client,
  )

  await client.journalEntry.update({
    where: { id: entry.id },
    data: { status: "reversed" },
  })

  return reversal
}

export async function accountByCode(
  client: Db,
  orgId: string,
  code: string,
) {
  const account = await client.account.findUnique({
    where: { orgId_code: { orgId, code } },
  })
  if (!account) {
    throw new AccountingError(
      `Required ledger account ${code} is missing. Seed the chart of accounts.`,
      422,
    )
  }
  return account
}

export interface TrialBalanceRow {
  accountId: string
  code: string
  name: string
  type: string
  normalBalance: string
  debitCents: number
  creditCents: number
  balanceCents: number
}

export async function trialBalance(orgId: string, from: Date, to: Date) {
  const [accounts, sums] = await Promise.all([
    prisma.account.findMany({
      where: { orgId, archived: false },
      orderBy: { code: "asc" },
    }),
    prisma.journalLine.groupBy({
      by: ["accountId"],
      where: { entry: { orgId, date: { gte: from, lte: to } } },
      _sum: { debit: true, credit: true },
    }),
  ])

  const sumById = new Map(sums.map((row) => [row.accountId, row._sum]))
  const rows: TrialBalanceRow[] = accounts.map((account) => {
    const sumsForAccount = sumById.get(account.id)
    const debitCents = Math.round(Number(sumsForAccount?.debit ?? 0) * 100)
    const creditCents = Math.round(Number(sumsForAccount?.credit ?? 0) * 100)
    return {
      accountId: account.id,
      code: account.code,
      name: account.name,
      type: account.type,
      normalBalance: account.normalBalance,
      debitCents,
      creditCents,
      balanceCents:
        account.normalBalance === "debit"
          ? debitCents - creditCents
          : creditCents - debitCents,
    }
  })

  const totalDebitCents = rows.reduce((sum, row) => sum + row.debitCents, 0)
  const totalCreditCents = rows.reduce((sum, row) => sum + row.creditCents, 0)

  return {
    rows,
    totalDebitCents,
    totalCreditCents,
    balanced: totalDebitCents === totalCreditCents,
    from,
    to,
  }
}

export async function profitAndLoss(orgId: string, from: Date, to: Date) {
  const tb = await trialBalance(orgId, from, to)
  const income = tb.rows.filter((row) => row.type === "income")
  const expenses = tb.rows.filter((row) => row.type === "expense")
  const incomeCents = income.reduce((sum, row) => sum + row.balanceCents, 0)
  const expenseCents = expenses.reduce((sum, row) => sum + row.balanceCents, 0)
  return {
    income,
    expenses,
    incomeCents,
    expenseCents,
    netProfitCents: incomeCents - expenseCents,
    from,
    to,
  }
}

export async function balanceSheet(orgId: string, from: Date, to: Date) {
  const tb = await trialBalance(orgId, from, to)
  const pl = await profitAndLoss(orgId, from, to)
  const assets = tb.rows.filter((row) => row.type === "asset")
  const liabilities = tb.rows.filter((row) => row.type === "liability")
  const equity = tb.rows.filter((row) => row.type === "equity")
  const assetCents = assets.reduce((sum, row) => sum + row.balanceCents, 0)
  const liabilityCents = liabilities.reduce((sum, row) => sum + row.balanceCents, 0)
  const equityCents = equity.reduce((sum, row) => sum + row.balanceCents, 0)
  return {
    assets,
    liabilities,
    equity,
    assetCents,
    liabilityCents,
    equityCents,
    retainedEarningsCents: pl.netProfitCents,
    balanced: assetCents === liabilityCents + equityCents + pl.netProfitCents,
    from,
    to,
  }
}

export async function accountLedger(
  orgId: string,
  accountId: string,
  from: Date,
  to: Date,
) {
  const account = await prisma.account.findFirst({
    where: { id: accountId, orgId },
  })
  if (!account) throw new AccountingError("Account not found", 404)

  const lines = await prisma.journalLine.findMany({
    where: {
      accountId,
      entry: { orgId, date: { gte: from, lte: to } },
    },
    include: { entry: { select: { id: true, date: true, memo: true, source: true } } },
    orderBy: [{ entry: { date: "asc" } }, { id: "asc" }],
  })

  let runningCents = 0
  const rows = lines.map((line) => {
    const debitCents = Math.round(Number(line.debit) * 100)
    const creditCents = Math.round(Number(line.credit) * 100)
    runningCents +=
      account.normalBalance === "debit"
        ? debitCents - creditCents
        : creditCents - debitCents
    return {
      id: line.id,
      date: line.entry.date,
      memo: line.description || line.entry.memo,
      source: line.entry.source,
      entryId: line.entry.id,
      debitCents,
      creditCents,
      runningCents,
    }
  })

  return { account, rows, closingCents: runningCents }
}
