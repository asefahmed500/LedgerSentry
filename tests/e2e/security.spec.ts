import { expect, test } from "@playwright/test"
import fs from "node:fs"
import path from "node:path"

import { prisma, qaSuffix, cleanupQaRules, disconnectDb, getDefaultOrgId } from "../helpers/db"

const suffix = qaSuffix()
let orgId: string

test.beforeAll(async () => {
  orgId = await getDefaultOrgId()
})

test.afterAll(async () => {
  await cleanupQaRules()
  await disconnectDb()
})

test.describe("security & data exposure", () => {
  test("a hostile rule description is rendered as text, never executed", async ({
    page,
  }) => {
    const code = `QA-XSS-${suffix}`
    const payload = `<img src=x onerror="window.__xss=1">`
    await prisma.rule.create({
      data: {
        orgId,
        code,
        category: "legal",
        description: payload,
        keywords: ["qa"],
        severity: "minor",
      },
    })
    let dialogSeen = false
    page.on("dialog", async (dialog) => {
      dialogSeen = true
      await dialog.dismiss()
    })
    await page.goto("/dashboard/policies")
    const row = page.getByRole("row").filter({ hasText: code })
    await expect(row).toContainText(payload)
    expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined()
    expect(dialogSeen).toBe(false)
  })

  test("uploaded documents are not served from the public folder", async ({
    request,
    page,
  }) => {
    const invoice = await prisma.invoice.findFirst({
      where: { orgId, imagePath: { startsWith: "/api/files/uploads/" } },
      select: { imagePath: true },
    })
    expect(invoice?.imagePath).toBeTruthy()
    const url = invoice!.imagePath!

    // The legacy public URL must no longer leak the file.
    const legacy = url.replace(/^\/api\/files/, "")
    const anonLegacy = await request.get(legacy)
    expect([401, 404]).toContain(anonLegacy.status())

    // The authenticated file endpoint serves it to a signed-in reviewer…
    const authed = await page.request.get(url)
    expect(authed.status()).toBe(200)
    expect(authed.headers()["x-content-type-options"]).toBe("nosniff")

    // …but never to an anonymous request.
    const baseURL = test.info().project.use.baseURL as string
    const anonContext = await page.context().browser()!.newContext({ baseURL })
    await anonContext.clearCookies()
    const anon = await anonContext.request.get(url)
    expect([401, 404]).toContain(anon.status())
    await anonContext.close()
  })

  test("local file paths cannot be read through the file endpoint", async ({
    page,
  }) => {
    for (const url of [
      "/api/files/uploads/..%2F..%2F.env",
      "/api/files/uploads/%2e%2e%2f%2e%2e%2fprisma%2fschema.prisma",
      "/api/files/uploads/C%3A%5CWindows%5Cwin.ini",
    ]) {
      const res = await page.request.get(url)
      expect([400, 404]).toContain(res.status())
      const text = await res.text()
      expect(text).not.toContain("DATABASE_URL")
      expect(text).not.toContain("datasource db")
    }
  })

  test("the dashboard never ships the password hash to the browser", async ({
    page,
  }) => {
    const html = await (await page.goto("/dashboard"))!.text()
    expect(html).not.toMatch(/passwordHash|\$2[aby]\$\d\d\$/)
  })

  test("uploaded files on disk live outside the public web root", async () => {
    const publicUploads = path.join(process.cwd(), "public", "uploads")
    expect(fs.existsSync(publicUploads)).toBe(false)
  })
})
