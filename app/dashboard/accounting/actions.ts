"use server"

import { revalidatePath } from "next/cache"
import { Prisma } from "@/generated/client"

import { can, getOrgContext } from "@/lib/org"
import { prisma } from "@/lib/db"
import {
  AccountingError,
  postJournalEntry,
  reverseJournalEntry,
  trialBalance,
} from "@/lib/accounting/ledger"
import { ACCOUNT_TYPES, normalBalanceFor } from "@/lib/accounting/accounts"

export type AccountingActionState =
  | { ok: true; message: string }
  | { ok: false; error: string }

async function authorize(capability: "write_books" | "manage_org") {
  const context = await getOrgContext()
  if (!context) return { ok: false as const, error: "Sign in to manage the books." }
  if (!can(context.role, capability)) {
    return { ok: false as const, error: `Your role (${context.role}) cannot change the books.` }
  }
  return { ok: true as const, context }
}

function accountingError(error: unknown): AccountingActionState | null {
  if (error instanceof AccountingError) return { ok: false, error: error.message }
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
    return { ok: false, error: "That code is already used by another account." }
  }
  return null
}

function revalidateBooks() {
  revalidatePath("/dashboard/accounting")
  revalidatePath("/dashboard/accounting/journal")
  revalidatePath("/dashboard/accounting/accounts")
  revalidatePath("/dashboard/accounting/reports")
  revalidatePath("/dashboard")
}

export interface JournalLineForm {
  accountId: string
  debit: string
  credit: string
  description?: string
}

export async function createJournalEntry(input: {
  date: string
  memo: string
  lines: JournalLineForm[]
}): Promise<AccountingActionState> {
  const auth = await authorize("write_books")
  if (!auth.ok) return { ok: false, error: auth.error }

  const date = new Date(input.date)
  if (Number.isNaN(date.getTime())) return { ok: false, error: "Choose a valid date." }
  if (!input.memo.trim()) return { ok: false, error: "A memo is required." }
  const lines = input.lines.filter(
    (line) => line.accountId && (Number(line.debit) > 0 || Number(line.credit) > 0),
  )
  if (lines.length < 2) {
    return { ok: false, error: "Enter at least two lines with an account and an amount." }
  }

  try {
    const entry = await prisma.$transaction((tx) =>
      postJournalEntry(
        {
          orgId: auth.context.org.id,
          date,
          memo: input.memo,
          postedBy: auth.context.user.email,
          lines: lines.map((line) => ({
            accountId: line.accountId,
            debit: line.debit || 0,
            credit: line.credit || 0,
            description: line.description,
          })),
        },
        tx,
      ),
    )
    revalidateBooks()
    return {
      ok: true,
      message: `Entry posted: ${entry.memo} (${entry.lines.length} lines).`,
    }
  } catch (error) {
    const known = accountingError(error)
    if (known) return known
    throw error
  }
}

export async function reverseEntry(id: string): Promise<AccountingActionState> {
  const auth = await authorize("write_books")
  if (!auth.ok) return { ok: false, error: auth.error }

  try {
    const reversal = await prisma.$transaction((tx) =>
      reverseJournalEntry(
        {
          orgId: auth.context.org.id,
          entryId: id,
          postedBy: auth.context.user.email,
        },
        tx,
      ),
    )
    revalidateBooks()
    return { ok: true, message: `Reversed by entry ${reversal.id.slice(-6)}.` }
  } catch (error) {
    const known = accountingError(error)
    if (known) return known
    throw error
  }
}

export async function createAccount(input: {
  code: string
  name: string
  type: string
}): Promise<AccountingActionState> {
  const auth = await authorize("write_books")
  if (!auth.ok) return { ok: false, error: auth.error }

  const code = input.code.trim()
  const name = input.name.trim()
  if (!/^[0-9][0-9A-Za-z-]{2,11}$/.test(code)) {
    return { ok: false, error: "Code must be 3-12 characters, starting with a digit." }
  }
  if (!name || name.length > 120) {
    return { ok: false, error: "Name is required (max 120 characters)." }
  }
  if (!(ACCOUNT_TYPES as readonly string[]).includes(input.type)) {
    return { ok: false, error: "Choose a valid account type." }
  }

  try {
    await prisma.account.create({
      data: {
        orgId: auth.context.org.id,
        code,
        name,
        type: input.type,
        normalBalance: normalBalanceFor(input.type),
      },
    })
    revalidateBooks()
    return { ok: true, message: `Account ${code} · ${name} created.` }
  } catch (error) {
    const known = accountingError(error)
    if (known) return known
    throw error
  }
}

export async function setAccountArchived(
  id: string,
  archived: boolean,
): Promise<AccountingActionState> {
  const auth = await authorize("write_books")
  if (!auth.ok) return { ok: false, error: auth.error }

  const account = await prisma.account.findFirst({
    where: { id, orgId: auth.context.org.id },
  })
  if (!account) return { ok: false, error: "Account not found." }

  if (archived) {
    // A ledger with a balance must not disappear from the statements.
    const now = new Date()
    const from = new Date(0)
    const tb = await trialBalance(auth.context.org.id, from, now)
    const row = tb.rows.find((r) => r.accountId === id)
    if (row && row.balanceCents !== 0) {
      return {
        ok: false,
        error: `Cannot archive ${account.code}: its balance is not zero.`,
      }
    }
  }

  await prisma.account.update({ where: { id }, data: { archived } })
  revalidateBooks()
  return {
    ok: true,
    message: `${account.code} · ${account.name} ${archived ? "archived" : "restored"}.`,
  }
}
