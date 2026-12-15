import { prisma } from "@/lib/db"
import { postPaymentReceived } from "@/lib/accounting/posting"
import { learnVendorAlias } from "@/lib/vendor-alias"

export class ReviewDecisionError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message)
    this.name = "ReviewDecisionError"
  }
}

export interface ReviewDecisionInput {
  itemId: string
  decision: "approved" | "rejected"
  note?: string | null
  user: { id: string; email: string } | null
  orgId: string
}

export interface ReviewDecisionResult {
  itemId: string
  kind: string
  status: "approved" | "rejected"
  effect: string
  aliasLearned: string | null
}

/**
 * The business meaning of a review decision:
 * - reconciliation: the human confirms or disputes the agent's verdict on the
 *   match result. Approving a fuzzy match teaches the vendor alias registry so
 *   the same payer spelling resolves automatically next time.
 * - compliance: the human signs off (or disputes) every agent outcome for the
 *   document.
 * The decision is recorded on the underlying record, not just the queue item.
 */
export async function decideReviewItem(
  input: ReviewDecisionInput,
): Promise<ReviewDecisionResult> {
  if (!input.user) throw new ReviewDecisionError("Sign in to decide review items", 401)
  const user = input.user
  const note = (input.note ?? "").trim().slice(0, 1000) || null

  return prisma.$transaction(async (tx) => {
    const item = await tx.reviewItem.findFirst({
      where: { id: input.itemId, orgId: input.orgId },
    })
    if (!item) throw new ReviewDecisionError("Review item not found", 404)
    if (item.status !== "pending") {
      throw new ReviewDecisionError(`This item was already ${item.status}`, 409)
    }

    await tx.reviewItem.update({
      where: { id: item.id },
      data: {
        status: input.decision,
        decidedBy: user.email,
        decidedAt: new Date(),
        decisionNote: note,
      },
    })

    let effect = "Decision recorded."
    let aliasLearned: string | null = null

    if (item.kind === "reconciliation") {
      const match = await tx.matchResult.findFirst({
        where: { id: item.refId, orgId: input.orgId },
        include: { invoice: true, transaction: true },
      })
      if (match) {
        await tx.matchResult.update({
          where: { id: match.id },
          data: {
            reviewStatus: input.decision,
            reviewedBy: user.email,
            reviewedAt: new Date(),
            reviewNote: note,
          },
        })
        effect =
          input.decision === "approved"
            ? `Agent verdict for ${match.invoice.number} confirmed.`
            : `Agent verdict for ${match.invoice.number} disputed.`
        if (input.decision === "approved" && match.transaction) {
          const learned = await learnVendorAlias(
            {
              orgId: input.orgId,
              alias: match.transaction.payer,
              vendor: match.invoice.vendor,
              source: "review",
              createdBy: user.email,
            },
            tx,
          )
          if (learned) {
            aliasLearned = `${learned.alias} → ${learned.vendor}`
            effect += ` Vendor alias learned (${aliasLearned}).`
          }
        }
        if (
          input.decision === "approved" &&
          match.transaction &&
          match.status !== "unmatched"
        ) {
          const shared = await tx.matchResult.count({
            where: { transactionId: match.transactionId, id: { not: match.id } },
          })
          if (shared === 0) {
            await postPaymentReceived(tx, {
              orgId: input.orgId,
              matchId: match.id,
              invoiceNumber: match.invoice.number,
              amount: match.transaction.amount.toString(),
              date: match.transaction.date,
              reference: match.transaction.reference,
              channel: match.transaction.channel,
              postedBy: user.email,
            })
            effect += " Payment posted to the ledger."
          } else {
            effect +=
              " Payment not auto-posted: one payment covers several invoices."
          }
        }
      } else {
        effect = "The referenced match result no longer exists; only the queue item was updated."
      }
    } else if (item.kind === "compliance") {
      const updated = await tx.complianceResult.updateMany({
        where: { documentId: item.refId, orgId: input.orgId, engine: "agent" },
        data: {
          reviewStatus: input.decision,
          reviewedBy: user.email,
          reviewedAt: new Date(),
        },
      })
      effect =
        updated.count > 0
          ? `${updated.count} agent finding(s) ${input.decision === "approved" ? "signed off" : "disputed"}.`
          : "The referenced document has no agent findings; only the queue item was updated."
    }

    return {
      itemId: item.id,
      kind: item.kind,
      status: input.decision,
      effect,
      aliasLearned,
    }
  })
}
