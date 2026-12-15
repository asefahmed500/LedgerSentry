import { expect, test } from "@playwright/test"

import { disconnectDb, getDefaultOrgId, prisma, qaSuffix } from "../helpers/db"

const suffix = qaSuffix()
let orgA: string
const userIds: string[] = []
const orgIds: string[] = []

async function registerUser(
  context: import("@playwright/test").BrowserContext,
  email: string,
  name: string,
) {
  const res = await context.request.post("/api/auth/register", {
    data: { name, email, password: "Tenant-QA-Password-1!" },
  })
  expect(res.status()).toBe(200)
  const user = await prisma.user.findUnique({ where: { email } })
  expect(user).not.toBeNull()
  userIds.push(user!.id)
  const membership = await prisma.membership.findFirst({ where: { userId: user!.id } })
  if (membership) orgIds.push(membership.orgId)
  return user!
}

test.describe("multi-tenant isolation & roles", () => {
  test.beforeAll(async () => {
    orgA = await getDefaultOrgId()
  })

  test.afterAll(async () => {
    await prisma.user.deleteMany({ where: { id: { in: userIds } } })
    await prisma.organization.deleteMany({ where: { id: { in: orgIds } } })
    await disconnectDb()
  })

  test("a new workspace sees nothing from another tenant", async ({ browser }) => {
    const baseURL = test.info().project.use.baseURL as string
    const context = await browser.newContext({ baseURL })
    const email = `qa-tenant-${suffix}@ledgersentry.test`
    const user = await registerUser(context, email, "Tenant QA")
    const page = await context.newPage()

    await page.goto("/dashboard")
    await expect(page.getByText("Nothing to reconcile yet")).toBeVisible()

    await page.goto("/dashboard/reconciliation")
    await expect(page.getByText("No invoices in the ledger")).toBeVisible()

    await page.goto("/dashboard/accounting")
    await expect(page.getByText("Balanced", { exact: true }).first()).toBeVisible()

    // Cross-tenant resources answer 404, never someone else's data.
    const invoiceA = await prisma.invoice.findFirst({
      where: { orgId: orgA, imagePath: { startsWith: "/api/files/uploads/" } },
      select: { imagePath: true },
    })
    const fileRes = await context.request.get(invoiceA!.imagePath!)
    expect([401, 404]).toContain(fileRes.status())

    const runA = await prisma.agentRun.findFirst({
      where: { orgId: orgA },
      select: { id: true },
    })
    const trajectoryRes = await context.request.get(`/api/trajectories/${runA!.id}`)
    expect(trajectoryRes.status()).toBe(404)

    const agentInvoice = await prisma.invoice.findFirst({
      where: { orgId: orgA },
      select: { id: true },
    })
    const agentRes = await context.request.post("/api/agents/reconcile", {
      data: { invoiceId: agentInvoice!.id },
    })
    expect(agentRes.status()).toBe(404)

    const baselineRes = await context.request.post("/api/baseline/reconcile")
    expect(baselineRes.status()).toBe(200)
    expect((await baselineRes.json()).count).toBe(0)

    await page.goto("/dashboard/review")
    await expect(page.getByText(/Queue clear|Nothing approved|Nothing rejected/)).toBeVisible()

    // The second workspace is real: this user is its owner.
    const membership = await prisma.membership.findFirst({
      where: { userId: user.id },
      include: { org: true },
    })
    expect(membership?.role).toBe("owner")
    await context.close()
  })

  test("a viewer can read the workspace but cannot mutate it", async ({ browser }) => {
    const baseURL = test.info().project.use.baseURL as string
    const context = await browser.newContext({ baseURL })
    const email = `qa-viewer-${suffix}@ledgersentry.test`
    const user = await registerUser(context, email, "Viewer QA")

    await prisma.membership.create({
      data: { orgId: orgA, userId: user.id, role: "viewer" },
    })
    await context.addCookies([
      { name: "ls_org", value: orgA, domain: "localhost", path: "/" },
    ])
    const page = await context.newPage()

    await page.goto("/dashboard/accounting/journal")
    await expect(page.getByText("read only")).toBeVisible()
    await expect(page.getByRole("button", { name: "New entry" })).toHaveCount(0)

    await page.goto("/dashboard/policies")
    await expect(page.getByRole("button", { name: "New rule" })).toHaveCount(0)

    await page.goto("/dashboard/uploads")
    // Viewer is redirected out of write-only surfaces.
    await expect(page).toHaveURL(/\/dashboard\?denied=/)

    const baselineRes = await context.request.post("/api/baseline/reconcile")
    expect(baselineRes.status()).toBe(403)
    const agentRes = await context.request.post("/api/agents/compliance", {
      data: { documentId: "cm00000000000000000000000" },
    })
    expect(agentRes.status()).toBe(403)

    await context.close()
  })
})
