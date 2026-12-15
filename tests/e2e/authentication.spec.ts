import { expect, test } from "@playwright/test"

import { QA_EMAIL, QA_PASSWORD } from "../helpers/ui"

test.describe("authentication & session lifecycle", () => {
  test.describe("anonymous visitor", () => {
    test.use({ storageState: { cookies: [], origins: [] } })

    test("protected page redirects to login with a return path", async ({ page }) => {
      await page.goto("/dashboard/reconciliation")
      await expect(page).toHaveURL(/\/login\?next=%2Fdashboard%2Freconciliation/)
      await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible()
    })

    test("protected API answers 401 JSON instead of HTML", async ({ request }) => {
      const res = await request.post("/api/baseline/reconcile")
      expect(res.status()).toBe(401)
      expect(await res.json()).toMatchObject({ ok: false })
    })

    test("login rejects a wrong password without leaking which field failed", async ({
      page,
    }) => {
      await page.goto("/login")
      await page.getByLabel("Email").fill(QA_EMAIL)
      await page.getByLabel("Password").fill("definitely-not-the-password")
      await page.getByRole("button", { name: "Sign in" }).click()
      await expect(page.getByText("Invalid email or password")).toBeVisible()
      await expect(page).toHaveURL(/\/login/)
    })

    test("login rejects unknown accounts with the same message", async ({ page }) => {
      await page.goto("/login")
      await page.getByLabel("Email").fill(`ghost-${Date.now()}@ledgersentry.test`)
      await page.getByLabel("Password").fill("whatever-password-1")
      await page.getByRole("button", { name: "Sign in" }).click()
      await expect(page.getByText("Invalid email or password")).toBeVisible()
    })

    test("register enforces the password policy server-side", async ({ page }) => {
      await page.goto("/register")
      await page.getByLabel("Name").fill("QA Short")
      await page.getByLabel("Email").fill(`qa-short-${Date.now()}@ledgersentry.test`)
      await page.getByLabel("Password").fill("short")
      await page.getByRole("button", { name: "Create account" }).click()
      await expect(page.getByText("Password must be 8-128 characters")).toBeVisible()
    })

    test("register rejects a duplicate email with 409 semantics", async ({ page }) => {
      await page.goto("/register")
      await page.getByLabel("Name").fill("QA Duplicate")
      await page.getByLabel("Email").fill(QA_EMAIL)
      await page.getByLabel("Password").fill(QA_PASSWORD)
      await page.getByRole("button", { name: "Create account" }).click()
      await expect(
        page.getByText("An account with this email already exists"),
      ).toBeVisible()
    })

    test("a forged session cookie is rejected", async ({ context, page }) => {
      await context.addCookies([
        {
          name: "ls_session",
          value: "not.a.real.jwt",
          domain: "localhost",
          path: "/",
        },
      ])
      await page.goto("/dashboard")
      await expect(page).toHaveURL(/\/login/)
    })

    test("login does not honor an external next= redirect (open redirect)", async ({
      page,
    }) => {
      await page.goto("/login?next=https%3A%2F%2Fexample.com")
      await page.getByLabel("Email").fill(QA_EMAIL)
      await page.getByLabel("Password").fill(QA_PASSWORD)
      await page.getByRole("button", { name: "Sign in" }).click()
      await expect(page).toHaveURL(/\/dashboard$/)
    })
  })

  test("a signed-in session survives a full page reload", async ({ page }) => {
    await page.goto("/dashboard")
    await page.reload()
    await expect(page).toHaveURL(/\/dashboard$/)
    await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible()
  })

  test("the session cookie is httpOnly and sameSite=lax", async ({ context }) => {
    const cookies = await context.cookies()
    const session = cookies.find((c) => c.name === "ls_session")
    expect(session).toBeTruthy()
    expect(session!.httpOnly).toBe(true)
    expect(session!.sameSite).toBe("Lax")
  })

  test("logout clears the session and re-locks the dashboard", async ({ page }) => {
    await page.goto("/dashboard")
    await page.getByRole("button", { name: "Sign out" }).click()
    await expect(page).toHaveURL(/\/login/)
    await page.goto("/dashboard")
    await expect(page).toHaveURL(/\/login/)
  })
})
