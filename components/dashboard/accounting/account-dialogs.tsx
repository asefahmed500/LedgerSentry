"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { ArchiveIcon, ArchiveRestoreIcon, PlusIcon } from "lucide-react"

import {
  createAccount,
  setAccountArchived,
} from "@/app/dashboard/accounting/actions"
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
  DialogTrigger,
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

const TYPES = [
  { value: "asset", label: "Asset" },
  { value: "liability", label: "Liability" },
  { value: "equity", label: "Equity" },
  { value: "income", label: "Income" },
  { value: "expense", label: "Expense" },
]

export function CreateAccountDialog() {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [code, setCode] = useState("")
  const [name, setName] = useState("")
  const [type, setType] = useState("expense")
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  function submit() {
    setError(null)
    startTransition(async () => {
      const result = await createAccount({ code, name, type })
      if (!result.ok) {
        setError(result.error)
        return
      }
      setOpen(false)
      setCode("")
      setName("")
      router.refresh()
    })
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button />}>
        <PlusIcon data-icon="inline-start" />
        New account
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Create ledger account</DialogTitle>
          <DialogDescription>
            Tally-style ledger: a code, a name and a group (type). The normal
            balance is derived from the type.
          </DialogDescription>
        </DialogHeader>
        <FieldGroup>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="account-code">Code</FieldLabel>
              <Input
                id="account-code"
                placeholder="5600"
                value={code}
                onChange={(event) => setCode(event.target.value)}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="account-type">Type</FieldLabel>
              <Select
                items={TYPES}
                value={type}
                onValueChange={(value) => setType(value ?? "expense")}
              >
                <SelectTrigger id="account-type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {TYPES.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </div>
          <Field>
            <FieldLabel htmlFor="account-name">Name</FieldLabel>
            <Input
              id="account-name"
              placeholder="Office Supplies"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </Field>
          {error ? <p className="text-sm text-destructive">{error}</p> : null}
        </FieldGroup>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={pending}>
            {pending ? <Spinner data-icon="inline-start" /> : null}
            Create account
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function ArchiveAccountButton({
  id,
  code,
  archived,
}: {
  id: string
  code: string
  archived: boolean
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  function apply(nextArchived: boolean) {
    setError(null)
    startTransition(async () => {
      const result = await setAccountArchived(id, nextArchived)
      if (!result.ok) {
        setError(result.error)
        setOpen(false)
        return
      }
      setOpen(false)
      router.refresh()
    })
  }

  if (archived) {
    return (
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={`Restore ${code}`}
        disabled={pending}
        onClick={() => apply(false)}
      >
        {pending ? <Spinner /> : <ArchiveRestoreIcon />}
      </Button>
    )
  }

  return (
    <>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={`Archive ${code}`}
        disabled={pending}
        onClick={() => setOpen(true)}
      >
        {pending ? <Spinner /> : <ArchiveIcon />}
      </Button>
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Archive account {code}?</AlertDialogTitle>
            <AlertDialogDescription>
              Archived accounts stay in history but cannot receive new lines. An
              account with a non-zero balance is refused.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {error ? <p className="text-sm text-destructive">{error}</p> : null}
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => apply(true)} disabled={pending}>
              {pending ? <Spinner /> : null}
              Archive
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
