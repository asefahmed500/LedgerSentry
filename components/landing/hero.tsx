import {
  ArrowRightIcon,
  CheckIcon,
  ClipboardCheckIcon,
  FileSearchIcon,
  PlayIcon,
  QuoteIcon,
  ShieldXIcon,
  SparklesIcon,
  UserCheckIcon,
} from "lucide-react"
import Link from "next/link"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

const trustItems = [
  { icon: SparklesIcon, label: "Confidence-scored decisions" },
  { icon: UserCheckIcon, label: "Human review queue" },
  { icon: FileSearchIcon, label: "Tool-call audit trail" },
]

/**
 * Marketing content only: the landing page must never read tenant data.
 * These are illustrative values, labeled as an example in the UI.
 */
const demo = {
  match: {
    invoiceNumber: "INV-2026-0042",
    vendor: "ABC Traders Ltd",
    amount: 184_405.85,
    transactionRef: "TXN#4821",
    payer: "ABC Trading",
    fuzzyScore: 94,
    confidence: 88,
    status: "matched",
  },
  tools: ["lookup_transaction", "fuzzy_match_vendor", "submit_reconciliation_result"],
  violation: {
    document: "PO-2026-007",
    ruleCode: "R-01",
    citedClause: "Payment shall be made within sixty (60) days of invoice receipt.",
  },
}

function FloatCard({
  className,
  delay,
  children,
}: {
  className?: string
  delay?: boolean
  children: React.ReactNode
}) {
  return (
    <div className={cn("absolute hidden w-72 lg:block", className)}>
      <div
        className={cn(
          delay ? "animate-hero-float-delayed" : "animate-hero-float",
          "motion-reduce:animate-none",
        )}
      >
        {children}
      </div>
    </div>
  )
}

export function Hero() {
  const amount = demo.match.amount.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })

  return (
    <section className="relative overflow-hidden border-b pb-24 pt-32 md:pb-32 md:pt-44">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_right,var(--border)_1px,transparent_1px),linear-gradient(to_bottom,var(--border)_1px,transparent_1px)] bg-[size:56px_56px] opacity-60 [mask-image:radial-gradient(ellipse_75%_65%_at_50%_0%,black_20%,transparent_75%)]"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-64 bg-primary/5 [mask-image:linear-gradient(to_bottom,black,transparent)]"
      />

      <FloatCard className="left-6 top-40 -rotate-3 xl:left-16">
        <div className="border border-l-4 border-l-primary bg-card p-4 shadow-xl shadow-foreground/5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium">Example reconciliation</p>
            <span className="size-1.5 animate-pulse bg-primary motion-reduce:animate-none" />
          </div>
          <div className="mt-3 flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-3 border px-2.5 py-1.5">
              <p className="min-w-0 truncate text-xs">
                <span className="font-medium">{demo.match.invoiceNumber}</span>{" "}
                <span className="text-muted-foreground">{demo.match.vendor}</span>
              </p>
              <p className="shrink-0 font-mono text-xs text-muted-foreground">{amount}</p>
            </div>
            <div className="flex items-center justify-between gap-3 border px-2.5 py-1.5">
              <p className="min-w-0 truncate text-xs">
                <span className="font-medium">{demo.match.transactionRef}</span>{" "}
                <span className="text-muted-foreground">{demo.match.payer}</span>
              </p>
              <p className="shrink-0 font-mono text-xs text-muted-foreground">{amount}</p>
            </div>
          </div>
          <div className="mt-3 flex items-center justify-between">
            <p className="text-xs font-semibold">{demo.match.status.toUpperCase()}</p>
            <Badge variant="secondary" className="text-[11px]">
              fuzzy {demo.match.fuzzyScore}
            </Badge>
          </div>
          <div className="mt-2 h-1 bg-muted">
            <div className="h-full bg-primary" style={{ width: `${demo.match.confidence}%` }} />
          </div>
        </div>
      </FloatCard>

      <FloatCard className="right-6 top-36 rotate-2 xl:right-16" delay>
        <div className="border bg-card p-4 shadow-xl shadow-foreground/5">
          <p className="font-mono text-[11px] text-muted-foreground">
            agent trajectory · {demo.tools.length} tools
          </p>
          <div className="mt-3 flex flex-col gap-2">
            {demo.tools.map((tool) => (
              <div key={tool} className="flex items-center gap-2">
                <CheckIcon className="size-3.5 shrink-0 text-primary" />
                <p className="truncate font-mono text-xs">{tool}</p>
              </div>
            ))}
          </div>
          <div className="mt-3 flex items-center gap-2 border-t pt-2">
            <PlayIcon className="size-3 text-muted-foreground" />
            <p className="text-[11px] text-muted-foreground">
              every call logged with evidence
            </p>
          </div>
        </div>
      </FloatCard>

      <FloatCard className="bottom-14 left-10 rotate-2 xl:left-24" delay>
        <div className="border bg-card p-4 shadow-xl shadow-foreground/5">
          <div className="flex items-center gap-2">
            <ShieldXIcon className="size-4 text-destructive" />
            <p className="font-mono text-xs font-medium">
              {demo.violation.ruleCode} · VIOLATION
            </p>
          </div>
          <div className="mt-2 flex gap-1.5 border-l-2 border-l-destructive pl-2">
            <QuoteIcon className="size-3 shrink-0 text-muted-foreground" />
            <p className="line-clamp-2 text-[11px] italic text-muted-foreground">
              {demo.violation.citedClause}
            </p>
          </div>
          <p className="mt-2 text-[11px] text-muted-foreground">{demo.violation.document}</p>
        </div>
      </FloatCard>

      <FloatCard className="bottom-20 right-12 -rotate-2 xl:right-28">
        <div className="border bg-card p-4 shadow-xl shadow-foreground/5">
          <div className="flex items-center gap-2">
            <ClipboardCheckIcon className="size-4 text-primary" />
            <p className="text-xs font-medium">Human review queue</p>
          </div>
          <p className="mt-1 text-sm font-medium">Low-confidence verdicts</p>
          <p className="text-[11px] text-muted-foreground">
            never auto-decided · approved or rejected with evidence
          </p>
        </div>
      </FloatCard>

      <div className="relative mx-auto flex w-full max-w-2xl flex-col items-center gap-6 px-6 text-center">
        <Badge>AI agents for finance ops</Badge>
        <h1 className="text-balance text-4xl font-semibold md:text-6xl">
          Reconcile the books.{" "}
          <span className="text-muted-foreground">Enforce the contract.</span>
        </h1>
        <p className="max-w-xl text-balance text-lg text-muted-foreground">
          The agent matches real payments to invoices and checks every PO
          clause — with a confidence score on every decision.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <Button size="lg" render={<Link href="/register" />}>
            Start free
            <ArrowRightIcon data-icon="inline-end" />
          </Button>
          <Button size="lg" variant="outline" render={<a href="#agents-demo" />}>
            See a live run
          </Button>
        </div>
        <div className="mt-2 flex flex-wrap items-center justify-center gap-x-6 gap-y-2">
          {trustItems.map((item) => (
            <div
              key={item.label}
              className="flex items-center gap-1.5 text-xs text-muted-foreground"
            >
              <item.icon className="size-3.5" />
              <span>{item.label}</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}
