import type { Prisma } from "@/generated/client"

export const ACCOUNT_TYPES = ["asset", "liability", "equity", "income", "expense"] as const
export type AccountType = (typeof ACCOUNT_TYPES)[number]

export interface DefaultAccount {
  code: string
  name: string
  type: AccountType
  normalBalance: "debit" | "credit"
}

/** A small-business chart of accounts, in the Tally-style group/ledger shape. */
export const DEFAULT_CHART_OF_ACCOUNTS: DefaultAccount[] = [
  { code: "1000", name: "Cash", type: "asset", normalBalance: "debit" },
  { code: "1010", name: "Bank", type: "asset", normalBalance: "debit" },
  { code: "1100", name: "Accounts Receivable", type: "asset", normalBalance: "debit" },
  { code: "1200", name: "Inventory", type: "asset", normalBalance: "debit" },
  { code: "1300", name: "Prepaid Expenses", type: "asset", normalBalance: "debit" },
  { code: "2000", name: "Accounts Payable", type: "liability", normalBalance: "credit" },
  { code: "2100", name: "VAT Payable", type: "liability", normalBalance: "credit" },
  { code: "2200", name: "Accrued Expenses", type: "liability", normalBalance: "credit" },
  { code: "3000", name: "Owner's Equity", type: "equity", normalBalance: "credit" },
  { code: "3100", name: "Retained Earnings", type: "equity", normalBalance: "credit" },
  { code: "4000", name: "Sales Revenue", type: "income", normalBalance: "credit" },
  { code: "4100", name: "Other Income", type: "income", normalBalance: "credit" },
  { code: "5000", name: "Cost of Goods Sold", type: "expense", normalBalance: "debit" },
  { code: "5100", name: "Rent Expense", type: "expense", normalBalance: "debit" },
  { code: "5200", name: "Salaries Expense", type: "expense", normalBalance: "debit" },
  { code: "5300", name: "Utilities Expense", type: "expense", normalBalance: "debit" },
  { code: "5400", name: "Professional Fees", type: "expense", normalBalance: "debit" },
  { code: "5500", name: "Bank Charges", type: "expense", normalBalance: "debit" },
  { code: "5900", name: "Miscellaneous Expense", type: "expense", normalBalance: "debit" },
]

export function normalBalanceFor(type: string): "debit" | "credit" {
  return type === "asset" || type === "expense" ? "debit" : "credit"
}

export async function seedChartOfAccounts(
  client: Prisma.TransactionClient,
  orgId: string,
) {
  await client.account.createMany({
    data: DEFAULT_CHART_OF_ACCOUNTS.map((account) => ({ ...account, orgId })),
    skipDuplicates: true,
  })
}
