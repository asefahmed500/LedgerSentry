"use client"

import { useEffect } from "react"
import { AlertTriangleIcon } from "lucide-react"

import { Button } from "@/components/ui/button"

export default function DashboardError({
  error,
  unstable_retry,
}: {
  error: Error & { digest?: string }
  unstable_retry: () => void
}) {
  useEffect(() => {
    console.error(error)
  }, [error])

  return (
    <div className="flex min-h-[50vh] flex-col items-center justify-center gap-3 border border-dashed p-8 text-center">
      <AlertTriangleIcon className="size-7 text-destructive" aria-hidden />
      <h2 className="text-lg font-semibold">This section failed to render</h2>
      <p className="max-w-md text-sm text-muted-foreground">
        The server returned an error while loading this page
        {error.digest ? ` (reference ${error.digest})` : ""}. Nothing was changed
        — retry the request.
      </p>
      <Button onClick={() => unstable_retry()}>Try again</Button>
    </div>
  )
}
