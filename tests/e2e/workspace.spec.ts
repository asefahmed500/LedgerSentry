import { expect, test } from "@playwright/test"
import fs from "node:fs/promises"

test.describe("workspace pages read real data", () => {
  test("overview shows live counters and quick actions navigate", async ({ page }) => {
    await page.goto("/dashboard")
    await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible()
    for (const label of ["Invoices", "Payments", "Pending reviews", "Agent runs"]) {
      await expect(page.getByText(label, { exact: true }).first()).toBeVisible()
    }
    await page.getByRole("link", { name: "Reconciliation" }).first().click()
    await expect(page).toHaveURL(/\/dashboard\/reconciliation$/)
  })

  test("reports renders persisted agent findings, not placeholders", async ({ page }) => {
    await page.goto("/dashboard/reports")
    await expect(page.getByRole("heading", { name: "Reports", exact: true })).toBeVisible()
    await expect(page.getByRole("heading", { name: "Reconciliation reports" })).toBeVisible()
    await expect(page.getByRole("heading", { name: "Compliance reports" })).toBeVisible()
    const rows = page.getByRole("row")
    expect(await rows.count()).toBeGreaterThan(1)
  })

  test("trajectory detail shows logged steps and exports real JSON", async ({ page }) => {
    await page.goto("/dashboard/trajectories")
    await page.locator('a[href^="/dashboard/trajectories/"]').first().click()
    await expect(page.getByRole("heading", { name: "Trajectory" })).toBeVisible()

    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.locator('a[href^="/api/trajectories/"]').first().click(),
    ])
    expect(download.suggestedFilename()).toMatch(/^trajectory-/)
    const filePath = await download.path()
    const payload = JSON.parse(await fs.readFile(filePath!, "utf8"))
    expect(payload.id).toBeTruthy()
    expect(Array.isArray(payload.steps)).toBe(true)
  })

    test("metrics renders the stored eval comparison", async ({ page }) => {
    await page.goto("/dashboard/metrics")
    await expect(page.getByRole("heading", { name: "Metrics" })).toBeVisible()
    for (const label of [
      "Match accuracy",
      "False-positive rate",
      "Partial/batch handling",
      "Compliance precision",
      "Compliance recall",
    ]) {
      await expect(page.getByRole("row").filter({ hasText: label })).toBeVisible()
    }
  })

  test("the PO PDF viewer renders a real page in the compliance dialog", async ({ page }) => {
    await page.goto("/dashboard/compliance")
    const pdfButton = page.getByRole("button", { name: /^View PDF of/ }).first()
    await expect(pdfButton).toBeVisible()
    await pdfButton.click()
    const dialog = page.getByRole("dialog")
    await expect(dialog).toBeVisible()
    await expect(dialog.locator("canvas").first()).toBeVisible({ timeout: 30_000 })
  })
})
