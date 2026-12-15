"use client"

import { useMemo, useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { PlusIcon, RotateCcwIcon, Trash2Icon } from "lucide-react"

import {
  createJournalEntry,
  reverseEntry,
  type JournalLineForm,
} from "@/app/dashboard/accounting/actions"
import { formatBDT, formatDate } from "@/components/dashboard/format"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Spinner } from "@/components/ui/spinner"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"

export interface JournalEntryRow {
  id: string
  date: string
  memo: string
  source: string
  status: string
  postedBy: string | null
  reversalOfId: string | null
  reversedById: string | null
  totalCents: number
  lines: Array<{
    id: string
    accountCode: string
    accountName: string
    debitCents: number
    creditCents: number
    description: string | null
  }>
}

export interface AccountOption {
  id: string
  code: string
  name: string
  type: string
}

interface LineDraft extends JournalLineForm {
  key: string
}

function newLine(): LineDraft {
  return { key: crypto.randomUUID(), accountId: "", debit: "", credit: "", description: "" }
}

function toCents(value: string): number {
  const n = Number(value)
  return Number.isFinite(n) ? Math.round(n * 100) : 0
}

export function JournalWorkspace({
  rows,
  accounts,
  canWrite,
}: {
  rows: JournalEntryRow[]
  accounts: AccountOption[]
  canWrite: boolean
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [memo, setMemo] = useState("")
  const [lines, setLines] = useState<LineDraft[]>(() => [newLine(), newLine()])
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [reverseId, setReverseId] = useState<string | null>(null)

  const totals = useMemo(() => {
    const debit = lines.reduce((sum, line) => sum + toCents(line.debit), 0)
    const credit = lines.reduce((sum, line) => sum + toCents(line.credit), 0)
    return { debit, credit, balanced: debit > 0 && debit === credit }
  }, [lines])

  function updateLine(key: string, patch: Partial<LineDraft>) {
    setLines((current) =>
      current.map((line) => (line.key === key ? { ...line, ...patch } : line)),
    )
  }

  function reset() {
    setDate(new Date().toISOString().slice(0, 10))
    setMemo("")
    setLines([newLine(), newLine()])
    setError(null)
  }

  function submit() {
    setError(null)
    setMessage(null)
    startTransition(async () => {
      const result = await createJournalEntry({ date, memo, lines })
      if (!result.ok) {
        setError(result.error)
        return
      }
      setMessage(result.message)
      setOpen(false)
      reset()
      router.refresh()
    })
  }

  function confirmReverse() {
    if (!reverseId) return
    setError(null)
    startTransition(async () => {
      const result = await reverseEntry(reverseId)
      setReverseId(null)
      if (!result.ok) {
        setError(result.error)
        return
      }
      setMessage(result.message)
      router.refresh()
    })
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          {rows.length} entr{rows.length === 1 ? "y" : "ies"} · entries are immutable
        </p>
        {canWrite ? (
          <Button onClick={() => setOpen(true)}>
            <PlusIcon data-icon="inline-start" />
            New entry
          </Button>
        ) : (
          <Badge variant="secondary">read only</Badge>
        )}
      </div>

      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      {message ? <p className="text-sm text-muted-foreground">{message}</p> : null}

      {rows.length === 0 ? (
        <p className="border border-dashed p-6 text-sm text-muted-foreground">
          No journal entries yet. Post one, or approve a matched payment in the review
          queue.
        </p>
      ) : (
        <div className="flex flex-col divide-y border bg-card">
          {rows.map((row) => (
            <details key={row.id} className="group">
              <summary className="flex cursor-pointer flex-wrap items-center gap-2 p-3 text-sm hover:bg-muted/40">
                <span className="font-mono text-xs text-muted-foreground">
                  {formatDate(row.date)}
                </span>
                <span className="min-w-0 flex-1 truncate font-medium">{row.memo}</span>
                <Badge variant="outline">{row.source}</Badge>
                {row.status === "reversed" ? (
                  <Badge variant="secondary">reversed</Badge>
                ) : null}
                {row.reversalOfId ? <Badge variant="secondary">reversal</Badge> : null}
                <span className="font-mono text-xs tabular-nums">
                  {formatBDT(row.totalCents / 100)}
                </span>
                {canWrite && row.status === "posted" && !row.reversedById ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={(event) => {
                      event.preventDefault()
                      event.stopPropagation()
                      setReverseId(row.id)
                    }}
                  >
                    <RotateCcwIcon data-icon="inline-start" />
                    Reverse
                  </Button>
                ) : null}
              </summary>
              <div className="flex flex-col gap-2 px-3 pb-4">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Account</TableHead>
                      <TableHead>Description</TableHead>
                      <TableHead className="text-right">Debit</TableHead>
                      <TableHead className="text-right">Credit</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {row.lines.map((line) => (
                      <TableRow key={line.id}>
                        <TableCell className="font-mono text-xs">
                          {line.accountCode} · {line.accountName}
                        </TableCell>
                        <TableCell className="text-muted-foreground">
                          {line.description ?? "—"}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {line.debitCents ? formatBDT(line.debitCents / 100) : "—"}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {line.creditCents ? formatBDT(line.creditCents / 100) : "—"}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
                <p className="text-xs text-muted-foreground">
                  posted by {row.postedBy ?? "system"} · entry {row.id}
                  {row.reversalOfId ? ` · reverses ${row.reversalOfId}` : ""}
                  {row.reversedById ? ` · reversed by ${row.reversedById}` : ""}
                </p>
              </div>
            </details>
          ))}
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>New journal entry</DialogTitle>
            <DialogDescription>
              Debits must equal credits. Each line uses exactly one side.
            </DialogDescription>
          </DialogHeader>
          <FieldGroup>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="entry-date">Date</FieldLabel>
                <Input
                  id="entry-date"
                  type="date"
                  value={date}
                  onChange={(event) => setDate(event.target.value)}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="entry-memo">Memo</FieldLabel>
                <Input
                  id="entry-memo"
                  placeholder="Rent for December"
                  value={memo}
                  onChange={(event) => setMemo(event.target.value)}
                />
              </Field>
            </div>

            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <FieldLabel>Lines</FieldLabel>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setLines((current) => [...current, newLine()])}
                >
                  <PlusIcon data-icon="inline-start" />
                  Add line
                </Button>
              </div>
              {lines.map((line, index) => (
                <div
                  key={line.key}
                  className="grid items-end gap-2 border p-2 sm:grid-cols-[minmax(0,2fr)_1fr_1fr_auto]"
                >
                  <Field>
                    <FieldLabel htmlFor={`line-account-${index}`}>Account</FieldLabel>
                    <Select
                      items={accounts.map((account) => ({
                        value: account.id,
                        label: `${account.code} · ${account.name}`,
                      }))}
                      value={line.accountId}
                      onValueChange={(value) =>
                        updateLine(line.key, { accountId: value ?? "" })
                      }
                    >
                      <SelectTrigger id={`line-account-${index}`}>
                        <SelectValue placeholder="Choose account" />
                      </SelectTrigger>
                      <SelectContent>
                        {accounts.map((account) => (
                          <SelectItem key={account.id} value={account.id}>
                            {account.code} · {account.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </Field>
                  <Field>
                    <FieldLabel htmlFor={`line-debit-${index}`}>Debit</FieldLabel>
                    <Input
                      id={`line-debit-${index}`}
                      type="number"
                      min="0"
                      step="0.01"
                      value={line.debit}
                      onChange={(event) =>
                        updateLine(line.key, {
                          debit: event.target.value,
                          credit: "",
                        })
                      }
                    />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor={`line-credit-${index}`}>Credit</FieldLabel>
                    <Input
                      id={`line-credit-${index}`}
                      type="number"
                      min="0"
                      step="0.01"
                      value={line.credit}
                      onChange={(event) =>
                        updateLine(line.key, {
                          credit: event.target.value,
                          debit: "",
                        })
                      }
                    />
                  </Field>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Remove line ${index + 1}`}
                    disabled={lines.length <= 2}
                    onClick={() =>
                      setLines((current) => current.filter((l) => l.key !== line.key))
                    }
                  >
                    <Trash2Icon />
                  </Button>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-between border-t pt-2 text-sm">
              <span className="text-muted-foreground">Totals</span>
              <span className="font-mono tabular-nums">
                Dr {formatBDT(totals.debit / 100)} · Cr {formatBDT(totals.credit / 100)}
              </span>
              <Badge variant={totals.balanced ? "secondary" : "destructive"}>
                {totals.balanced ? "balanced" : "unbalanced"}
              </Badge>
            </div>
            {error ? <p className="text-sm text-destructive">{error}</p> : null}
          </FieldGroup>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button onClick={submit} disabled={pending || !totals.balanced}>
              {pending ? <Spinner data-icon="inline-start" /> : null}
              Post entry
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={Boolean(reverseId)} onOpenChange={(value) => !value && setReverseId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Reverse this entry?</AlertDialogTitle>
            <AlertDialogDescription>
              A new opposite entry is posted in today&apos;s open period. The original
              stays in the ledger, marked reversed. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={confirmReverse} disabled={pending}>
              {pending ? <Spinner /> : null}
              Post reversal
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
