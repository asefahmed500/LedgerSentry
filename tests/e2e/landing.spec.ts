import { expect, test } from "@playwright/test"

test.use({ storageState: { cookies: [], origins: [] } })

test.describe("public landing page", () => {
  test("hero, section anchors and the auth funnel all work", async ({ page }) => {
    await page.goto("/")
    await expect(page.getByRole("heading", { level: 1 })).toContainText(
      "Reconcile the books",
    )
    for (const href of ["/login", "/register"]) {
      await expect(page.locator(`a[href="${href}"]`).first()).toBeVisible()
    }
    for (const anchor of ["#features", "#agents-demo", "#metrics", "#how-it-works"]) {
      await expect(page.locator(`a[href="${anchor}"]`).first()).toBeAttached()
    }

    await page.locator('a[href="/register"]').first().click()
    await expect(page).toHaveURL(/\/register/)
    await expect(page.getByRole("heading", { name: "Create your account" })).toBeVisible()

    await page.getByRole("link", { name: "Sign in" }).first().click()
    await expect(page).toHaveURL(/\/login/)
  })

  test("the simulated agent demo replays a full trajectory", async ({ page }) => {
    await page.goto("/#agents-demo")
    const demo = page.locator("#agents-demo")
    await expect(demo).toBeVisible()
    await expect(demo.getByText("Verdict:")).toBeVisible({ timeout: 20_000 })
    await demo.getByRole("button", { name: "Replay" }).click()
    await expect(demo.getByText("Verdict:")).toBeVisible({ timeout: 20_000 })
  })
})
