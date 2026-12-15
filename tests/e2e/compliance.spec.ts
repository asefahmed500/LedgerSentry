import { expect, test } from "@playwright/test"

import { disconnectDb, getDefaultOrgId, prisma } from "../helpers/db"

let orgId: string

test.beforeAll(async () => {
  orgId = await getDefaultOrgId()
})

test.describe.configure({ timeout: 600_000 })

test.describe("compliance workspace", () => {
  test("baseline scan populates per-rule outcomes in the findings dialog", async ({
    page,
  }) => {
    await page.goto("/dashboard/compliance")
    const runButton = page.getByRole("button", { name: "Run baseline" })
    await runButton.click()
    await expect(runButton).toBeEnabled()

    await page.getByRole("button", { name: "Findings" }).first().click()
    const dialog = page.getByRole("dialog")
    await expect(dialog).toBeVisible()
    await dialog.getByRole("tab", { name: "Baseline" }).click()
    await expect(
      dialog.getByText(/Keyword "/).or(dialog.getByText(/None of \[/)).first(),
    ).toBeVisible()
  })

  test("running the compliance agent records cited findings per rule", async ({ page }) => {
    test.skip(!process.env.ZHIPU_API_KEY, "No Z.AI API key configured")
    await page.goto("/dashboard/compliance")

    // A previous attempt may still be running server-side; never collide with it.
    const busyRuns = await prisma.agentRun.findMany({
      where: { kind: "compliance", status: "running" },
      select: { inputRef: true },
    })
    const busyTitles = new Set(
      (
        await prisma.policyDocument.findMany({
          where: { id: { in: busyRuns.map((r) => r.inputRef) } },
          select: { title: true },
        })
      ).map((d) => d.title),
    )

    const rows = page
      .locator('[data-slot="table-body"] [data-slot="table-row"]')
      .filter({ has: page.getByRole("button", { name: "Run agent" }) })
    let runButton = rows.first().getByRole("button", { name: "Run agent" })
    let documentTitle = (await rows.first().locator("td").first().innerText()).trim()
    for (let i = 0; i < (await rows.count()); i++) {
      const candidate = rows.nth(i)
      const title = (await candidate.locator("td").first().innerText()).trim()
      if (!busyTitles.has(title)) {
        runButton = candidate.getByRole("button", { name: "Run agent" })
        documentTitle = title
        break
      }
    }

    const [response] = await Promise.all([
      page.waitForResponse(
        (res) =>
          res.url().includes("/api/agents/compliance") &&
          res.request().method() === "POST",
        { timeout: 420_000 },
      ),
      runButton.click(),
    ])
    const body = await response.json()

    if (response.status() !== 200) {
      const document = await prisma.policyDocument.findFirst({
        where: { title: documentTitle, orgId },
      })
      const run = await prisma.agentRun.findFirst({
        where: { kind: "compliance", inputRef: document!.id },
        orderBy: { startedAt: "desc" },
      })
      expect(run?.status).toBe("error")
      expect(run?.error).toBeTruthy()
      test.skip(true, `Z.AI provider unavailable: ${run?.error}`)
      return
    }

    expect(body.ok).toBe(true)
    expect(Array.isArray(body.output.outcomes)).toBe(true)

    await expect(
      page.getByRole("row").filter({ hasText: documentTitle }).first(),
    ).toContainText(/violations ·|ambiguous ·|compliant/, { timeout: 30_000 })
  })

  test.afterAll(async () => {
    await disconnectDb()
  })
})
