"use server"

import { revalidatePath } from "next/cache"
import { Prisma } from "@/generated/client"

import { can, getOrgContext } from "@/lib/org"
import { prisma } from "@/lib/db"

export interface RuleInput {
  code: string
  category: string
  description: string
  keywords: string
  severity: "critical" | "major" | "minor"
}

export type RuleActionResult =
  | { ok: true; message: string }
  | { ok: false; error: string }

const RULE_CATEGORIES = [
  "payment_terms",
  "liability",
  "delivery",
  "termination",
  "pricing",
  "warranty",
  "legal",
] as const

const SEVERITIES = new Set(["critical", "major", "minor"])
const CODE_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,19}$/

function parseKeywords(raw: string): string[] {
  return [
    ...new Set(
      raw
        .split(/[,\n]/)
        .map((k) => k.trim())
        .filter(Boolean),
    ),
  ]
}

function validate(input: RuleInput): string | null {
  if (!CODE_RE.test(input.code.trim())) {
    return "Code must be 1-20 characters: letters, digits, dash or underscore."
  }
  if (!(RULE_CATEGORIES as readonly string[]).includes(input.category)) {
    return "Choose a valid category."
  }
  if (!input.description.trim() || input.description.trim().length > 500) {
    return "Description is required (max 500 characters)."
  }
  if (!SEVERITIES.has(input.severity)) {
    return "Choose a valid severity."
  }
  const keywords = parseKeywords(input.keywords)
  if (keywords.length > 30) return "At most 30 baseline keywords."
  if (keywords.some((k) => k.length > 80)) return "Each keyword must be 80 characters or fewer."
  return null
}

async function authorize(capability: "write_books" | "delete_data") {
  const context = await getOrgContext()
  if (!context) return { ok: false as const, error: "Sign in to manage the rulebook." }
  if (!can(context.role, capability)) {
    return { ok: false as const, error: `Your role (${context.role}) cannot modify the rulebook.` }
  }
  return { ok: true as const, context }
}

function revalidateRulebook() {
  revalidatePath("/dashboard/policies")
  revalidatePath("/dashboard/compliance")
}

export async function createRule(input: RuleInput): Promise<RuleActionResult> {
  const auth = await authorize("write_books")
  if (!auth.ok) return { ok: false, error: auth.error }
  const problem = validate(input)
  if (problem) return { ok: false, error: problem }

  try {
    await prisma.rule.create({
      data: {
        orgId: auth.context.org.id,
        code: input.code.trim(),
        category: input.category,
        description: input.description.trim(),
        keywords: parseKeywords(input.keywords),
        severity: input.severity,
      },
    })
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return { ok: false, error: `A rule with code ${input.code.trim()} already exists.` }
    }
    throw error
  }

  revalidateRulebook()
  return { ok: true, message: `Rule ${input.code.trim()} created.` }
}

export async function updateRule(id: string, input: RuleInput): Promise<RuleActionResult> {
  const auth = await authorize("write_books")
  if (!auth.ok) return { ok: false, error: auth.error }
  const problem = validate(input)
  if (problem) return { ok: false, error: problem }

  const existing = await prisma.rule.findFirst({
    where: { id, orgId: auth.context.org.id },
    select: { id: true },
  })
  if (!existing) return { ok: false, error: "This rule no longer exists." }

  try {
    await prisma.rule.update({
      where: { id },
      data: {
        code: input.code.trim(),
        category: input.category,
        description: input.description.trim(),
        keywords: parseKeywords(input.keywords),
        severity: input.severity,
      },
    })
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return { ok: false, error: `A rule with code ${input.code.trim()} already exists.` }
    }
    throw error
  }

  revalidateRulebook()
  return { ok: true, message: `Rule ${input.code.trim()} updated.` }
}

export async function deleteRule(id: string): Promise<RuleActionResult> {
  const auth = await authorize("delete_data")
  if (!auth.ok) return { ok: false, error: auth.error }

  const rule = await prisma.rule.findFirst({
    where: { id, orgId: auth.context.org.id },
    include: { _count: { select: { compliance: true } } },
  })
  if (!rule) return { ok: false, error: "This rule no longer exists." }

  // Findings are audit evidence; removing the rule removes them too. The UI
  // asks for confirmation with the exact count before this runs.
  await prisma.$transaction([
    prisma.complianceResult.deleteMany({
      where: { ruleId: id, orgId: auth.context.org.id },
    }),
    prisma.rule.delete({ where: { id } }),
  ])

  revalidateRulebook()
  return {
    ok: true,
    message: `Rule ${rule.code} deleted${
      rule._count.compliance ? ` with ${rule._count.compliance} finding(s)` : ""
    }.`,
  }
}
