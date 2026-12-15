import { expect, test } from "@playwright/test"

import { disconnectDb, getDefaultOrgId, prisma } from "../helpers/db"

let orgId: string

test.beforeAll(async () => {
  orgId = await getDefaultOrgId()
})

test.describe.configure({ timeout: 600_000 })

test.describe("reconciliation workspace", () => {
  test("baseline run covers the ledger and filter tabs stay consistent", async ({ page }) => {
    await page.goto("/dashboard/reconciliation")
    const runButton = page.getByRole("button", { name: "Run baseline" })
    await runButton.click()
    await expect(runButton).toBeEnabled()

    const triggers = page.locator('[data-slot="tabs-trigger"]')
    const counts: Record<string, number> = {}
    for (const text of await triggers.allInnerTexts()) {
      const [name, count] = text.trim().split(/\s+/)
      counts[name] = Number(count)
    }
    expect(counts.all).toBeGreaterThan(0)
    expect(counts.matched + counts.partial + counts.unmatched).toBe(counts.all)

    await triggers.filter({ hasText: "unmatched" }).click()
    const dataRows = page.locator('[data-slot="table-body"] [data-slot="table-row"]')
    await expect(dataRows).toHaveCount(counts.unmatched)
  })

  test("invoice details expose the ledger record and the agent evidence", async ({
    page,
  }) => {
    await page.goto("/dashboard/reconciliation")
    await page.getByRole("button", { name: "Details" }).first().click()
    const dialog = page.getByRole("dialog")
    await expect(dialog).toBeVisible()
    await expect(dialog.getByText(/Invoice details/)).toBeVisible()
    await expect(dialog.getByText("Vendor").or(dialog.getByText("Status")).first()).toBeVisible()
    await page.keyboard.press("Escape")
    await expect(dialog).toBeHidden()
  })

  test("running the agent persists a verdict and a trajectory", async ({ page }) => {
    test.skip(!process.env.ZHIPU_API_KEY, "No Z.AI API key configured")
    await page.goto("/dashboard/reconciliation")

    // A previous attempt may still be running server-side; never collide with it.
    const busyRuns = await prisma.agentRun.findMany({
      where: { kind: "reconciliation", status: "running" },
      select: { inputRef: true },
    })
    const busyNumbers = new Set(
      (
        await prisma.invoice.findMany({
          where: { id: { in: busyRuns.map((r) => r.inputRef) } },
          select: { number: true },
        })
      ).map((i) => i.number),
    )

    const rows = page
      .locator('[data-slot="table-body"] [data-slot="table-row"]')
      .filter({ has: page.getByRole("button", { name: "Run agent" }) })
    let runButton = rows.first().getByRole("button", { name: "Run agent" })
    let invoiceNumber = (await rows.first().locator("td").first().innerText()).trim()
    for (let i = 0; i < (await rows.count()); i++) {
      const candidate = rows.nth(i)
      const number = (await candidate.locator("td").first().innerText()).trim()
      if (!busyNumbers.has(number)) {
        runButton = candidate.getByRole("button", { name: "Run agent" })
        invoiceNumber = number
        break
      }
    }

    const [response] = await Promise.all([
      page.waitForResponse(
        (res) =>
          res.url().includes("/api/agents/reconcile") &&
          res.request().method() === "POST",
        { timeout: 420_000 },
      ),
      runButton.click(),
    ])
    const body = await response.json()

    if (response.status() !== 200) {
      // The provider can be unavailable. What must never happen is a silent
      // failure: the run is recorded with an error the operator can inspect.
      const invoice = await prisma.invoice.findFirst({ where: { number: invoiceNumber, orgId } })
      const run = await prisma.agentRun.findFirst({
        where: { kind: "reconciliation", inputRef: invoice!.id },
        orderBy: { startedAt: "desc" },
      })
      expect(run?.status).toBe("error")
      expect(run?.error).toBeTruthy()
      test.skip(true, `Z.AI provider unavailable: ${run?.error}`)
      return
    }

    expect(body.ok).toBe(true)
    expect(typeof body.output.explanation).toBe("string")
    expect(body.output.invoiceNumber).toBe(invoiceNumber)

    await expect(
      page
        .locator('[data-slot="table-body"] [data-slot="table-row"]')
        .filter({ hasText: invoiceNumber })
        .getByText(/\d+%/)
        .first(),
    ).toBeVisible({ timeout: 30_000 })

    await page.goto("/dashboard/trajectories")
    await expect(
      page.getByRole("row").filter({ hasText: invoiceNumber }).first(),
    ).toBeVisible()
  })

  test.afterAll(async () => {
    await disconnectDb()
  })
})
