# Codebase Audit

Audit of the existing LedgerSentry repository before and during the QA/production-readiness pass.
Everything below was verified against the running application, not inferred from file names.

## What the application is

A finance-ops agent workspace: it reconciles invoice records against a payment ledger and checks
purchase orders against a procurement rulebook. Every agent decision is persisted step-by-step as a
trajectory, and low-confidence decisions are routed to a human review queue. Single reviewer
workspace by product scope (see `prd.md`).

## What was already solid

- Typed Prisma schema with meaningful unique constraints (`Invoice.number`, `Transaction.reference`,
  `(invoiceId, engine)`, `(documentId, ruleId, engine)`).
- Deterministic seed (`mulberry32`) that produces messy-but-labeled data: typos, partials, batches,
  noise payments, scanned invoice images, PO PDFs.
- Full trajectory persistence (`AgentRun` / `AgentStep`) with a viewer and JSON export endpoint.
- Clean UI states: empty, loading, error, disabled, pending.
- Baseline engines are pure, testable functions; the agent rubrics encode the business procedure.
- Password hashing with bcrypt, JWT sessions in httpOnly cookies, constant-time-ish login for unknown
  accounts (dummy hash compare).

## Defects and risks found (all verified in the browser unless noted)

| # | Severity | Finding | Evidence | Status |
|---|---|---|---|---|
| 1 | Critical | Agent run crashed when the model returned the submit payload as a JSON string: `Cannot create property 'invoiceId' on string ...` — the agent had done the work but nothing was saved | `AgentRun.error`, trajectory `cmxo2mlj...` | Fixed: payload coercion + field validation |
| 2 | Critical | Review-queue entries created by `flag_for_human_review` stored invoice numbers / PO titles in `refId`, so the review card could not load evidence ("referenced match result no longer exists") | 6 of 15 existing queue rows had invalid refs | Fixed in code + `scripts/repair-review-items.ts` (2 repaired, 3 duplicates merged; 1 orphan left) |
| 3 | High | Approving/rejecting a review item only flipped the queue row; the underlying `MatchResult` / `ComplianceResult` was untouched, so the decision had no business effect | Code inspection + DB before/after | Fixed: `lib/review.ts` writes the decision through; test `review.spec.ts` |
| 4 | High | No vendor-alias resolution: a payer name that differs from the invoice vendor is always rejected by the baseline even after a human confirms it | Baseline behavior on typo cases | Fixed: `VendorAlias` registry, learned on approval, consulted by baseline and the agent's fuzzy tool |
| 5 | High | Uploaded invoice scans and PO PDFs were written to `public/uploads` and served to anyone, no session required | `GET /uploads/<file>` returned 200 anonymously | Fixed: private `storage/uploads`, authenticated `/api/files/uploads/[name]`, existing files migrated |
| 6 | High | Upload validation trusted the browser-supplied MIME type; a text file named `.png`/`.pdf` was accepted | API test returned 200 before fix | Fixed: magic-byte validation + size limits |
| 7 | High | No rate limiting on login/register/agent/OCR/upload endpoints | Code inspection | Fixed: fixed-window limiter; 429 verified by test |
| 8 | Medium | Open redirect: `/login?next=https://example.com` navigated off-site after sign-in | `authentication.spec.ts` reproduced navigation to example.com | Fixed: `safeReturnPath()` on server and client |
| 9 | Medium | Unknown invoice/document ids produced a Prisma 500 and leaked internal messages | `POST /api/agents/reconcile {invoiceId:"cm000..."}` → 500 | Fixed: 404 + generic error body, structured server log |
| 10 | Medium | `deleteRule` had no confirmation and silently deleted all findings; no auth check in server actions | UI + code | Fixed: auth check, transaction, confirmation dialog with finding count |
| 12 | Medium | No custom 404/error/loading boundaries; an unknown route returned the default page and errors had no recovery UI | Navigation test | Fixed: `app/not-found.tsx`, `app/dashboard/error.tsx`, `app/dashboard/loading.tsx` |
| 13 | Medium | Horizontal overflow at common widths: 256 px at 768, 31 px at 1366, 56 px at 390 (reconciliation tabs) | `responsive.spec.ts` measurements | Fixed: `min-w-0` on the sidebar inset, scrollable tab list |
| 14 | Medium | The trajectory page had no export button although the README promised one | UI inspection | Fixed: Export JSON action; download contents verified |
| 15 | Low | Compliance outcomes for rules the model skipped were silently dropped; unknown rule codes were silently ignored | Code inspection | Fixed: missing rules stored as `ambiguous` (confidence 0) and escalated; unknown codes reported |
| 16 | Low | Hydration mismatch on file inputs (`caret-color` added client-side) | Dev-server console | Fixed in the `Input` primitive |
| 17 | Low | No health endpoint, no structured logging, no `.env`-independent tests | Code inspection | Fixed: `/api/health`, `lib/logger.ts`, Playwright suite |

## Test-driven verification

- `npm run typecheck` and `npm run lint` are clean (one pre-existing warning in `scripts/test-ocr.ts`).
- `npm run build` succeeds (all 18 static pages generated, proxy registered).
- `npm run eval` runs the baseline over 85 invoices / 22 documents and writes `EvalResult` rows.
- Playwright/Chromium suite: 14 spec files, 71 tests, covering auth, navigation, CRUD, uploads,
  baselines, real agent runs, review business effects, API contracts, security, responsiveness and
  browser health. See `docs/QA_REPORT.md` for the result of the final run.

## Remaining weaknesses / deliberate scope

### Increment 2 findings (SaaS/accounting pass)
- The public landing hero rendered real tenant invoice numbers, vendor/payer names, a document title
  and the pending-review count. → Replaced with labeled illustrative content; metrics strip reads
  only the demo workspace.
- Private uploaded files were readable by *any* signed-in user, not just the owning workspace. →
  The file route now verifies the document belongs to the caller's organization.
- There was no tenant or role model at all despite user accounts. → Organization/Membership with
  four server-enforced roles and per-workspace uniqueness.
- There were no books: reconciliation produced verdicts but no ledger, no statements, no audit-grade
  accounting. → Double-entry journal, reports, reversal, closed books, auto-posting.
- No account/ledger existed for the review decision's financial effect. → Approving a matched payment
  now posts it, in the same transaction, and never double-posts.
- Deletion of an organization can fail if its ledger has lines (account RESTRICT); offboarding must
  remove ledger lines first. Documented in the unit test cleanup and production checklist.

### Original scope notes

- **Single reviewer role.** The PRD explicitly excludes multi-user roles. Users share one workspace;
  there is no tenant or per-user data isolation. Adding RBAC would require a product decision, not a
  silent change.
- **No password reset or email delivery.** There is no email integration; reset links are impossible
  to complete end-to-end without one.
- **No server-side pagination, search or saved views.** Tables render whole datasets (85 invoices,
  22 POs) with client-side tab filters. Fine at this scale, not at 100k rows.
- **Synchronous agent runs.** No queue/worker; an HTTP request owns the whole run (max 5 minutes).
  Long provider outages surface as a failed run in the trajectory.
- **In-memory rate limiting.** Per-process only; needs a shared store when deployed multi-instance.
- **AI provider dependency.** Agent and vision-OCR tests require a working Z.AI key and available
  service; they skip only when the key is completely absent. Provider overload is an external
  failure and is reported as such.
- **No monitoring/backup automation.** Health endpoint exists; metrics, alerting and database
  backups are deployment concerns documented in the production checklist.
