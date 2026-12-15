import Link from "next/link"
import { CompassIcon } from "lucide-react"

import { Button } from "@/components/ui/button"

export default function NotFound() {
  return (
    <div className="flex min-h-svh flex-col items-center justify-center gap-4 px-6 text-center">
      <CompassIcon className="size-8 text-muted-foreground" aria-hidden />
      <p className="font-mono text-xs text-muted-foreground">404</p>
      <h1 className="text-2xl font-semibold">Page not found</h1>
      <p className="max-w-sm text-sm text-muted-foreground">
        The page you asked for does not exist. Check the address, or head back to
        the workspace.
      </p>
      <div className="flex gap-2">
        <Button render={<Link href="/" />}>Back to site</Button>
        <Button variant="outline" render={<Link href="/dashboard" />}>
          Open dashboard
        </Button>
      </div>
    </div>
  )
}
