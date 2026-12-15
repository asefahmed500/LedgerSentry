"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { CheckIcon, XIcon } from "lucide-react"

import { approveReviewItem, rejectReviewItem } from "@/app/dashboard/actions"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"

export function ReviewActions({ itemId }: { itemId: string }) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [rejectOpen, setRejectOpen] = useState(false)
  const [note, setNote] = useState("")

  function decide(decision: "approved" | "rejected", reason?: string) {
    setError(null)
    setMessage(null)
    startTransition(async () => {
      const result =
        decision === "approved"
          ? await approveReviewItem(itemId, reason)
          : await rejectReviewItem(itemId, reason)
      if (!result.ok) {
        setError(result.error)
        return
      }
      setMessage(result.effect)
      setRejectOpen(false)
      setNote("")
      router.refresh()
    })
  }

  return (
    <div className="flex w-full flex-col items-end gap-1.5">
      <div className="flex justify-end gap-2">
        <Button size="sm" disabled={pending} onClick={() => decide("approved")}>
          {pending ? <Spinner /> : <CheckIcon />}
          Approve
        </Button>
        <Button
          type="button"
          variant="destructive"
          size="sm"
          disabled={pending}
          onClick={() => setRejectOpen(true)}
        >
          <XIcon />
          Reject
        </Button>
      </div>
      {error ? <p className="text-xs text-destructive">{error}</p> : null}
      {message ? <p className="text-xs text-muted-foreground">{message}</p> : null}

      <Dialog open={rejectOpen} onOpenChange={setRejectOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Reject this agent verdict</DialogTitle>
            <DialogDescription>
              The rejection is recorded against the underlying match or findings.
              Add why, so the next reviewer understands the correction.
            </DialogDescription>
          </DialogHeader>
          <Textarea
            aria-label="Rejection reason"
            placeholder="e.g. payer is a different entity; amount matches by coincidence"
            rows={4}
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setRejectOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={pending}
              onClick={() => decide("rejected", note)}
            >
              {pending ? <Spinner /> : <XIcon />}
              Confirm rejection
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
