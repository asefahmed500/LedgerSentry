"use server"

import { revalidatePath } from "next/cache"

import { can, getOrgContext } from "@/lib/org"
import {
  decideReviewItem,
  ReviewDecisionError,
  type ReviewDecisionResult,
} from "@/lib/review"

export type ReviewActionState =
  | ({ ok: true } & ReviewDecisionResult)
  | { ok: false; error: string }

async function decide(
  id: string,
  decision: "approved" | "rejected",
  note?: string,
): Promise<ReviewActionState> {
  const context = await getOrgContext()
  if (!context) return { ok: false, error: "Sign in to decide review items." }
  if (!can(context.role, "review")) {
    return { ok: false, error: `Your role (${context.role}) cannot decide review items.` }
  }

  try {
    const result = await decideReviewItem({
      itemId: id,
      decision,
      note,
      user: context.user,
      orgId: context.org.id,
    })
    revalidatePath("/dashboard/review")
    revalidatePath("/dashboard")
    revalidatePath("/dashboard/reports")
    revalidatePath("/dashboard/reconciliation")
    revalidatePath("/dashboard/compliance")
    revalidatePath("/dashboard/accounting")
    return { ok: true, ...result }
  } catch (error) {
    if (error instanceof ReviewDecisionError) {
      return { ok: false, error: error.message }
    }
    throw error
  }
}

export async function approveReviewItem(id: string, note?: string) {
  return decide(id, "approved", note)
}

export async function rejectReviewItem(id: string, note?: string) {
  return decide(id, "rejected", note)
}
