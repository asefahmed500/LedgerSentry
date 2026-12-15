# Feature Inventory

Master checklist used for the QA pass. Status is what the running application actually did, not what
the code appears to do. `E2E` names the Playwright spec that covers it.

## Pages and routes

| # | Route | Purpose | Status | E2E |
|---|---|---|---|---|
| 1 | `/` | Public landing: live ledger cards, simulated agent trace, metrics strip, CTA | Working | `landing.spec.ts`, `browser-health.spec.ts` |
| 2 | `/login` | Reviewer sign-in (return path honored only when same-origin) | Working | `authentication.spec.ts` |
| 3 | `/register` | Account creation with server-side validation | Working | `authentication.spec.ts` |
| 4 | `/dashboard` | Operational overview: counts, recent runs, recent verdicts, quick actions | Working | `workspace.spec.ts` |
| 5 | `/dashboard/uploads` | Invoice-image and PO-PDF wizards | Working | `uploads.spec.ts` |
| 6 | `/dashboard/policies` | Procurement rulebook CRUD | Working | `policies.spec.ts` |
| 7 | `/dashboard/reconciliation` | Invoice ↔ payment ledger, baseline + agent | Working | `reconciliation.spec.ts` |
| 8 | `/dashboard/compliance` | PO table, PDF viewer, per-rule findings | Working | `compliance.spec.ts`, `workspace.spec.ts` |
| 9 | `/dashboard/reports` | Persisted agent findings across documents | Working | `workspace.spec.ts` |
| 10 | `/dashboard/review` | Human decision queue with evidence | Working | `review.spec.ts` |
| 11 | `/dashboard/trajectories` | Last 30 agent runs | Working | `workspace.spec.ts` |
| 12 | `/dashboard/trajectories/[id]` | Step-by-step trajectory + JSON export | Working | `workspace.spec.ts` |
| 13 | `/dashboard/metrics` | Stored baseline vs agent eval results | Working | `workspace.spec.ts` |
| 14 | any unknown URL | Branded 404 | Working | `navigation.spec.ts` |

## API endpoints

| # | Endpoint | Methods | Contract tested |
|---|---|---|---|
| 1 | `/api/auth/register` | POST | 400 validation, 409 duplicate, 429 limit, 200 session |
| 2 | `/api/auth/login` | POST | 400 malformed, 401 wrong/unknown, 429 throttle, 200 cookie |
| 3 | `/api/auth/logout` | POST | Clears cookie, dashboard re-locks |
| 4 | `/api/auth/me` | GET | 200 user without password hash, 401 anonymous |
| 5 | `/api/upload/invoice` | POST | 400 bad fields/fake image, 409 duplicate, 200 persisted |
| 6 | `/api/upload/policy` | POST | 400 fake PDF, 200 persisted with text |
| 7 | `/api/ocr/preview` | POST | 401 anonymous, 400 non-image, 200 text/fields |
| 8 | `/api/baseline/reconcile` | POST | 401 anonymous, 200 count |
| 9 | `/api/baseline/compliance` | POST | 401 anonymous, 200 count |
| 10 | `/api/agents/reconcile` | POST | 400 malformed/missing id, 404 unknown, 409 concurrent, 200 real run |
| 11 | `/api/agents/compliance` | POST | 400 missing id, 404 unknown, 422 unreadable text, 200 real run |
| 12 | `/api/trajectories/[id]` | GET | 401 anonymous, 404 unknown, 200 JSON attachment |
| 13 | `/api/files/uploads/[name]` | GET | 401 anonymous, 404 traversal, 200 authenticated |
| 14 | `/api/health` | GET | 200 healthy / 503 when the DB is down |

## Interactive elements (by surface)

- **Landing:** 4 section anchors, sign-in, get-started, agent-type toggle, replay, CTA, footer links.
- **Auth:** 2 forms (email/password; name/email/password), submit, cross-links, back-to-site.
- **Shell:** 9 sidebar destinations, collapse/expand, mobile sheet trigger, sign-out.
- **Overview:** 4 counters, 6 recent-run links, verdict progress bars, 5 quick actions.
- **Uploads:** 2 three-step wizards, 2 file inputs, 8 fields, PO select, next/back/submit/reset, OCR
  status notes.
- **Policies:** table, create/edit dialogs (5 fields), delete confirmation with impact count.
- **Reconciliation:** baseline run, 5 filter tabs, per-row agent run, details dialog, PO panel,
  trajectory link.
- **Compliance:** baseline run, per-row PDF dialog/viewer, findings dialog with agent/baseline tabs,
  per-row agent run.
- **Reports:** reconciliation table with trajectory links, compliance cards.
- **Review:** 3 status tabs, evidence panels (invoice image, payment fields, PO PDF, rule outcomes),
  approve, reject dialog with reason, decision summary.
- **Trajectories:** list, open detail, export JSON.
- **Metrics:** comparison table.

## Capabilities verified end-to-end

| Capability | Status | Evidence |
|---|---|---|
| Registration / login / logout / session persistence / forged cookie rejection | Verified | `authentication.spec.ts` |
| Protected pages and APIs | Verified | `authentication.spec.ts`, `api.spec.ts` |
| Rulebook create / read / update / delete with validation | Verified | `policies.spec.ts` |
| Invoice upload (OCR → review → persist → appears in reconciliation) | Verified | `uploads.spec.ts` |
| PO upload (PDF text extraction → persist → appears in compliance) | Verified | `uploads.spec.ts` |
| Baseline reconciliation + filters | Verified | `reconciliation.spec.ts` |
| Baseline compliance + findings tabs | Verified | `compliance.spec.ts` |
| Real agent reconciliation (GLM) → verdict + trajectory | Verified (provider-dependent) | `reconciliation.spec.ts` |
| Real agent compliance (GLM) → cited findings | Verified (provider-dependent) | `compliance.spec.ts` |
| Review approve/reject → underlying record + alias learning | Verified | `review.spec.ts` |
| Private upload serving / traversal rejection | Verified | `security.spec.ts` |
| XSS-safe rendering, no password hash in HTML | Verified | `security.spec.ts` |
| Rate limiting | Verified | `rate-limit.spec.ts` |
| Responsive layouts (1440/1366/768/390) + mobile nav | Verified | `responsive.spec.ts` |
| Browser health (console errors, failed requests, hydration) | Verified | `browser-health.spec.ts` |
| Trajectory JSON export | Verified | `workspace.spec.ts` |
| PO PDF viewer rendering | Verified | `workspace.spec.ts` |
| Multi-tenant workspaces, roles, books lock, workspace switcher | Verified | `tenancy.spec.ts`, `browser-health.spec.ts` |
| Double-entry journal: post, report, reverse, refusals | Verified | `accounting.spec.ts`, `npm run test:unit` |
| Trial balance / P&L / balance sheet / general ledger | Verified | `accounting.spec.ts`, `npm run test:unit` |
| Auto-posting: invoice issued and approved payment | Verified | `uploads.spec.ts`, `review.spec.ts`, `npm run test:unit` |
| Tenant isolation of files, trajectories and agent inputs | Verified | `tenancy.spec.ts` |
| Viewer role is read-only (UI + API 403) | Verified | `tenancy.spec.ts` |
| Landing page never reads tenant data | Verified | `landing.spec.ts`, code review |
| Password reset, email verification | **Not implemented** | No email provider in the product |
| Billing / subscription checkout | **Not implemented** | Plan field only; needs Stripe/Razorpay keys |
| Inventory, GST/VAT filing, payroll, bill-wise ageing, printing, offline | **Not implemented** | See `TALLY_GAP_ANALYSIS.md` |
| Server-side pagination / full-text search | **Not implemented** | Tables render full datasets |
| Notifications (email/in-app) | **Not implemented** | — |
| Background job queue for agent runs | **Not implemented** | Synchronous HTTP runs |

## Increment 2 additions

| Route | Purpose | Status | E2E |
|---|---|---|---|
| `/dashboard/accounting` | Books overview: profit, AR, cash, balance-sheet position, recent entries | Working | `browser-health.spec.ts` |
| `/dashboard/accounting/journal` | Post balanced vouchers, inspect lines, reverse entries | Working | `accounting.spec.ts` |
| `/dashboard/accounting/accounts` | Chart of accounts, create/archive with balance protection | Working | `browser-health.spec.ts` |
| `/dashboard/accounting/reports` | Trial balance, P&L, balance sheet, general ledger with period filter | Working | `accounting.spec.ts` |
| `/dashboard/settings` | Workspace rename, books lock, members and roles, workspace switch/create | Working | `browser-health.spec.ts`, `tenancy.spec.ts` |
