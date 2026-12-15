import "dotenv/config"

import assert from "node:assert/strict"

import { PrismaPg } from "@prisma/adapter-pg"
import { PrismaClient } from "../../generated/client"

import { seedChartOfAccounts } from "../../lib/accounting/accounts"
import {
  AccountingError,
  accountByCode,
  balanceSheet,
  postJournalEntry,
  profitAndLoss,
  reverseJournalEntry,
  trialBalance,
} from "../../lib/accounting/ledger"
import { can } from "../../lib/org"
import {
  isSameVendor,
  learnVendorAlias,
  loadVendorAliasIndex,
} from "../../lib/vendor-alias"

/**
 * Business-logic checks that do not need a browser: double-entry invariants,
 * tenant isolation, reporting math, role matrix and alias resolution.
 * Run with `npm run test:unit`.
 */
const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
})

let passed = 0
function ok(name: string) {
  passed++
  console.log(`  ✓ ${name}`)
}

async function expectAccountingError(fn: () => Promise<unknown>, pattern: RegExp) {
  try {
    await fn()
  } catch (error) {
    assert.ok(error instanceof AccountingError, `expected AccountingError, got ${String(error)}`)
    assert.match(error.message, pattern)
    ok(`rejects: ${error.message.slice(0, 70)}`)
    return
  }
  assert.fail(`expected a rejection matching ${pattern}`)
}

const stamp = Date.now()
const org = await prisma.organization.create({
  data: { name: "Unit Books", slug: `unit-books-${stamp}` },
})
await prisma.$transaction((tx) => seedChartOfAccounts(tx, org.id))

const cash = await accountByCode(prisma, org.id, "1000")
const revenue = await accountByCode(prisma, org.id, "4000")
const rent = await accountByCode(prisma, org.id, "5100")

const entry = await prisma.$transaction((tx) =>
  postJournalEntry(
    {
      orgId: org.id,
      date: new Date("2026-01-10"),
      memo: "Consulting sale",
      lines: [
        { accountId: cash.id, debit: "1200.50" },
        { accountId: revenue.id, credit: "1200.50" },
      ],
    },
    tx,
  ),
)
assert.equal(entry.lines.length, 2)
ok("a balanced entry posts with both lines")

const tb = await trialBalance(org.id, new Date(0), new Date("2030-01-01"))
assert.equal(tb.balanced, true)
assert.equal(tb.totalDebitCents, tb.totalCreditCents)
ok("trial balance totals are equal")

const pl = await profitAndLoss(org.id, new Date(0), new Date("2030-01-01"))
assert.equal(pl.incomeCents, 120_050)
assert.equal(pl.netProfitCents, 120_050)
ok("profit & loss reports the posted income")

const bs = await balanceSheet(org.id, new Date(0), new Date("2030-01-01"))
assert.equal(bs.balanced, true)
assert.equal(bs.assetCents, 120_050)
assert.equal(bs.liabilityCents + bs.equityCents + bs.retainedEarningsCents, 120_050)
ok("balance sheet balances (assets = liabilities + equity + earnings)")

await expectAccountingError(
  () =>
    postJournalEntry({
      orgId: org.id,
      date: new Date("2026-01-11"),
      memo: "Unbalanced",
      lines: [
        { accountId: cash.id, debit: 100 },
        { accountId: revenue.id, credit: 90 },
      ],
    }),
  /unbalanced/i,
)

await expectAccountingError(
  () =>
    postJournalEntry({
      orgId: org.id,
      date: new Date("2026-01-11"),
      memo: "Both sides on one line",
      lines: [
        { accountId: cash.id, debit: 100, credit: 100 },
        { accountId: revenue.id, credit: 100 },
      ],
    }),
  /exactly one/i,
)

await expectAccountingError(
  () =>
    postJournalEntry({
      orgId: org.id,
      date: new Date("2026-01-11"),
      memo: "Single line",
      lines: [{ accountId: cash.id, debit: 100 }],
    }),
  /at least two/i,
)

await expectAccountingError(
  () =>
    postJournalEntry({
      orgId: org.id,
      date: new Date("2026-01-11"),
      memo: "Too precise",
      lines: [
        { accountId: cash.id, debit: "10.001" },
        { accountId: revenue.id, credit: "10.001" },
      ],
    }),
  /two decimal/i,
)

await expectAccountingError(
  () =>
    postJournalEntry({
      orgId: org.id,
      date: new Date("2026-01-11"),
      memo: "Negative",
      lines: [
        { accountId: cash.id, debit: -100 },
        { accountId: revenue.id, credit: -100 },
      ],
    }),
  /negative/i,
)

const archived = await prisma.account.update({
  where: { id: rent.id },
  data: { archived: true },
})
await expectAccountingError(
  () =>
    postJournalEntry({
      orgId: org.id,
      date: new Date("2026-01-11"),
      memo: "Archived account",
      lines: [
        { accountId: archived.id, debit: 100 },
        { accountId: revenue.id, credit: 100 },
      ],
    }),
  /archived/i,
)
await prisma.account.update({ where: { id: rent.id }, data: { archived: false } })

await prisma.organization.update({
  where: { id: org.id },
  data: { booksLockedThrough: new Date("2026-12-31") },
})
await expectAccountingError(
  () =>
    postJournalEntry({
      orgId: org.id,
      date: new Date("2026-06-01"),
      memo: "Into a closed period",
      lines: [
        { accountId: cash.id, debit: 100 },
        { accountId: revenue.id, credit: 100 },
      ],
    }),
  /closed/i,
)
await prisma.organization.update({
  where: { id: org.id },
  data: { booksLockedThrough: null },
})

const once = await postJournalEntry({
  orgId: org.id,
  date: new Date("2026-02-01"),
  memo: "Idempotent business event",
  source: "unit-test",
  sourceRef: "same-event",
  lines: [
    { accountId: cash.id, debit: 50 },
    { accountId: revenue.id, credit: 50 },
  ],
})
const twice = await postJournalEntry({
  orgId: org.id,
  date: new Date("2026-02-01"),
  memo: "Idempotent business event",
  source: "unit-test",
  sourceRef: "same-event",
  lines: [
    { accountId: cash.id, debit: 50 },
    { accountId: revenue.id, credit: 50 },
  ],
})
assert.equal(once.id, twice.id)
ok("the same business event never posts twice")

const otherOrg = await prisma.organization.create({
  data: { name: "Other Books", slug: `other-books-${stamp}` },
})
await expectAccountingError(
  () =>
    postJournalEntry({
      orgId: otherOrg.id,
      date: new Date("2026-01-11"),
      memo: "Cross-tenant account",
      lines: [
        { accountId: cash.id, debit: 100 },
        { accountId: revenue.id, credit: 100 },
      ],
    }),
  /do not belong/i,
)

const reversal = await prisma.$transaction((tx) =>
  reverseJournalEntry(
    { orgId: org.id, entryId: entry.id, date: new Date("2026-03-01") },
    tx,
  ),
)
assert.equal(reversal.reversalOfId, entry.id)
const tbAfter = await trialBalance(org.id, new Date(0), new Date("2030-01-01"))
const cashRow = tbAfter.rows.find((row) => row.code === "1000")!
assert.equal(cashRow.balanceCents, 5_000)
ok("a reversal nets the original entry to zero (plus the later entry)")

await expectAccountingError(
  () => reverseJournalEntry({ orgId: org.id, entryId: entry.id }),
  /already reversed/i,
)

const alias = await learnVendorAlias({
  orgId: org.id,
  alias: "ABC Trading",
  vendor: "ABC Traders Ltd",
})
assert.ok(alias)
const aliasIndex = await loadVendorAliasIndex(org.id)
assert.equal(isSameVendor(aliasIndex, "ABC Trading", "ABC Traders Ltd"), true)
assert.equal(isSameVendor(aliasIndex, "ABC Trading", "XYZ Corp"), false)
ok("vendor aliases resolve a confirmed identity and nothing else")

assert.equal(can("owner", "manage_members"), true)
assert.equal(can("admin", "manage_members"), true)
assert.equal(can("accountant", "write_books"), true)
assert.equal(can("accountant", "manage_members"), false)
assert.equal(can("viewer", "write_books"), false)
assert.equal(can("viewer", "read"), true)
assert.equal(can("nonsense", "read"), false)
ok("role capability matrix is enforced as designed")

// Accounts with journal lines are protected by RESTRICT, so offboarding a
// tenant removes its ledger in dependency order first.
await prisma.journalLine.deleteMany({ where: { entry: { orgId: org.id } } })
await prisma.journalEntry.deleteMany({ where: { orgId: org.id } })
await prisma.organization.delete({ where: { id: org.id } })
await prisma.organization.delete({ where: { id: otherOrg.id } })
await prisma.$disconnect()

console.log(`\n${passed} unit checks passed`)
