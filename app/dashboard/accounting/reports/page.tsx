export const dynamic = "force-dynamic"

import { prisma } from "@/lib/db"
import { requireOrg } from "@/lib/org"
import {
  accountLedger,
  balanceSheet,
  formatCents,
  profitAndLoss,
  trialBalance,
} from "@/lib/accounting/ledger"
import { formatDate } from "@/components/dashboard/format"
import { PageHeader } from "@/components/dashboard/page-header"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"

function parseDate(value: unknown, fallback: Date): Date {
  if (typeof value !== "string") return fallback
  const date = new Date(`${value}T00:00:00.000Z`)
  return Number.isNaN(date.getTime()) ? fallback : date
}

function iso(date: Date): string {
  return date.toISOString().slice(0, 10)
}

function Money({ cents }: { cents: number }) {
  return <span className="tabular-nums">{cents ? formatCents(cents) : "—"}</span>
}

export default async function FinancialReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string; account?: string }>
}) {
  const { org } = await requireOrg()
  const params = await searchParams

  const now = new Date()
  const from = parseDate(params.from, new Date(Date.UTC(now.getUTCFullYear(), 0, 1)))
  const to = parseDate(params.to, new Date(Date.UTC(now.getUTCFullYear(), 11, 31, 23, 59, 59)))

  const [tb, pl, bs, accounts] = await Promise.all([
    trialBalance(org.id, from, to),
    profitAndLoss(org.id, from, to),
    balanceSheet(org.id, from, to),
    prisma.account.findMany({
      where: { orgId: org.id, archived: false },
      orderBy: { code: "asc" },
      select: { id: true, code: true, name: true },
    }),
  ])

  const selectedAccountId =
    params.account && accounts.some((account) => account.id === params.account)
      ? params.account
      : accounts[0]?.id
  const ledger = selectedAccountId
    ? await accountLedger(org.id, selectedAccountId, from, to)
    : null

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Financial reports"
        description={`Statements for ${org.name}, ${formatDate(from)} → ${formatDate(to)}.`}
      />

      <form className="flex flex-wrap items-end gap-2">
        <Field>
          <FieldLabel htmlFor="from">From</FieldLabel>
          <Input id="from" name="from" type="date" defaultValue={iso(from)} />
        </Field>
        <Field>
          <FieldLabel htmlFor="to">To</FieldLabel>
          <Input id="to" name="to" type="date" defaultValue={iso(to)} />
        </Field>
        {selectedAccountId ? (
          <input type="hidden" name="account" value={selectedAccountId} />
        ) : null}
        <Button type="submit" variant="outline">
          Apply period
        </Button>
      </form>

      <section className="flex flex-col gap-3">
        <div className="flex items-center gap-2">
          <h2 className="text-lg font-semibold">Trial balance</h2>
          <Badge variant={tb.balanced ? "secondary" : "destructive"}>
            {tb.balanced ? "balanced" : "out of balance"}
          </Badge>
        </div>
        <div className="overflow-x-auto border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Code</TableHead>
                <TableHead>Account</TableHead>
                <TableHead>Group</TableHead>
                <TableHead className="text-right">Debit</TableHead>
                <TableHead className="text-right">Credit</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {tb.rows.map((row) => (
                <TableRow key={row.accountId}>
                  <TableCell className="font-mono text-xs">{row.code}</TableCell>
                  <TableCell>{row.name}</TableCell>
                  <TableCell className="text-muted-foreground">{row.type}</TableCell>
                  <TableCell className="text-right">
                    <Money cents={row.debitCents} />
                  </TableCell>
                  <TableCell className="text-right">
                    <Money cents={row.creditCents} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
            <TableFooter>
              <TableRow>
                <TableCell colSpan={3}>Totals</TableCell>
                <TableCell className="text-right tabular-nums">
                  {formatCents(tb.totalDebitCents)}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {formatCents(tb.totalCreditCents)}
                </TableCell>
              </TableRow>
            </TableFooter>
          </Table>
        </div>
      </section>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">Profit &amp; loss</h2>
          <div className="border bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Account</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pl.income.map((row) => (
                  <TableRow key={row.accountId}>
                    <TableCell>{row.code} · {row.name}</TableCell>
                    <TableCell className="text-right"><Money cents={row.balanceCents} /></TableCell>
                  </TableRow>
                ))}
                <TableRow>
                  <TableCell className="font-medium">Total income</TableCell>
                  <TableCell className="text-right font-medium tabular-nums">
                    {formatCents(pl.incomeCents)}
                  </TableCell>
                </TableRow>
                {pl.expenses.map((row) => (
                  <TableRow key={row.accountId}>
                    <TableCell>{row.code} · {row.name}</TableCell>
                    <TableCell className="text-right"><Money cents={row.balanceCents} /></TableCell>
                  </TableRow>
                ))}
                <TableRow>
                  <TableCell className="font-medium">Total expenses</TableCell>
                  <TableCell className="text-right font-medium tabular-nums">
                    {formatCents(pl.expenseCents)}
                  </TableCell>
                </TableRow>
              </TableBody>
              <TableFooter>
                <TableRow>
                  <TableCell>Net profit</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatCents(pl.netProfitCents)}
                  </TableCell>
                </TableRow>
              </TableFooter>
            </Table>
          </div>
        </section>

        <section className="flex flex-col gap-3">
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-semibold">Balance sheet</h2>
            <Badge variant={bs.balanced ? "secondary" : "destructive"}>
              {bs.balanced ? "balanced" : "unbalanced"}
            </Badge>
          </div>
          <div className="border bg-card">
            <Table>
              <TableBody>
                {bs.assets.map((row) => (
                  <TableRow key={row.accountId}>
                    <TableCell>Asset · {row.code} {row.name}</TableCell>
                    <TableCell className="text-right"><Money cents={row.balanceCents} /></TableCell>
                  </TableRow>
                ))}
                <TableRow>
                  <TableCell className="font-medium">Total assets</TableCell>
                  <TableCell className="text-right font-medium tabular-nums">
                    {formatCents(bs.assetCents)}
                  </TableCell>
                </TableRow>
                {bs.liabilities.map((row) => (
                  <TableRow key={row.accountId}>
                    <TableCell>Liability · {row.code} {row.name}</TableCell>
                    <TableCell className="text-right"><Money cents={row.balanceCents} /></TableCell>
                  </TableRow>
                ))}
                {bs.equity.map((row) => (
                  <TableRow key={row.accountId}>
                    <TableCell>Equity · {row.code} {row.name}</TableCell>
                    <TableCell className="text-right"><Money cents={row.balanceCents} /></TableCell>
                  </TableRow>
                ))}
                <TableRow>
                  <TableCell>Retained earnings (current year)</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatCents(bs.retainedEarningsCents)}
                  </TableCell>
                </TableRow>
              </TableBody>
              <TableFooter>
                <TableRow>
                  <TableCell>Liabilities + equity</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatCents(
                      bs.liabilityCents + bs.equityCents + bs.retainedEarningsCents,
                    )}
                  </TableCell>
                </TableRow>
              </TableFooter>
            </Table>
          </div>
        </section>
      </div>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">General ledger</h2>
        <form className="flex flex-wrap items-end gap-2">
          <input type="hidden" name="from" value={iso(from)} />
          <input type="hidden" name="to" value={iso(to)} />
          <Field>
            <FieldLabel htmlFor="account">Account</FieldLabel>
            <select
              id="account"
              name="account"
              defaultValue={selectedAccountId}
              className="h-8 min-w-56 border border-input bg-transparent px-2 text-sm"
            >
              {accounts.map((account) => (
                <option key={account.id} value={account.id}>
                  {account.code} · {account.name}
                </option>
              ))}
            </select>
          </Field>
          <Button type="submit" variant="outline">
            Open ledger
          </Button>
        </form>

        {ledger ? (
          <div className="overflow-x-auto border bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Memo</TableHead>
                  <TableHead>Source</TableHead>
                  <TableHead className="text-right">Debit</TableHead>
                  <TableHead className="text-right">Credit</TableHead>
                  <TableHead className="text-right">Running balance</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {ledger.rows.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell className="font-mono text-xs">{formatDate(row.date)}</TableCell>
                    <TableCell className="max-w-md truncate">{row.memo}</TableCell>
                    <TableCell className="text-muted-foreground">{row.source}</TableCell>
                    <TableCell className="text-right"><Money cents={row.debitCents} /></TableCell>
                    <TableCell className="text-right"><Money cents={row.creditCents} /></TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatCents(row.runningCents)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
              <TableFooter>
                <TableRow>
                  <TableCell colSpan={5}>
                    {ledger.account.code} · {ledger.account.name} closing balance
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatCents(ledger.closingCents)}
                  </TableCell>
                </TableRow>
              </TableFooter>
            </Table>
          </div>
        ) : null}
      </section>
    </div>
  )
}
