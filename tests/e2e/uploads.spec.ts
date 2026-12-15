import { expect, test } from "@playwright/test"
import fs from "node:fs"
import path from "node:path"

import {
  cleanupQaDocuments,
  cleanupQaInvoices,
  disconnectDb,
  getDefaultOrgId,
  prisma,
  qaSuffix,
} from "../helpers/db"

test.describe.configure({ timeout: 240_000 })

let orgId: string

test.beforeAll(async () => {
  orgId = await getDefaultOrgId()
})

function firstFile(dir: string, ext: string): string {
  const absolute = path.join(process.cwd(), dir)
  const name = fs.readdirSync(absolute).find((file) => file.endsWith(ext))
  if (!name) throw new Error(`No ${ext} fixture in ${dir}`)
  return path.join(absolute, name)
}

const suffix = qaSuffix()

test.describe("document upload wizard", () => {
  test.afterAll(async () => {
    await cleanupQaInvoices()
    await cleanupQaDocuments()
    await disconnectDb()
  })

  test("a scanned invoice is read, reviewed, linked and persisted", async ({ page }) => {
    const number = `QA-INV-${suffix}`
    const card = page
      .locator('[data-slot="card"]')
      .filter({ hasText: "Invoice (scanned image)" })
    await page.goto("/dashboard/uploads")

    await page.locator("#inv-file").setInputFiles(firstFile("public/scans", ".png"))
    // OCR runs on selection; the input is re-enabled when it finishes.
    await expect(page.locator("#inv-file")).toBeEnabled({ timeout: 180_000 })

    await card.getByRole("button", { name: "Next" }).click()
    await page.locator("#inv-vendor").fill("QA Upload Vendor Ltd")
    await page.locator("#inv-amount").fill("12345.67")
    await page.locator("#inv-number").fill(number)
    await card.getByRole("button", { name: "Next" }).click()

    await expect(page.getByText("QA Upload Vendor Ltd")).toBeVisible()
    await card.getByRole("button", { name: "Upload invoice" }).click()
    await expect(page.getByText(`${number} is in the ledger.`)).toBeVisible()

    const invoice = await prisma.invoice.findFirst({ where: { number, orgId } })
    expect(invoice).not.toBeNull()
    expect(Number(invoice!.amount)).toBe(12345.67)
    expect(invoice!.isScanned).toBe(true)
    expect(invoice!.imagePath).toMatch(/^\/api\/files\/uploads\//)

    const posted = await prisma.journalEntry.findFirst({
      where: { source: "invoice", sourceRef: invoice!.id },
    })
    expect(posted).not.toBeNull()

    await page.goto("/dashboard/reconciliation")
    await expect(page.getByRole("row").filter({ hasText: number })).toBeVisible()
  })

  test("a duplicate invoice number is refused with a conflict message", async ({ page }) => {
    const number = `QA-INV-DUP-${suffix}`
    await prisma.invoice.create({
      data: {
        orgId,
        number,
        vendor: "QA Existing Vendor",
        vendorClean: "qa existing vendor",
        amount: 100,
        issueDate: new Date("2026-01-01"),
        dueDate: new Date("2026-02-01"),
      },
    })

    await page.goto("/dashboard/uploads")
    await page.locator("#inv-file").setInputFiles(firstFile("public/scans", ".png"))
    await expect(page.locator("#inv-file")).toBeEnabled({ timeout: 180_000 })
    const card = page
      .locator('[data-slot="card"]')
      .filter({ hasText: "Invoice (scanned image)" })
    await card.getByRole("button", { name: "Next" }).click()
    await page.locator("#inv-vendor").fill("QA Duplicate Vendor")
    await page.locator("#inv-amount").fill("100")
    await page.locator("#inv-number").fill(number)
    await card.getByRole("button", { name: "Next" }).click()
    await card.getByRole("button", { name: "Upload invoice" }).click()
    await expect(page.getByText(`Invoice number ${number} already exists`)).toBeVisible()
    expect(await prisma.invoice.count({ where: { number, orgId } })).toBe(1)
  })

  test("a PO PDF is text-extracted, uploaded and available to compliance", async ({
    page,
  }) => {
    const title = `QA-PO-${suffix}`
    await page.goto("/dashboard/uploads")

    await page.locator("#po-file").setInputFiles(firstFile("public/policy", ".pdf"))
    await expect(page.locator("#po-file")).toBeEnabled({ timeout: 120_000 })
    const card = page
      .locator('[data-slot="card"]')
      .filter({ hasText: "PO / contract (PDF)" })
    await card.getByRole("button", { name: "Next" }).click()
    await page.locator("#po-vendor").fill("QA Policy Vendor")
    await page.locator("#po-title").fill(title)
    await card.getByRole("button", { name: "Next" }).click()
    await card.getByRole("button", { name: "Upload PO" }).click()
    await expect(page.getByText(`${title} uploaded.`)).toBeVisible()

    const document = await prisma.policyDocument.findFirst({ where: { title, orgId } })
    expect(document).not.toBeNull()
    expect(document!.text.length).toBeGreaterThan(40)
    expect(document!.pdfPath).toMatch(/^\/api\/files\/uploads\//)

    await page.goto("/dashboard/compliance")
    await expect(page.getByRole("row").filter({ hasText: title })).toBeVisible()
  })
})
