# System Architecture

LedgerSentry is a single-tenant finance-ops workspace: one agent reasoning loop applied to two
document problems (payment reconciliation and procurement compliance), with a human review queue
as the escape hatch.

## Stack

| Layer | Technology |
|---|---|
| Runtime | Node.js 24, TypeScript 5, ESM |
| Web | Next.js 16.2.6 (App Router, Turbopack), React 19.2.4 |
| Styling | Tailwind CSS v4, shadcn/ui on Base UI primitives |
| Data | PostgreSQL + Prisma 7.10 (`@prisma/adapter-pg`) |
| AI | `ai@6` + `zhipu-ai-provider` → Z.AI GLM models |
| OCR | GLM vision (primary) with automatic tesseract.js 7 fallback |
| Documents | react-pdf / pdf.js (view), pdf-lib (seed generation), sharp (scan rendering) |

## Layers and responsibilities

```
app/                          Next.js App Router
  page.tsx                    public landing (live data from the DB)
  (auth)/login|register       auth screens
  dashboard/                  protected workspace (server components)
    actions.ts                review-decision server actions (thin)
    policies/actions.ts       rulebook server actions (thin)
  api/                        route handlers (JSON contracts)
    auth/{register,login,logout,me}
    upload/{invoice,policy}
    ocr/preview
    baseline/{reconcile,compliance}
    agents/{reconcile,compliance}
    trajectories/[id]
    files/uploads/[name]      authenticated private-document streaming
    health

proxy.ts                      Next 16 proxy (middleware): JWT session gate
lib/
  auth.ts                     JWT (jose), bcrypt, session cookie
  org.ts                      tenant resolution, roles/capabilities, page + API guards
  db.ts                       Prisma singleton with pg driver adapter
  accounting/
    accounts.ts               default chart of accounts, normal balances, seeding
    ledger.ts                 balanced posting, reversal, trial balance, P&L, balance sheet, GL
    posting.ts                business events → journal entries (invoice issued, payment received)
  review.ts                   review-decision business service
  vendor-alias.ts             alias registry (learn / resolve / same-vendor)
  storage.ts                  private upload storage helpers
  file-signatures.ts          magic-byte validation
  rate-limit.ts               fixed-window limiter + client IP
  logger.ts                   structured JSON logs
  fuzzy.ts                    Jaro-Winkler + token-set similarity
  baseline/                   deterministic baseline engines
  agent/                      agent loop, tools, OCR, trajectory, Zhipu provider
components/                   dashboard + landing UI (client islands)
prisma/                       schema, migrations, deterministic seed
scripts/                      eval, maintenance, one-time data migrations
tests/                        Playwright E2E suite
```

## Data model

17 Prisma models (12 original + `Organization`, `Membership`, `Account`, `JournalEntry`,
`JournalLine`):

- `User` (accounts, global)
- `Organization` (tenant) → `Membership`, and every business record below
- `Membership` (user × org × role: owner/admin/accountant/viewer)
- `Invoice` → `MatchResult[]`, optional `PolicyDocument` link
- `Transaction` (synthetic payment feed) → `MatchResult[]`
- `MatchResult` (per invoice + engine, with human review fields)
- `Rule` (procurement rulebook) → `ComplianceResult[]`
- `PolicyDocument` (PO/contract, unique title per org) → `ComplianceResult[]`, `Invoice[]`
- `ComplianceResult` (per document + rule + engine, with human review fields)
- `ReviewItem` (human queue, references a match result or document id)
- `AgentRun` → `AgentStep[]` (the audit trail / trajectory)
- `EvalResult` (baseline vs agent metrics per workspace)
- `VendorAlias` (confirmed payer-name → vendor identity, per workspace)
- `Account` (chart of accounts, unique code per org)
- `JournalEntry` (immutable voucher, source + sourceRef idempotency, reversal link)
- `JournalLine` (debit/credit per account)

Key integrity constraints: unique invoice number per org, unique transaction reference per org,
unique PO title per org, unique rule code per org, unique alias per org, unique
`(invoiceId, engine)`, unique `(documentId, ruleId, engine)`, unique
`(orgId, source, sourceRef)` on journal entries, one reversal per entry, and `onDelete: Cascade`
from organizations to their data, documents/rules to findings, invoices to match results and
journal entries to lines.

## Request flows

### Authentication
```
Browser → POST /api/auth/login
  → validate + rate-limit (IP and account)
  → bcrypt compare (dummy hash for unknown users to equalize timing)
  → JWT HS256 (7 days) in httpOnly, SameSite=Lax cookie
Dashboard/API request → proxy.ts verifies JWT → route
Server action / route → getCurrentUser() re-checks inside the handler
```

### Document upload
```
Browser wizard → POST /api/upload/invoice|policy
  → proxy session gate → route auth check → rate limit
  → multipart validation → magic-byte sniffing → business validation
  → storage/uploads/<uuid>.<ext> (outside public/)
  → Prisma insert (unique constraints, retry for auto numbering)
  → 201/409/400 JSON
```

### File access
```
Browser <img|pdf> → GET /api/files/uploads/<name>
  → proxy JWT gate → route auth check
  → name whitelist + path resolution inside uploads root
  → stream bytes with nosniff + private, no-store
```

### Baseline reconciliation
```
POST /api/baseline/reconcile
  → load all transactions + vendor alias index
  → per invoice: amount within 1% AND due date ±5 days AND
    (normalized/fuzzy vendor ≥97 OR confirmed alias)
  → upsert MatchResult(engine=baseline)
```

### Agent run
```
POST /api/agents/reconcile
  → auth, rate limit, 404 unknown invoice, 409 concurrent run
  → AgentRun(status=running) → tool loop (GLM)
      tools: extract_document_fields, fuzzy_match_vendor (alias-aware),
             lookup_transaction, lookup_rulebook, flag_for_human_review
  → normalize/validate submit payload
  → verify cited transaction exists
  → upsert MatchResult(engine=agent)
  → confidence < threshold → ReviewItem(matchResult.id)
  → AgentRun(status=complete|error) with every step persisted
```

### Human review
```
Approve/Reject (server action)
  → auth check
  → transaction:
      ReviewItem pending → approved|rejected (+ note)
      MatchResult.reviewStatus (+ reviewer/time/note)     (or all agent ComplianceResults)
      approve + transaction → learn VendorAlias(payer → invoice vendor)
  → revalidate dashboard/review/reports/reconciliation/compliance
```

### Tenant resolution
```
Request → proxy.ts (JWT only) → page / route / server action
  → getOrgContext():
      cookie ls_org → Membership(orgId, userId) must exist
      else first membership by createdAt
  → requireOrg(capability) for pages (redirect)
  → requireApiOrg(capability) for routes (401/403)
  → every query filters orgId = context.org.id
```

### Accounting posting
```
Invoice upload ──┐
                 ├─ prisma.$transaction:
Payment approval ┘   create/update business record
                     → postJournalEntry():
                         validate ≥2 lines, one side per line,
                         Σdebit = Σcredit (integer cents),
                         accounts ∈ same org, not archived,
                         date > booksLockedThrough,
                         (orgId, source, sourceRef) idempotent
                     → JournalEntry + JournalLine[]
Reports ← groupBy(accountId) over lines in [from, to] → trial balance → P&L / balance sheet / GL
Reversal → opposite entry in the open period; original marked reversed
```

## Trust boundaries

- **Browser → Next.js:** session cookie; all protected paths gated in `proxy.ts` *and* re-checked in
  each route/action that mutates data.
- **Tenant boundary:** authorization is per organization membership, not just "signed in". Every
  business query is filtered by the active organization, and private files are checked against the
  owning records. A valid session from workspace B gets 404 for workspace A's data.
- **Next.js → PostgreSQL:** trusted local network; Prisma parameterizes all queries.
- **Next.js → Z.AI:** document text and tool outputs leave the machine when an agent or vision OCR
  runs. This is an external data-processing boundary: no uploaded file should be sent to the model
  unless the operator accepts that. Baseline engines and the eval script never call the API.
- **Filesystem:** uploaded documents are private under `storage/`; the public folder holds only
  seed-generated demo scans/PDFs.

## Deployment characteristics

- Single Node instance and one PostgreSQL database; no queue or worker.
- Rate limits are in-process (single instance). A multi-instance/serverless deployment needs a
  shared store (Redis) behind the same `rateLimit()` interface.
- Long agent runs are synchronous HTTP requests (`maxDuration = 300`); a durable queue is the next
  scaling step.
- Health: `GET /api/health` reports process uptime and a database round trip (503 when the DB is
  unreachable).
