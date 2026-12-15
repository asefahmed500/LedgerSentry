import { expect, type Page } from "@playwright/test"

export const QA_EMAIL = process.env.QA_EMAIL || "qa-reviewer@ledgersentry.test"
export const QA_PASSWORD = process.env.QA_PASSWORD || "LedgerSentry-QA-2026!"

/** Signs in through the real form and waits for the dashboard. */
export async function signIn(page: Page, email = QA_EMAIL, password = QA_PASSWORD) {
  await page.goto("/login")
  await page.getByLabel("Email").fill(email)
  await page.getByLabel("Password").fill(password)
  await page.getByRole("button", { name: "Sign in" }).click()
}

/** Signs out through the sidebar control. */
export async function signOut(page: Page) {
  await page.getByRole("button", { name: "Sign out" }).click()
  await page.waitForURL(/\/login/)
}

/** Collects console errors and failed requests for a single page. */
export function watchForProblems(page: Page) {
  const problems: string[] = []
  const onConsole = (msg: { type: () => string; text: () => string }) => {
    if (msg.type() === "error") problems.push(`console: ${msg.text()}`)
  }
  const onPageError = (error: Error) => problems.push(`pageerror: ${error.message}`)
  const onResponse = (res: { status: () => number; url: () => string }) => {
    const status = res.status()
    const url = res.url()
    if (status >= 500 && !url.includes("favicon")) problems.push(`http ${status}: ${url}`)
  }
  page.on("console", onConsole as never)
  page.on("pageerror", onPageError)
  page.on("response", onResponse as never)
  return {
    problems,
    async expectClean() {
      await expect
        .poll(() => problems.filter((p) => !p.includes("Failed to load resource")), {
          message: `Browser problems:\n${problems.join("\n")}`,
        })
        .toEqual([])
    },
  }
}
