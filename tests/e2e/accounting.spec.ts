import { expect, test, type Page } from "@playwright/test"

import { disconnectDb, getDefaultOrgId, prisma, qaSuffix } from "../helpers/db"

const suffix = qaSuffix()
const MEMO = `QA journal ${suffix}`
let orgId: string

async function chooseAccount(page: Page, index: number, label: string) {
  await page.locator(`#line-account-${index}`).click()
  await page.getByRole("option", { name: label }).click()
}

async function fillEntry(
  page: Page,
  options?: { debit?: string; credit?: string; memo?: string },
) {
  await page.getByRole("button", { name: "New entry" }).click()
  await page.locator("#entry-memo").fill(options?.memo ?? MEMO)
  await chooseAccount(page, 0, "1000 · Cash")
  await page.locator("#line-debit-0").fill(options?.debit ?? "1234.56")
  await chooseAccount(page, 1, "4000 · Sales Revenue")
  await page.locator("#line-credit-1").fill(options?.credit ?? "1234.56")
}

test.describe("double-entry accounting", () => {
  test.beforeAll(async () => {
    orgId = await getDefaultOrgId()
  })

  test.afterEach(async () => {
    await prisma.journalEntry.deleteMany({ where: { orgId, memo: { startsWith: "QA " } } })
    await prisma.journalEntry.deleteMany({
      where: { orgId, memo: { startsWith: "Reversal of: QA " } },
    })
    await prisma.organization.update({
      where: { id: orgId },
      data: { booksLockedThrough: null },
    })
  })

  test.afterAll(async () => {
    await disconnectDb()
  })

  test("a balanced voucher posts, appears in the reports, and can be reversed", async ({
    page,
  }) => {
    await page.goto("/dashboard/accounting/journal")
    await fillEntry(page)
    await page.getByRole("button", { name: "Post entry" }).click()
    await expect(page.getByText(/Entry posted:/)).toBeVisible()

    const entry = await prisma.journalEntry.findFirst({
      where: { orgId, memo: MEMO },
      include: { lines: true },
    })
    expect(entry).not.toBeNull()
    expect(entry!.lines).toHaveLength(2)
    const debit = entry!.lines.reduce((sum, line) => sum + Number(line.debit), 0)
    const credit = entry!.lines.reduce((sum, line) => sum + Number(line.credit), 0)
    expect(debit).toBe(1234.56)
    expect(credit).toBe(1234.56)

    await page.goto("/dashboard/accounting/reports")
    await expect(page.getByText("balanced").first()).toBeVisible()
    await page.getByLabel("Account").selectOption({ label: "1000 · Cash" })
    await page.getByRole("button", { name: "Open ledger" }).click()
    await expect(page.getByRole("row").filter({ hasText: MEMO })).toContainText("1,234.56")

    await page.goto("/dashboard/accounting/journal")
    const details = page.locator("details").filter({ hasText: MEMO })
    await details.locator("summary").click()
    await details.getByRole("button", { name: "Reverse" }).click()
    await page.getByRole("button", { name: "Post reversal" }).click()
    await expect(page.getByText(/Reversed by entry/)).toBeVisible()

    const reversal = await prisma.journalEntry.findFirst({
      where: { orgId, memo: `Reversal of: ${MEMO}` },
    })
    expect(reversal?.reversalOfId).toBe(entry!.id)
    const original = await prisma.journalEntry.findUnique({ where: { id: entry!.id } })
    expect(original?.status).toBe("reversed")
  })

  test("an unbalanced voucher cannot be posted", async ({ page }) => {
    await page.goto("/dashboard/accounting/journal")
    await fillEntry(page, { debit: "1000", credit: "900" })
    await expect(page.getByRole("button", { name: "Post entry" })).toBeDisabled()
    await expect(page.getByText("unbalanced")).toBeVisible()
    expect(await prisma.journalEntry.count({ where: { orgId, memo: MEMO } })).toBe(0)
  })

  test("closed books refuse a new entry with a clear message", async ({ page }) => {
    await prisma.organization.update({
      where: { id: orgId },
      data: { booksLockedThrough: new Date() },
    })
    await page.goto("/dashboard/accounting/journal")
    await fillEntry(page)
    await page.getByRole("button", { name: "Post entry" }).click()
    await expect(page.getByText(/books are closed/i).first()).toBeVisible()
    expect(await prisma.journalEntry.count({ where: { orgId, memo: MEMO } })).toBe(0)
  })
})
