# Tally Gap Analysis

Researched against TallyPrime's published feature set (accounting, GST, inventory, banking,
payroll, multi-company, users, audit trail, reports, e-invoicing) and mapped to what LedgerSentry
actually implements today. Status means "verified in this repository", not "on the roadmap".

## What Tally does

TallyPrime is a double-entry accounting and business-management product: groups and ledgers,
voucher entry (payment, receipt, contra, journal, sales, purchase, debit/credit note), bill-wise
receivables/payables, cost centres and budgets, inventory with stock items and godowns, GST
computation and filing (GSTR-1/3B/9, e-invoice, e-way bill), banking (including connected banking),
payroll, multi-company operation, user roles, an always-on Edit Log audit trail, and a deep report
set (day book, ledger, trial balance, P&L, balance sheet, outstanding ageing, ratio analysis,
cash flow). It is traditionally offline-first (desktop), with TallyPrime cloud access.

## What LedgerSentry has now

| Area | TallyPrime | LedgerSentry | Status |
|---|---|---|---|
| Double-entry core | Balanced vouchers, groups + ledgers | Balanced, immutable journal entries with reversal, closed books, per-tenant chart of accounts | **Partial** (flat account types, no hierarchical groups) |
| Voucher types | Payment, receipt, contra, journal, sales, purchase, debit/credit note | General journal + auto-posted sales invoice and payment receipt | **Partial** |
| Bill-wise tracking | Invoice-level outstanding per party | Invoice ↔ payment matching with partial/batch detection | **Partial** (no bill-wise ledger allocation UI) |
| Receivables / payables | Outstanding reports, ageing | Reconciliation agent, review queue, AR account | **Partial** (no ageing report) |
| Inventory | Stock items, godowns, stock valuation | None | **Missing** |
| GST / VAT | Tax ledgers, returns, e-invoice, e-way | VAT Payable account exists; no tax engine or filing | **Missing** |
| Banking | Bank book, reconciliation, connected banking | Cash/bank posting from approved payments; no bank statement import/reconciliation | **Partial** |
| Payroll | Payroll module | None | **Missing** |
| Cost centres / budgets | Yes | None | **Missing** |
| Fixed assets / depreciation | Yes | None | **Missing** |
| Audit trail | Mandatory Edit Log of all changes | Immutable journals + reversal, agent step log, review decisions with reviewer/note | **Partial** (masters can still be edited) |
| Multi-company | Multiple companies in one install | Multi-tenant workspaces, switcher, per-workspace data isolation | **Implemented** |
| Users & roles | Security levels / roles | owner, admin, accountant, viewer enforced server-side | **Implemented** (no per-report ACLs) |
| Reports | Day book, ledger, TB, P&L, BS, cash flow, ratios, ageing | Trial balance, P&L, balance sheet, general ledger | **Partial** |
| Statements | Tax audit, statutory, comparative periods | Single-period only, no comparatives | **Partial** |
| Document control | Attachments | Invoice/PO uploads, OCR, private file serving | **Implemented** (differentiator) |
| Contract compliance | Not a Tally feature | Rulebook + agent clause citations + review queue | **Differentiator** |
| Offline | Desktop-first | Web only | **Missing** |
| Printing / vouchers | Full print engine | None | **Missing** |
| Data import/export | Tally XML, CSV, Excel | Trajectory JSON export only | **Partial** |
| E-invoicing / e-way | Yes | None | **Missing** |
| SaaS billing | Licensed desktop / cloud subscription | `plan` field only; no payment integration | **Missing** |
| Notifications | Email/print-oriented | None | **Missing** |
| Mobile | Companion apps | Responsive web UI only | **Partial** |

## Honest assessment

LedgerSentry is **not** yet a full Tally alternative. It is a reconciliation-first finance-ops
workspace with a real, enforced double-entry accounting core and a SaaS tenancy model, plus
document-reconciliation and procurement-compliance capabilities that Tally does not provide. The
missing pieces are mostly statutory/tax, inventory, payroll, offline desktop, printing and the long
tail of reports.

## Recommended next milestones

### P0 — make the books trustworthy at SME scale
1. **Voucher-type workflows** (sales, purchase, receipt, payment, contra, credit/debit note) with
   dedicated numbering and posting rules, instead of relying on the generic journal.
2. **Bill-wise allocation**: track outstanding per invoice and per party; ageing report
   (0-30/31-60/61-90/90+).
3. **Bank statement import + reconciliation** (CSV first, then bank APIs) and a bank book.
4. **Opening balances** and a guided migration/import (CSV/Excel, then Tally XML).
5. **Comparative reports** (month-over-month, year-to-date, prior period) and a day book.

### P1 — statutory and operational parity
6. **GST/VAT engine** for Bangladesh (VAT registers, Mushak-6.3/9.1 style outputs, input credit)
   before attempting India GST; each jurisdiction needs its own rules and filing formats.
7. **Inventory**: items, godowns, stock valuation, COGS posting.
8. **Payroll**: employees, salary structures, payslips, posting to expense/liability.
9. **Print/PDF vouchers and statements**, with the company header and numbering.
10. **Fixed assets and depreciation schedules.**

### P2 — SaaS maturity
11. **Billing**: Stripe/Razorpay subscriptions, plan entitlements (seats, documents, agent runs),
    invoices, dunning. The `plan` field and role model are the integration points.
12. **Audit log of master-data changes** (accounts, rules, members) to close the audit-trail gap.
13. **Notifications** (email/in-app) for review escalations, failed agent runs and book closing.
14. **Per-report / per-module permissions** beyond the four roles.
15. **Data export** (full workspace JSON/CSV) and import; backup/restore.
16. **Offline/PWA** or a desktop wrapper if the target market needs offline-first operation.

Each of these is a product-sized workstream; none should be faked with a static screen.
