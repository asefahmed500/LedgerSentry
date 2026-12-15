import { chromium, type FullConfig } from "@playwright/test"
import fs from "node:fs"
import path from "node:path"

import { prisma } from "./helpers/db"

const EMAIL = process.env.QA_EMAIL || "qa-reviewer@ledgersentry.test"
const PASSWORD = process.env.QA_PASSWORD || "LedgerSentry-QA-2026!"
const AUTH_FILE = path.join(process.cwd(), "tests", ".auth", "reviewer.json")

/**
 * Registers the QA reviewer on a fresh database, or signs in when the account
 * already exists, then persists the session cookie for every spec to reuse.
 */
export default async function globalSetup(config: FullConfig) {
  const baseURL =
    process.env.QA_BASE_URL || config.projects[0]?.use?.baseURL || "http://localhost:3000"
  fs.mkdirSync(path.dirname(AUTH_FILE), { recursive: true })

  const browser = await chromium.launch({ headless: true })
  const context = await browser.newContext({ baseURL })
  const page = await context.newPage()

  const next = await page
    .goto("/login", { waitUntil: "domcontentloaded" })
    .then((res) => res?.status() ?? 0)
    .catch(() => 0)

  if (!next) {
    throw new Error(
      `Could not reach the app at ${baseURL}. Start the dev server (npm run dev) first.`,
    )
  }

  // Try registering first so a fresh database works with zero manual setup.
  const register = await context.request.post("/api/auth/register", {
    data: { name: "QA Reviewer", email: EMAIL, password: PASSWORD },
  })

  if (!register.ok()) {
    const login = await context.request.post("/api/auth/login", {
      data: { email: EMAIL, password: PASSWORD },
    })
    if (!login.ok()) {
      const body = await login.text()
      throw new Error(
        `QA reviewer could not register or sign in (${register.status()} / ${login.status()}): ${body}`,
      )
    }
  }

  await page.goto("/dashboard", { waitUntil: "domcontentloaded" })
  if (!page.url().includes("/dashboard")) {
    throw new Error(`QA reviewer ended up at ${page.url()} instead of the dashboard`)
  }

  // Join the seeded workspace so the suite exercises real data, and pin it as
  // the active tenant for every test.
  const defaultOrg = await prisma.organization.findFirst({ where: { slug: "default" } })
  if (defaultOrg) {
    const qaUser = await prisma.user.findUnique({ where: { email: EMAIL } })
    if (qaUser) {
      await prisma.membership.upsert({
        where: { orgId_userId: { orgId: defaultOrg.id, userId: qaUser.id } },
        create: { orgId: defaultOrg.id, userId: qaUser.id, role: "owner" },
        update: {},
      })
    }
    await context.addCookies([
      {
        name: "ls_org",
        value: defaultOrg.id,
        domain: "localhost",
        path: "/",
        httpOnly: true,
        sameSite: "Lax",
      },
    ])
  }
  await prisma.$disconnect()

  await context.storageState({ path: AUTH_FILE })
  await browser.close()
}
