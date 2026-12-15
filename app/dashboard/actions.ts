"use server"

import { revalidatePath } from "next/cache"

import { getCurrentUser } from "@/lib/auth"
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
  const user = await getCurrentUser()
  try {
    const result = await decideReviewItem({ itemId: id, decision, note, user })
    revalidatePath("/dashboard/review")
    revalidatePath("/dashboard")
    revalidatePath("/dashboard/reports")
    revalidatePath("/dashboard/reconciliation")
    revalidatePath("/dashboard/compliance")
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
