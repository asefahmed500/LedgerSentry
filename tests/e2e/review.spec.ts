import { expect, test } from "@playwright/test"

import { disconnectDb, getDefaultOrgId, prisma, qaSuffix } from "../helpers/db"

const suffix = qaSuffix()
let orgId: string

interface Cleanup {
  reviewIds: string[]
  matchIds: string[]
  invoiceIds: string[]
  transactionIds: string[]
  documentIds: string[]
  ruleIds: string[]
  aliases: string[]
}

const cleanup: Cleanup = {
  reviewIds: [],
  matchIds: [],
  invoiceIds: [],
  transactionIds: [],
  documentIds: [],
  ruleIds: [],
  aliases: [],
}

async function seedReconciliation(tag: string, opts?: { legacyRef?: boolean }) {
  const invoice = await prisma.invoice.create({
    data: {
      orgId,
      number: `QA-INV-${tag}-${suffix}`,
      vendor: `QA Vendor ${tag} Ltd`,
      vendorClean: `qa vendor ${tag} ltd`,
      amount: 5000,
      issueDate: new Date("2026-05-01"),
      dueDate: new Date("2026-05-31"),
    },
  })
  const transaction = await prisma.transaction.create({
    data: {
      orgId,
      reference: `QA-TXN-${tag}-${suffix}`,
      payer: `QA Vendor ${tag} Trading`,
      amount: 5000,
      date: new Date("2026-05-30"),
    },
  })
  const match = await prisma.matchResult.create({
    data: {
      orgId,
      invoiceId: invoice.id,
      transactionId: transaction.id,
      status: "matched",
      matchType: "fuzzy",
      confidence: 60,
      explanation: `QA legacy explanation ${tag}`,
      engine: "agent",
    },
  })
  const item = await prisma.reviewItem.create({
    data: {
      orgId,
      kind: "reconciliation",
      refId: opts?.legacyRef ? invoice.number : match.id,
      reason: `QA confidence below threshold ${tag}`,
    },
  })
  cleanup.reviewIds.push(item.id)
  cleanup.matchIds.push(match.id)
  cleanup.invoiceIds.push(invoice.id)
  cleanup.transactionIds.push(transaction.id)
  return { invoice, transaction, match, item }
}

async function seedCompliance(tag: string) {
  const rule = await prisma.rule.create({
    data: {
      orgId,
      code: `QA-${tag}-${suffix}`,
      category: "payment_terms",
      description: "QA rule",
      keywords: ["qa"],
      severity: "minor",
    },
  })
  const document = await prisma.policyDocument.create({
    data: {
      orgId,
      title: `QA-PO-${tag}-${suffix}`,
      vendor: `QA Policy Vendor ${tag}`,
      text: "QA document text long enough to be considered readable contract text.",
      expectedViolations: [],
    },
  })
  const result = await prisma.complianceResult.create({
    data: {
      orgId,
      documentId: document.id,
      ruleId: rule.id,
      status: "ambiguous",
      rationale: "QA ambiguous outcome",
      confidence: 55,
      engine: "agent",
    },
  })
  const item = await prisma.reviewItem.create({
    data: {
      orgId,
      kind: "compliance",
      refId: document.id,
      reason: `QA ambiguous compliance ${tag}`,
    },
  })
  cleanup.reviewIds.push(item.id)
  cleanup.documentIds.push(document.id)
  cleanup.ruleIds.push(rule.id)
  return { rule, document, result, item }
}

test.describe("review queue decisions have business effects", () => {
  test.beforeEach(async () => {
    orgId = await getDefaultOrgId()
  })

  test.afterEach(async () => {
    await prisma.reviewItem.deleteMany({ where: { id: { in: cleanup.reviewIds } } })
    await prisma.journalEntry.deleteMany({ where: { sourceRef: { in: cleanup.matchIds } } })
    await prisma.matchResult.deleteMany({ where: { id: { in: cleanup.matchIds } } })
    await prisma.invoice.deleteMany({ where: { id: { in: cleanup.invoiceIds } } })
    await prisma.transaction.deleteMany({ where: { id: { in: cleanup.transactionIds } } })
    await prisma.complianceResult.deleteMany({
      where: { documentId: { in: cleanup.documentIds } },
    })
    await prisma.policyDocument.deleteMany({ where: { id: { in: cleanup.documentIds } } })
    await prisma.rule.deleteMany({ where: { id: { in: cleanup.ruleIds } } })
    await prisma.vendorAlias.deleteMany({ where: { alias: { in: cleanup.aliases } } })
    for (const key of Object.keys(cleanup) as (keyof Cleanup)[]) cleanup[key] = []
  })

  test.afterAll(async () => {
    await disconnectDb()
  })

  test("approving a reconciliation verdict confirms the match and learns the vendor alias", async ({
    page,
  }) => {
    const { invoice, transaction, match } = await seedReconciliation("APP")
    cleanup.aliases.push(transaction.payer)

    await page.goto("/dashboard/review")
    const card = page.locator('[data-slot="card"]').filter({ hasText: invoice.number })
    await expect(card).toHaveCount(1)
    await card.getByRole("button", { name: "Approve" }).click()

    await expect
      .poll(async () => {
        const row = await prisma.matchResult.findUnique({ where: { id: match.id } })
        return row?.reviewStatus
      })
      .toBe("approved")

    const alias = await prisma.vendorAlias.findFirst({
      where: { orgId, alias: transaction.payer },
    })
    expect(alias?.vendor).toBe(invoice.vendor)

    const posted = await prisma.journalEntry.findFirst({
      where: { source: "payment", sourceRef: match.id },
      include: { lines: true },
    })
    expect(posted).not.toBeNull()
    expect(posted!.lines.length).toBe(2)

    await page.goto("/dashboard/review?status=approved")
    await expect(
      page.locator('[data-slot="card"]').filter({ hasText: invoice.number }),
    ).toContainText("approved by")
  })

  test("rejecting a verdict disputes the match and stores the reviewer's reason", async ({
    page,
  }) => {
    const { invoice, match } = await seedReconciliation("REJ")

    await page.goto("/dashboard/review")
    const card = page.locator('[data-slot="card"]').filter({ hasText: invoice.number })
    await card.getByRole("button", { name: "Reject" }).click()
    await page.getByLabel("Rejection reason").fill("Payer is a different legal entity")
    await page.getByRole("button", { name: "Confirm rejection" }).click()

    await expect
      .poll(async () => {
        const row = await prisma.matchResult.findUnique({ where: { id: match.id } })
        return row?.reviewStatus
      })
      .toBe("rejected")

    const row = await prisma.matchResult.findUnique({ where: { id: match.id } })
    expect(row?.reviewNote).toBe("Payer is a different legal entity")
    expect(
      await prisma.vendorAlias.findFirst({ where: { orgId, vendor: invoice.vendor } }),
    ).toBeNull()
  })

  test("approving compliance findings signs off every agent outcome for the document", async ({
    page,
  }) => {
    const { document, result } = await seedCompliance("COMP")

    await page.goto("/dashboard/review")
    const card = page.locator('[data-slot="card"]').filter({ hasText: document.title })
    await card.getByRole("button", { name: "Approve" }).click()

    await expect
      .poll(async () => {
        const row = await prisma.complianceResult.findUnique({ where: { id: result.id } })
        return row?.reviewStatus
      })
      .toBe("approved")
  })

  test("legacy queue entries that stored an invoice number still show evidence", async ({
    page,
  }) => {
    const { invoice } = await seedReconciliation("LEG", { legacyRef: true })

    await page.goto("/dashboard/review")
    const card = page.locator('[data-slot="card"]').filter({ hasText: invoice.number })
    await expect(card).toContainText("QA legacy explanation LEG")
    await expect(card).not.toContainText("no longer exists")
  })
})
