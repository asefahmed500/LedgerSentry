import { expect, test } from "@playwright/test"

import { cleanupQaRules, disconnectDb, getDefaultOrgId, prisma, qaSuffix } from "../helpers/db"

const suffix = qaSuffix()
const CODE = `QA-${suffix}`
let orgId: string

test.describe("rulebook CRUD with server-side validation", () => {
  test.beforeEach(async () => {
    await cleanupQaRules()
    orgId = await getDefaultOrgId()
  })

  test.afterAll(async () => {
    await cleanupQaRules()
    await disconnectDb()
  })

  test("a rule can be created, edited, and deleted through the UI", async ({ page }) => {
    await page.goto("/dashboard/policies")
    await page.getByRole("button", { name: "New rule" }).click()
    await page.locator("#rule-code").fill(CODE)
    await page.locator("#rule-description").fill("QA rule: payment terms must not exceed 30 days.")
    await page.locator("#rule-keywords").fill("net 30, 30 days")
    await page.getByRole("button", { name: "Create rule" }).click()

    const row = page.getByRole("row").filter({ hasText: CODE })
    await expect(row).toBeVisible()

    const created = await prisma.rule.findFirst({ where: { code: CODE, orgId } })
    expect(created).not.toBeNull()
    expect(created!.keywords).toEqual(["net 30", "30 days"])

    await row.getByRole("button", { name: `Edit ${CODE}` }).click()
    await page
      .locator("#rule-description")
      .fill("QA rule updated: payment terms must not exceed 45 days.")
    await page.getByRole("button", { name: "Save changes" }).click()
    await expect(row).toContainText("must not exceed 45 days")

    const updated = await prisma.rule.findFirst({ where: { code: CODE, orgId } })
    expect(updated!.description).toContain("45 days")

    await row.getByRole("button", { name: `Delete ${CODE}` }).click()
    const confirm = page.getByRole("alertdialog")
    await expect(confirm).toContainText(`Delete rule ${CODE}?`)
    await confirm.getByRole("button", { name: "Cancel" }).click()
    await expect(row).toBeVisible()

    await row.getByRole("button", { name: `Delete ${CODE}` }).click()
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Delete rule" })
      .click()
    await expect(row).toHaveCount(0)

    await expect
      .poll(async () => prisma.rule.findFirst({ where: { code: CODE, orgId } }))
      .toBeNull()
  })

  test("duplicate codes are rejected by the server, not just the form", async ({ page }) => {
    await page.goto("/dashboard/policies")
    await page.getByRole("button", { name: "New rule" }).click()
    await page.locator("#rule-code").fill(CODE)
    await page.locator("#rule-description").fill("First")
    await page.getByRole("button", { name: "Create rule" }).click()
    await expect(page.getByRole("row").filter({ hasText: CODE })).toBeVisible()

    await page.getByRole("button", { name: "New rule" }).click()
    await page.locator("#rule-code").fill(CODE)
    await page.locator("#rule-description").fill("Second")
    await page.getByRole("button", { name: "Create rule" }).click()
    await expect(page.getByText(`A rule with code ${CODE} already exists.`)).toBeVisible()

    expect(await prisma.rule.count({ where: { code: CODE, orgId } })).toBe(1)
  })

  test("invalid input is rejected with a business message", async ({ page }) => {
    await page.goto("/dashboard/policies")
    await page.getByRole("button", { name: "New rule" }).click()
    await page.locator("#rule-code").fill("not a valid code!")
    await page.locator("#rule-description").fill("desc")
    await page.getByRole("button", { name: "Create rule" }).click()
    await expect(page.getByText(/Code must be 1-20 characters/)).toBeVisible()
    expect(await prisma.rule.count({ where: { code: "not a valid code!", orgId } })).toBe(0)
  })
})
