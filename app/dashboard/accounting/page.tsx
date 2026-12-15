export const dynamic = "force-dynamic"

import Link from "next/link"
import {
  BookOpenIcon,
  LandmarkIcon,
  LineChartIcon,
  SettingsIcon,
  WalletIcon,
} from "lucide-react"

import { prisma } from "@/lib/db"
import { requireOrg } from "@/lib/org"
import {
  balanceSheet,
  formatCents,
  profitAndLoss,
  trialBalance,
} from "@/lib/accounting/ledger"
import { formatDate } from "@/components/dashboard/format"
import { PageHeader } from "@/components/dashboard/page-header"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Table,
  TableBody,
  TableCell,
  TableRow,
} from "@/components/ui/table"

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <Card size="sm">
      <CardHeader>
        <CardDescription>{label}</CardDescription>
        <CardTitle className="text-2xl tabular-nums">{value}</CardTitle>
        {hint ? <CardDescription>{hint}</CardDescription> : null}
      </CardHeader>
    </Card>
  )
}

export default async function AccountingOverviewPage() {
  const { org, role } = await requireOrg()
  const now = new Date()
  const from = new Date(now.getFullYear(), 0, 1)
  const to = new Date(now.getFullYear(), 11, 31, 23, 59, 59, 999)

  const [tb, pl, bs, recent, accountCount] = await Promise.all([
    trialBalance(org.id, from, to),
    profitAndLoss(org.id, from, to),
    balanceSheet(org.id, from, to),
    prisma.journalEntry.findMany({
      where: { orgId: org.id },
      include: { lines: true },
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      take: 6,
    }),
    prisma.account.count({ where: { orgId: org.id, archived: false } }),
  ])

  const receivable =
    tb.rows.find((row) => row.code === "1100")?.balanceCents ?? 0
  const liquid =
    (tb.rows.find((row) => row.code === "1000")?.balanceCents ?? 0) +
    (tb.rows.find((row) => row.code === "1010")?.balanceCents ?? 0)

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Accounting"
        description={`The books of ${org.name} for ${now.getFullYear()} · your role: ${role}`}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button render={<Link href="/dashboard/accounting/journal" />}>
              <BookOpenIcon data-icon="inline-start" />
              Journal
            </Button>
            <Button variant="outline" render={<Link href="/dashboard/accounting/reports" />}>
              <LineChartIcon data-icon="inline-start" />
              Reports
            </Button>
          </div>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat
          label="Net profit (year)"
          value={formatCents(pl.netProfitCents)}
          hint={`${formatCents(pl.incomeCents)} income − ${formatCents(pl.expenseCents)} expenses`}
        />
        <Stat label="Accounts receivable" value={formatCents(receivable)} hint="Outstanding customer bills" />
        <Stat label="Cash & bank" value={formatCents(liquid)} hint="Liquid funds on the books" />
        <Stat
          label="Trial balance"
          value={tb.balanced ? "Balanced" : "Out of balance"}
          hint={`Dr ${formatCents(tb.totalDebitCents)} · Cr ${formatCents(tb.totalCreditCents)}`}
        />
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Balance sheet position</CardTitle>
            <CardDescription>
              As of {formatDate(to)} · {bs.balanced ? "assets = liabilities + equity" : "does not balance"}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableBody>
                <TableRow>
                  <TableCell>Assets</TableCell>
                  <TableCell className="text-right tabular-nums">{formatCents(bs.assetCents)}</TableCell>
                </TableRow>
                <TableRow>
                  <TableCell>Liabilities</TableCell>
                  <TableCell className="text-right tabular-nums">{formatCents(bs.liabilityCents)}</TableCell>
                </TableRow>
                <TableRow>
                  <TableCell>Equity</TableCell>
                  <TableCell className="text-right tabular-nums">{formatCents(bs.equityCents)}</TableCell>
                </TableRow>
                <TableRow>
                  <TableCell>Retained earnings (current year)</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatCents(bs.retainedEarningsCents)}
                  </TableCell>
                </TableRow>
                <TableRow>
                  <TableCell className="font-medium">Liabilities + equity</TableCell>
                  <TableCell className="text-right font-medium tabular-nums">
                    {formatCents(bs.liabilityCents + bs.equityCents + bs.retainedEarningsCents)}
                  </TableCell>
                </TableRow>
              </TableBody>
            </Table>
            <div className="mt-3 flex items-center gap-2 text-xs text-muted-foreground">
              <Badge variant={bs.balanced ? "secondary" : "destructive"}>
                {bs.balanced ? "balanced" : "unbalanced"}
              </Badge>
              {org.booksLockedThrough ? (
                <span>
                  Books closed through {formatDate(org.booksLockedThrough)}
                </span>
              ) : (
                <span>Books are open</span>
              )}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Recent entries</CardTitle>
            <CardDescription>Latest vouchers posted to the ledger.</CardDescription>
          </CardHeader>
          <CardContent>
            {recent.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No entries yet. Post one from the journal.
              </p>
            ) : (
              <div className="flex flex-col divide-y">
                {recent.map((entry) => (
                  <div key={entry.id} className="flex items-center gap-2 py-2 text-sm">
                    <span className="font-mono text-xs text-muted-foreground">
                      {formatDate(entry.date)}
                    </span>
                    <span className="min-w-0 flex-1 truncate">{entry.memo}</span>
                    <Badge variant="outline">{entry.source}</Badge>
                    <span className="font-mono text-xs tabular-nums">
                      {formatCents(
                        entry.lines.reduce(
                          (sum, line) => sum + Math.round(Number(line.debit) * 100),
                          0,
                        ),
                      )}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Books setup</CardTitle>
          <CardDescription>
            {accountCount} active ledger accounts · {tb.rows.length} in this year&apos;s trial balance
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <Button variant="outline" render={<Link href="/dashboard/accounting/accounts" />}>
            <WalletIcon data-icon="inline-start" />
            Chart of accounts
          </Button>
          <Button variant="outline" render={<Link href="/dashboard/accounting/journal" />}>
            <LandmarkIcon data-icon="inline-start" />
            Post an entry
          </Button>
          <Button variant="outline" render={<Link href="/dashboard/accounting/reports" />}>
            <LineChartIcon data-icon="inline-start" />
            Trial balance, P&amp;L, balance sheet
          </Button>
          <Button variant="outline" render={<Link href="/dashboard/settings" />}>
            <SettingsIcon data-icon="inline-start" />
            Team &amp; books lock
          </Button>
        </CardContent>
      </Card>
    </div>
  )
}
