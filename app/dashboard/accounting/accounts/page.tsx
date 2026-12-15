export const dynamic = "force-dynamic"

import { prisma } from "@/lib/db"
import { can, requireOrg } from "@/lib/org"
import { PageHeader } from "@/components/dashboard/page-header"
import {
  ArchiveAccountButton,
  CreateAccountDialog,
} from "@/components/dashboard/accounting/account-dialogs"
import { Badge } from "@/components/ui/badge"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"

const typeVariant: Record<string, "default" | "secondary" | "outline" | "destructive"> = {
  asset: "default",
  liability: "secondary",
  equity: "outline",
  income: "secondary",
  expense: "destructive",
}

export default async function AccountsPage() {
  const { org, role } = await requireOrg()
  const accounts = await prisma.account.findMany({
    where: { orgId: org.id },
    orderBy: [{ archived: "asc" }, { code: "asc" }],
    include: { _count: { select: { journalLines: true } } },
  })

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Chart of accounts"
        description="The ledger structure behind every report. Codes are unique per workspace."
        actions={can(role, "write_books") ? <CreateAccountDialog /> : undefined}
      />
      <div className="overflow-x-auto border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Code</TableHead>
              <TableHead>Name</TableHead>
              <TableHead>Group</TableHead>
              <TableHead>Normal balance</TableHead>
              <TableHead className="text-right">Lines</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {accounts.map((account) => (
              <TableRow key={account.id}>
                <TableCell className="font-mono text-xs font-medium">{account.code}</TableCell>
                <TableCell>{account.name}</TableCell>
                <TableCell>
                  <Badge variant={typeVariant[account.type] ?? "outline"}>
                    {account.type}
                  </Badge>
                </TableCell>
                <TableCell className="text-muted-foreground">
                  {account.normalBalance}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {account._count.journalLines}
                </TableCell>
                <TableCell>
                  {account.archived ? (
                    <Badge variant="secondary">archived</Badge>
                  ) : (
                    <Badge variant="outline">active</Badge>
                  )}
                </TableCell>
                <TableCell className="text-right">
                  {can(role, "write_books") ? (
                    <ArchiveAccountButton
                      id={account.id}
                      code={account.code}
                      archived={account.archived}
                    />
                  ) : null}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <p className="text-xs text-muted-foreground">
        {accounts.length} account{accounts.length === 1 ? "" : "s"} · new accounts are
        available to the journal immediately
      </p>
    </div>
  )
}
