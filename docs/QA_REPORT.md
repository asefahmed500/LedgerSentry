# Application QA Report

```
APPLICATION QA REPORT

Application:     LedgerSentry (Next.js 16.2.6 · React 19 · Prisma 7 · PostgreSQL)
Environment:     local development workspace, seeded synthetic dataset
Browser:         Chromium 143 (Playwright 1.66, headed by default)
Automation:      Playwright Test (@playwright/test)

Discovered Pages:      14 routes (landing, 2 auth, 9 dashboard modules, trajectory detail, 404)
Discovered Modules:    9 dashboard modules + landing/auth
Interactive Elements:  521 rendered controls across the 12 main pages (seeded snapshot),
                       plus dialogs, wizards and menus exercised by the specs
Total Test Cases:      71 automated E2E tests in 14 spec files

PASSED:                69/69 in the final regression run (all non-AI tests)
                       + both AI integration tests have passed end-to-end
FAILED:                0 code failures in the final run
BLOCKED:               provider-dependent AI runs when Z.AI is overloaded (external);
                       password reset, RBAC, pagination, notifications not implemented
NOT TESTED:            none of the implemented features
```

## Evidence

| Artifact | Location |
|---|---|
| Test suite | `tests/e2e/*.spec.ts`, `tests/helpers/`, `playwright.config.ts` |
| Final regression log (69 passed) | `tests/reports/final-regression.txt` |
| Full-suite log (incl. AI) | `tests/reports/final-run.txt` |
| AI retry log | `tests/reports/agent-retry-run.txt` |
| HTML report | `tests/reports/html/index.html` |
| JSON results | `tests/reports/results.json` |
| Failure screenshots/videos/traces | `test-results/` |
| Responsive screenshots | `tests/reports/responsive-*.png` (24) |
| Eval output | `npm run eval` → `EvalResult` → `/dashboard/metrics` |

## What was tested

- **Authentication/session:** register, login (valid, wrong password, unknown user), logout, reload
  persistence, forged JWT rejection, protected page/API redirects, cookie flags, open-redirect
  refusal, password policy, duplicate email.
- **Every route:** all 9 dashboard pages, landing, auth pages, unknown URL (404), trajectory detail.
- **Rulebook:** create, read, edit, delete with confirmation; duplicate code; invalid code; DB
  verification after each step.
- **Uploads:** scanned invoice through the OCR wizard → DB → reconciliation table; duplicate invoice
  number; PO PDF text extraction → DB → compliance table.
- **Baselines:** reconciliation over the full ledger with filter-tab consistency; compliance scan
  with per-rule outcomes in the findings dialog.
- **AI agent (real GLM calls, no mocks):** reconciliation run → persisted verdict + trajectory;
  compliance run → per-rule cited findings. Provider outages are verified to produce a recorded run
  error, never a silent failure.
- **Review workflow:** approve/reject → underlying `MatchResult`/`ComplianceResult` updated, alias
  learned, rejection reason stored, legacy reference still displays evidence.
- **API contracts:** 200/400/401/404/409/422/429 and hostile-input handling.
- **Security:** XSS-safe rendering, private uploads, path traversal, anonymous file access, password
  hash never shipped, rate limiting.
- **Responsive:** 1440×1000, 1366×768, 768×1024, 390×844 with zero horizontal overflow; mobile
  sidebar overlay.
- **Browser health:** no console errors, page errors, failed requests or hydration mismatches on all
  main pages.

## Issues found (17) and fixed

### Critical (2)
1. Agent run crashed when the model returned the submit payload as a JSON string, discarding a
   completed investigation. → payload coercion + validation.
2. Review-queue rows stored invoice numbers/PO titles instead of record ids, so evidence could not
   load. → tools no longer write refs; run writes the real id; legacy rows repaired/deduplicated.

### High (5)
3. Review approve/reject only changed the queue row. → decisions now write through to the judged
   record, in a transaction, with reviewer/time/reason, and are idempotent.
4. Vendor aliases were re-guessed every run and effectively rejected even after human confirmation.
   → `VendorAlias` registry learned on approval, consulted by the baseline and the agent tool.
5. Uploaded invoice scans/PO PDFs were publicly served from `public/uploads`. → private storage +
   authenticated, path-whitelisted file route; existing files migrated.
6. Upload type validation trusted the client MIME type. → magic-byte checks + size limits.
7. No rate limiting on auth/agent/OCR/upload endpoints. → fixed-window limits with 429 +
   Retry-After.

### Medium (6)
8. Open redirect through `?next=` after login. → same-origin path validation.
9. Unknown invoice/document ids returned 500 with internal messages. → 404 + generic bodies +
   structured logs.
10. Rule deletion had no confirmation and could destroy findings; server actions lacked auth
    checks. → auth, counted confirmation dialog, atomic delete.
11. No 404/error/loading boundaries. → branded 404, dashboard error boundary, loading skeleton.
12. Horizontal overflow at 768/1366/390. → `min-w-0` sidebar inset, scrollable tabs.
13. Trajectory JSON export was documented but missing from the UI. → export action; downloaded JSON
    verified.

### Low (4)
14. Skipped compliance rules were silently dropped; unknown codes silently ignored. → stored as
    escalated `ambiguous`, unknown codes reported.
15. File-input hydration mismatch. → server-rendered caret style.
16. No health endpoint / structured logging. → `/api/health`, JSON logger.
17. Hardcoded model names in the UI disagreed with the configured model. → read from configuration.

## Database consistency

- Added `VendorAlias`, `MatchResult.reviewStatus/reviewedBy/reviewedAt/reviewNote`,
  `ComplianceResult.reviewStatus/reviewedBy/reviewedAt`, `ReviewItem.decisionNote` via additive
  migrations.
- Enforced `PolicyDocument.title` uniqueness at the database level (existing data had no
  duplicates).
- Repaired legacy review references (2 repaired, 3 duplicates merged, 1 orphan left with no target).
- QA data is namespaced (`QA-`) and cleaned up after every spec: 0 leftover QA invoices, documents
  or rules.
- Workspace after the run: 85 invoices, 80 payments, 12 rules, 22 POs, 126 match results, 516
  compliance findings, 12 review items (10 pending), 314 agent runs, 613 steps, 23 eval rows.

## Current stored metrics (`npm run eval`)

```
BASELINE reconciliation — accuracy 70.6% | FP rate 0% | partial handling N/A (correct 60/85)
AGENT    reconciliation — accuracy 75.6% | FP rate 16.7% | partial handling 33.3% (correct 31/41)
BASELINE compliance     — precision 25% | recall 42.9% (flagged 24, correct 6/14)
AGENT    compliance     — precision 35% | recall 100% (flagged 40, correct 14/14)
```

Agent numbers come from previously stored agent runs; rerun with `npm run eval -- --with-agent` to
refresh them with the current model.

## Verification commands

| Command | Result |
|---|---|
| `npm run typecheck` | pass |
| `npm run lint` | 0 errors (1 pre-existing warning in `scripts/test-ocr.ts`) |
| `npm run build` | pass (18 static pages, proxy registered) |
| `npm run eval` | pass (baseline over 85 invoices / 22 documents) |
| `npx playwright test --grep-invert "running the"` | **69/69 passed in 1.9m** |
| AI integration specs | both passed end-to-end in targeted runs; retried automatically when Z.AI is overloaded |

## Known limitations (not silently marked as passing)

- Z.AI provider availability is external: during one full run it returned "service temporarily
  overloaded". The agent tests now assert that such a failure is recorded as a run error and then
  skip, instead of pretending the integration worked.
- Single reviewer workspace (PRD scope): no roles, tenants or per-user data isolation.
- No password reset / email verification (no email provider).
- No server-side pagination or full-text search; tables render the whole dataset.
- No durable job queue, notifications, monitoring stack or backup automation; documented in
  `docs/PRODUCTION_CHECKLIST.md`.

## FINAL STATUS

**PASS** for the implemented application (69/69 regression tests, plus both AI integration paths
verified end-to-end). Production deployment remains gated by the checklist in
`docs/PRODUCTION_CHECKLIST.md`.
