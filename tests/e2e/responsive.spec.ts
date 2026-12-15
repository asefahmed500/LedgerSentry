import { expect, test } from "@playwright/test"

const viewports = [
  { name: "desktop-1440", width: 1440, height: 1000 },
  { name: "laptop-1366", width: 1366, height: 768 },
  { name: "tablet-768", width: 768, height: 1024 },
  { name: "mobile-390", width: 390, height: 844 },
] as const

const routes = [
  "/",
  "/dashboard",
  "/dashboard/reconciliation",
  "/dashboard/compliance",
  "/dashboard/uploads",
  "/dashboard/review",
] as const

test.describe("responsive layout", () => {
  for (const viewport of viewports) {
    test(`no horizontal overflow at ${viewport.name}`, async ({ page }) => {
      await page.setViewportSize({ width: viewport.width, height: viewport.height })
      for (const route of routes) {
        await page.goto(route)
        await expect(page.locator("body")).toBeVisible()
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth,
        )
        expect(overflow, `${route} overflows by ${overflow}px at ${viewport.name}`).toBeLessThanOrEqual(1)
        await page.screenshot({
          path: `tests/reports/responsive-${viewport.name}-${route.replace(/\//g, "-").replace(/^-/, "") || "home"}.png`,
          fullPage: true,
        })
      }
    })
  }

  test("the mobile sidebar opens as an overlay with every destination", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto("/dashboard")
    await page.waitForLoadState("networkidle")
    const overlay = page.locator('[data-mobile="true"]')
    await expect(async () => {
      await page.locator('[data-slot="sidebar-trigger"]').click()
      await expect(overlay).toBeVisible({ timeout: 2500 })
    }).toPass()
    for (const label of ["Overview", "Uploads", "Policies", "Reconciliation", "Compliance", "Reports", "Review queue", "Trajectories", "Metrics"]) {
      await expect(overlay.getByRole("link", { name: label, exact: true })).toBeVisible()
    }
    await overlay.getByRole("link", { name: "Policies", exact: true }).click()
    await expect(page).toHaveURL(/\/dashboard\/policies$/)
  })
})
