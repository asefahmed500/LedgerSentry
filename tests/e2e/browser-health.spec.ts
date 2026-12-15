import { test } from "@playwright/test"

import { watchForProblems } from "../helpers/ui"

const ROUTES = [
  "/",
  "/dashboard",
  "/dashboard/uploads",
  "/dashboard/policies",
  "/dashboard/reconciliation",
  "/dashboard/compliance",
  "/dashboard/reports",
  "/dashboard/review",
  "/dashboard/trajectories",
  "/dashboard/metrics",
  "/dashboard/accounting",
  "/dashboard/accounting/journal",
  "/dashboard/accounting/accounts",
  "/dashboard/accounting/reports",
  "/dashboard/settings",
]

/**
 * Every page must render without JavaScript errors, unhandled rejections,
 * failed requests or hydration mismatches.
 */
test.describe("browser health", () => {
  for (const route of ROUTES) {
    test(`no browser errors on ${route}`, async ({ page }) => {
      const watcher = watchForProblems(page)
      await page.goto(route)
      await page.waitForLoadState("networkidle")
      await watcher.expectClean()
    })
  }
})
