# Implementation Roadmap

What was done in this pass, and what is deliberately left for the next ones. Every completed item was
verified by the Playwright suite or a targeted command; see `docs/QA_REPORT.md`.

## Completed

### 0. SaaS tenancy + double-entry accounting (increment 2)
- Organization/Membership tenancy on every business record, active-workspace cookie, 4 roles
  enforced server-side, workspace switcher and team management.
- Immutable double-entry journal, chart of accounts, reversal, closed books, integer-cent balance
  enforcement, idempotent business events.
- Trial balance, P&L, balance sheet, general ledger.
- Auto-posting from invoice issuance and approved payment matches.
- Public landing page stopped reading tenant data; file access checks owning workspace.
- Verified: 17 unit checks, 79/79 non-AI E2E, compliance AI path, build/eval.
- Remaining Tally parity tracked in `docs/TALLY_GAP_ANALYSIS.md`.

### 1. Test infrastructure
- Playwright 1.66 + Chromium added; headed Chromium by default (`QA_HEADLESS=1` for CI).
- `playwright.config.ts` with trace/video/screenshot on failure, HTML + JSON reporters.
- Global setup that registers or signs in a QA reviewer, so a fresh database needs no manual step.
- DB helpers for deterministic fixtures and cleanup; UI helpers for sign-in/out and browser-health
  monitoring.
- 14 spec files / 71 tests covering the whole application (see `FEATURE_INVENTORY.md`).

### 2. Correctness fixes
- Normalize/validate agent submit payloads (string JSON, enum status, confidence, explanation).
- Force human review when a claimed match cites a payment that does not exist.
- Fill skipped compliance rules as `ambiguous` (confidence 0) and escalate; report unknown codes.
- 404 (not 500) for unknown invoices/documents; generic error bodies; structured server logs.
- Fix `use server` module export that broke every rulebook action at runtime.
- Fix horizontal overflow (sidebar inset `min-w-0`, scrollable reconciliation tabs).
- Fix file-input hydration mismatch.
- Add `not-found`, dashboard `error`, dashboard `loading` boundaries.
- Add the missing trajectory Export JSON action.

### 3. Business logic (not CRUD)
- `lib/review.ts`: review decisions now write through to `MatchResult` / `ComplianceResult`,
  record reviewer, time and reason, are idempotent (409 on second decision), and run in a
  transaction.
- `VendorAlias` master data: approving a fuzzy match teaches payer → vendor; the baseline matcher
  and the agent's `fuzzy_match_vendor` tool consult it instead of rejecting confirmed identities.
- Review queue references real record ids; legacy display-name references still resolve for display.
- Rulebook actions validate business input server-side, require a session, and delete rule +
  findings atomically after an explicit confirmation that states the impact.
- Rulebook title uniqueness and `PolicyDocument.title @unique` added at the database level.

### 4. Security & reliability
- Uploads moved out of `public/` to `storage/uploads/`; serving only through an authenticated,
  path-whitelisted route; existing files and DB paths migrated.
- Magic-byte validation and size limits for invoice images and PO PDFs.
- Auth input hardening (control characters, length, email shape).
- Rate limiting on auth, agent, OCR and upload endpoints (429 + Retry-After).
- Open-redirect protection for the post-login return path.
- Agent run concurrency guard, stale-run cutoff, and rate limits.
- `/api/health` readiness probe with DB round trip.
- Structured JSON logging for background/agent failures.
- `npm run build`, `typecheck`, `lint` and `npm run eval` all pass.

## Next (prioritized)

### P0.5 — close the accounting product gaps
1. Voucher-type workflows (sales, purchase, receipt, payment, contra, credit/debit note).
2. Bill-wise allocation + receivables/payables ageing.
3. Bank statement import and bank reconciliation.
4. Opening balances and CSV/Excel (then Tally XML) import.
5. Comparative periods, day book, cash-flow and ratio reports.
6. Printing / PDF vouchers and statements.

### P1 — scale the workspace
1. **Server-side pagination/search/saved views** for reconciliation, compliance, reports and
   trajectories. Move filtering into Prisma queries and add indexes for the filtered columns.
2. **Durable agent job queue** (BullMQ/Redis or a DB-backed worker) so long model runs survive a
   request timeout and can be retried; keep the synchronous path for single-user dev.
3. **Shared rate-limit store** for multi-instance deployment (same `rateLimit()` interface).

### P2 — operational completeness
4. **Manual vendor-alias management UI** (list, merge, delete, confirm) on top of the learned data.
5. **Review corrections**: let a reviewer pick the correct transaction or set `unmatched` in one
   action instead of only approving/rejecting the agent's choice.
6. **Notifications** (assignment, escalation, failed runs) once an email/provider decision is made.
7. **Password reset + email verification** once an email integration exists.
8. **Metrics/alerting/backups**: export Prometheus-style counters, alert on failed agent runs and
   health failures, document backup/restore.

### P3 — product depth
9. Multi-role approvals (reviewer → manager) if the product moves beyond the single-reviewer scope.
10. Batch reconciliation in the baseline (one payment covering many invoices) so both engines are
    comparable on that class.
11. Audit export for review decisions (CSV/JSON) and a decision-history view per record.

## Constraints that shaped the plan
- Preserve the existing Next.js/Prisma/GLM architecture and UI conventions.
- No new infrastructure without a demonstrated need.
- No destructive database changes; all migrations in this pass are additive (new columns/tables/
  unique index on already-unique data).
- AI-dependent tests are honest about provider availability rather than mocked.
