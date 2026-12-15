export const dynamic = "force-dynamic"

import { prisma } from "@/lib/db"
import { can, requireOrg } from "@/lib/org"
import { PageHeader } from "@/components/dashboard/page-header"
import {
  JournalWorkspace,
  type JournalEntryRow,
} from "@/components/dashboard/accounting/journal-workspace"

export default async function JournalPage() {
  const { org, role } = await requireOrg()
  const [entries, accounts] = await Promise.all([
    prisma.journalEntry.findMany({
      where: { orgId: org.id },
      include: {
        lines: { include: { account: true } },
        reversalOf: { select: { id: true } },
        reversedBy: { select: { id: true } },
      },
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      take: 100,
    }),
    prisma.account.findMany({
      where: { orgId: org.id, archived: false },
      orderBy: { code: "asc" },
      select: { id: true, code: true, name: true, type: true },
    }),
  ])

  const rows: JournalEntryRow[] = entries.map((entry) => ({
    id: entry.id,
    date: entry.date.toISOString(),
    memo: entry.memo,
    source: entry.source,
    status: entry.status,
    postedBy: entry.postedBy,
    reversalOfId: entry.reversalOf?.id ?? null,
    reversedById: entry.reversedBy?.id ?? null,
    totalCents: entry.lines.reduce(
      (sum, line) => sum + Math.round(Number(line.debit) * 100),
      0,
    ),
    lines: entry.lines.map((line) => ({
      id: line.id,
      accountCode: line.account.code,
      accountName: line.account.name,
      debitCents: Math.round(Number(line.debit) * 100),
      creditCents: Math.round(Number(line.credit) * 100),
      description: line.description,
    })),
  }))

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Journal"
        description="Every double-entry voucher in this workspace. Entries are immutable; corrections are reversals."
      />
      <JournalWorkspace
        rows={rows}
        accounts={accounts}
        canWrite={can(role, "write_books")}
      />
    </div>
  )
}
