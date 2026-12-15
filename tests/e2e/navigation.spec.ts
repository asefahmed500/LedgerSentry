import { expect, test } from "@playwright/test"

const PAGES = [
  { href: "/dashboard", heading: "Overview" },
  { href: "/dashboard/uploads", heading: "Upload documents" },
  { href: "/dashboard/policies", heading: "Policies" },
  { href: "/dashboard/reconciliation", heading: "Reconciliation" },
  { href: "/dashboard/compliance", heading: "Compliance" },
  { href: "/dashboard/reports", heading: "Reports" },
  { href: "/dashboard/review", heading: "Review queue" },
  { href: "/dashboard/trajectories", heading: "Trajectories" },
  { href: "/dashboard/metrics", heading: "Metrics" },
]

test.describe("navigation & information architecture", () => {
  test("every sidebar destination renders its page", async ({ page }) => {
    await page.goto("/dashboard")
    for (const item of PAGES) {
      await page.locator(`a[href="${item.href}"]`).first().click()
      await expect(page).toHaveURL(new RegExp(`${item.href.replace("/", "\\/")}$`))
      await expect(page.getByRole("heading", { name: item.heading }).first()).toBeVisible()
    }
  })

  test("the active sidebar item is marked for the current route", async ({ page }) => {
    await page.goto("/dashboard/policies")
    const active = page.locator('[data-slot="sidebar-menu-button"][data-active]')
    await expect(active).toHaveCount(1)
    await expect(active).toContainText("Policies")
  })

  test("deep links render directly (no client-side redirect required)", async ({ page }) => {
    await page.goto("/dashboard/trajectories")
    await expect(page.getByRole("heading", { name: "Trajectories" })).toBeVisible()
  })

  test("an unknown route returns the 404 page", async ({ page }) => {
    const res = await page.goto("/this-route-does-not-exist")
    expect(res?.status()).toBe(404)
    await expect(page.getByText(/not found|404/i).first()).toBeVisible()
  })

  test("signed-in users are bounced away from auth pages", async ({ page }) => {
    await page.goto("/login")
    await expect(page).toHaveURL(/\/dashboard$/)
  })
})
