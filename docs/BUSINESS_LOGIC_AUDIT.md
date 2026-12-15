# Business Logic Audit

How LedgerSentry's domain actually behaves, where each rule is enforced, and what changed in this
pass. Rules are derived from the product requirements and the implemented workflows; nothing here is
aspirational.

## Actors

- **Finance/ops reviewer** (the only role): uploads documents, runs engines, decides escalated items.
- **The agent**: recommends only. It never posts payments, rejects a PO on its own, or mutates the
  ledger outside its own result rows.
- **The baseline engines**: deterministic comparison points, not decision makers.

## Core workflows

### 1. Payment reconciliation lifecycle

`Invoice (ledger record)` → `candidate payments` → `engine verdict` → `human confirm/dispute` →
`vendor identity learned` → future runs resolve faster.

| Rule | Where enforced |
|---|---|
| An invoice is only auto-matched when amount is within 1%, payment date is within 5 days of the due date, and the vendor identity matches (normalized, fuzzy ≥97, or confirmed alias) | `lib/baseline/reconciler.ts` |
| The agent must cite a real transaction reference; a claimed match whose reference is not in the ledger is forced to human review | `lib/agent/reconciliation.ts` |
| Confidence below `AGENT_CONFIDENCE_THRESHOLD` (default 75) always routes to human review, regardless of the model's own flag | `lib/agent/reconciliation.ts` |
| A result is one row per invoice per engine; re-runs update rather than duplicate | `@@unique([invoiceId, engine])` |
| Only a human can confirm or dispute an agent verdict | `lib/review.ts` |
| Approving a match with a payment confirms the payer spelling as an alias of the invoice's vendor | `lib/review.ts` → `learnVendorAlias` |
| An alias never maps a name onto itself, and aliases are consulted before declaring two names different vendors | `lib/vendor-alias.ts` |
| Two concurrent runs for the same invoice are refused (fresh runs only, 15-minute stale cutoff) | `app/api/agents/reconcile/route.ts` |

### 2. Procurement compliance lifecycle

`PO document` → `rulebook` → `per-rule outcome (compliant | violation | ambiguous)` → `human sign-off`.

| Rule | Where enforced |
|---|---|
| The baseline passes a rule when any configured keyword appears; it is a deliberately naive comparison point | `lib/baseline/compliance.ts` |
| The agent must judge every rule in the rulebook; a skipped rule is stored as `ambiguous` with confidence 0 and escalated | `lib/agent/compliance.ts` |
| A violation requires a quoted clause; when in doubt the rubric says choose `ambiguous` | agent system prompt |
| Any `ambiguous` or low-confidence outcome routes the document to human review | `lib/agent/compliance.ts` |
| A document with less than 40 readable characters is refused with 422 instead of running a meaningless review | `app/api/agents/compliance/route.ts` |
| Findings are one row per (document, rule, engine); re-runs update | `@@unique([documentId, ruleId, engine])` |
| Approving a compliance queue item signs off every agent finding for that document; rejecting disputes them | `lib/review.ts` |

### 3. Human review lifecycle

`agent result` → `ReviewItem(pending)` → `approved | rejected` (+ note, reviewer, timestamp).

| Rule | Where enforced |
|---|---|
| A queue item can only be decided once; a second decision returns a conflict | `lib/review.ts` (409) |
| The decision is written to the underlying record, not just the queue row | `lib/review.ts` |
| The reviewer identity and reason are persisted | `ReviewItem.decidedBy/decisionNote`, `MatchResult.reviewedBy/reviewNote` |
| Queue entries reference real record ids; legacy display-name references are still resolved for display | `lib/agent/tools.ts`, `app/dashboard/review/page.tsx` |

### 4. Rulebook management

| Rule | Where enforced |
|---|---|
| Code is 1-20 chars (`A-Z a-z 0-9 _ -`), unique | `app/dashboard/policies/actions.ts` + DB unique |
| Category must be one of the supported set; severity one of critical/major/minor; description ≤500; ≤30 keywords of ≤80 chars | `app/dashboard/policies/actions.ts` |
| Only signed-in users can create/update/delete | `getCurrentUser()` inside every action |
| Deleting a rule shows how many findings will be destroyed and requires confirmation | `components/dashboard/policies/rule-dialogs.tsx` |
| Deleting a rule and its findings is atomic | `prisma.$transaction` |

### 5. Document intake

| Rule | Where enforced |
|---|---|
| Invoice image must really be PNG/JPEG/WebP (magic bytes), ≤10 MB | `app/api/upload/invoice/route.ts` |
| Invoice requires vendor, positive amount ≤ 1e9, valid issue/due dates, due ≥ issue | same |
| Invoice number is unique; auto-numbering retries on collision instead of failing | same + DB unique |
| Linked PO must exist | same |
| PO must really be a PDF, ≤20 MB, unique title, vendor required, extracted text ≤2M chars | `app/api/upload/policy/route.ts` |
| Uploaded files are private and only readable by a signed-in session | `lib/storage.ts`, `app/api/files/uploads/[name]/route.ts` |
| A saved file is removed again if the database insert fails | upload routes |

### 6. Identity, session and abuse rules

| Rule | Where enforcement |
|---|---|
| Email is normalized and validated (length, control chars, shape) | login/register routes |
| Passwords are 8-128 chars, bcrypt-hashed, never returned by any API | register route, `lib/auth.ts` |
| Unknown emails still run a bcrypt comparison (no timing oracle) | login route |
| Session is a 7-day HS256 JWT in an httpOnly, SameSite=Lax cookie; `secure` in production | `lib/auth.ts` |
| Forged/expired tokens are rejected by both the proxy and `getCurrentUser` | `proxy.ts`, `lib/auth.ts` |
| Login attempts are limited per IP (30/min) and per account (10/min); registration 10/min per IP; expensive agent/OCR/upload endpoints are limited per user/IP | `lib/rate-limit.ts` + routes |
| Post-login return path must be same-origin (`/...`, no `//`, no backslash) | `lib/navigation.ts` |

## State machines

```
AgentRun:    running ──► complete
                └─────► error (message persisted, run visible in trajectories)

ReviewItem:  pending ──► approved
                └─────► rejected          (no transition back; a new run creates a new item)

MatchResult: unreviewed ──► approved
                    └────► rejected

ComplianceResult (agent): unreviewed ──► approved | rejected
```

## What this pass changed conceptually

Before, several screens were **CRUD over evidence**: a queue item changed its own status, a rule could
vanish with its history, an alias-like match was displayed but never remembered. Now:

1. A review decision is a **business event** that mutates the record it judges and teaches vendor
   identity.
2. Vendor identity is **first-class master data** (`VendorAlias`) instead of being re-guessed on
   every run; the same payer spelling is no longer rejected after a human already confirmed it.
3. Agent output is **validated as a contract** before it is persisted; malformed or incomplete
   model output becomes an explicit escalated state instead of a crash or a silent gap.
4. Destructive rulebook changes are **explicit, counted, confirmed and atomic**.
5. Documents are **private records**, not public static files.

## Increment 2 — SaaS tenancy, roles and double-entry books

### Tenant and authorization rules

| Rule | Where enforced |
|---|---|
| Every business record belongs to exactly one organization; queries always filter the active org | `lib/org.ts` + every page/route/service |
| The active org is the `ls_org` cookie only if the user is a member, otherwise the first membership | `getOrgContext()` |
| A user can belong to many workspaces; switching is validated against membership | `switchOrganization` |
| Four roles: owner/admin (manage workspace, members, delete), accountant (books + review), viewer (read only) | `can()` in `lib/org.ts`, checked in actions and routes |
| UI-only role hiding is never the boundary: every mutation re-checks the role server-side | actions/routes |
| A workspace must always keep at least one owner | settings actions |
| Only an owner can grant/revoke ownership | settings actions |
| A session from another workspace cannot read a file, trajectory or agent input by id | file route, trajectory route, agent routes (404) |
| Registration creates an isolated workspace + owner seat + chart of accounts | register route |

### Accounting rules

| Rule | Where enforced |
|---|---|
| A journal entry needs ≥2 lines, each with exactly one of debit/credit, non-negative, max 2 decimals | `postJournalEntry` |
| Debits must equal credits to the cent; zero-value entries are refused | `postJournalEntry` |
| Lines may only use accounts of the same workspace (and not archived ones) | `postJournalEntry` |
| Entries dated on/before `booksLockedThrough` are refused | `postJournalEntry` |
| Entries are immutable; corrections are reversals in the open period | `reverseJournalEntry` |
| An entry can be reversed once; the original is marked `reversed` | unique `reversalOfId` + status check |
| The same business event (`source`, `sourceRef`) posts once | unique constraint + idempotent lookup |
| Invoice issued = Dr AR / Cr Revenue; approved payment = Dr Cash/Bank / Cr AR | `lib/accounting/posting.ts`, upload route, `lib/review.ts` |
| A payment shared by several invoices is not auto-posted (would double count); the review effect says so | `lib/review.ts` |
| Trial balance must have equal debit/credit totals; the balance sheet must satisfy assets = liabilities + equity + retained earnings | reports + unit checks |
| Accounts with a non-zero balance cannot be archived | `setAccountArchived` |

### State machines (increment)

```
JournalEntry: posted ──► reversed      (a linked reversal entry is created; no deletion/edit)
Membership:   owner ◄──► admin ◄──► accountant ◄──► viewer   (role changes audited by re-querying the DB each request)
```

## Known business-logic gaps (not silently changed)

- No multi-role approval chain (PRD scope: single reviewer).
- No password reset / email verification (no email provider).
- A rejected agent verdict does not automatically re-run the agent or force a corrected match; the
  reviewer's dispute is recorded for the next run/audit.
- Alias learning only happens on approval of a reconciliation verdict that has a linked payment;
  there is no manual alias-management screen yet (next step if vendor master data grows).
- Batch reconciliation is judged by the agent only; the baseline cannot represent one payment
  covering many invoices.
