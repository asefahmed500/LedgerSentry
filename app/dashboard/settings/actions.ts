"use server"

import { randomBytes } from "node:crypto"

import { revalidatePath } from "next/cache"
import { cookies } from "next/headers"
import { redirect } from "next/navigation"
import { Prisma } from "@/generated/client"

import { prisma } from "@/lib/db"
import { seedChartOfAccounts } from "@/lib/accounting/accounts"
import {
  ACTIVE_ORG_COOKIE,
  can,
  getOrgContext,
  isRole,
  slugifyName,
} from "@/lib/org"

export type SettingsActionState =
  | { ok: true; message: string }
  | { ok: false; error: string }

async function authorize(capability: "manage_org" | "manage_members" | "read") {
  const context = await getOrgContext()
  if (!context) return { ok: false as const, error: "Sign in to manage this workspace." }
  if (!can(context.role, capability)) {
    return { ok: false as const, error: `Your role (${context.role}) cannot do that.` }
  }
  return { ok: true as const, context }
}

export async function updateOrgName(name: string): Promise<SettingsActionState> {
  const auth = await authorize("manage_org")
  if (!auth.ok) return { ok: false, error: auth.error }
  const trimmed = name.trim()
  if (trimmed.length < 2 || trimmed.length > 80) {
    return { ok: false, error: "Workspace name must be 2-80 characters." }
  }
  await prisma.organization.update({
    where: { id: auth.context.org.id },
    data: { name: trimmed },
  })
  revalidatePath("/dashboard/settings")
  revalidatePath("/dashboard")
  return { ok: true, message: "Workspace renamed." }
}

export async function setBooksLockedThrough(date: string): Promise<SettingsActionState> {
  const auth = await authorize("manage_org")
  if (!auth.ok) return { ok: false, error: auth.error }

  let locked: Date | null = null
  if (date) {
    locked = new Date(`${date}T23:59:59.999Z`)
    if (Number.isNaN(locked.getTime())) return { ok: false, error: "Choose a valid date." }
    const futureLimit = new Date(Date.now() + 24 * 60 * 60 * 1000)
    if (locked > futureLimit) {
      return { ok: false, error: "You cannot close the books in the future." }
    }
  }

  await prisma.organization.update({
    where: { id: auth.context.org.id },
    data: { booksLockedThrough: locked },
  })
  revalidatePath("/dashboard/settings")
  revalidatePath("/dashboard/accounting")
  return {
    ok: true,
    message: locked
      ? `Books closed through ${locked.toISOString().slice(0, 10)}.`
      : "Books reopened.",
  }
}

export async function addMemberByEmail(
  email: string,
  role: string,
): Promise<SettingsActionState> {
  const auth = await authorize("manage_members")
  if (!auth.ok) return { ok: false, error: auth.error }
  if (!isRole(role)) return { ok: false, error: "Choose a valid role." }
  if (role === "owner" && auth.context.role !== "owner") {
    return { ok: false, error: "Only an owner can grant ownership." }
  }

  const normalized = email.trim().toLowerCase()
  const user = await prisma.user.findUnique({ where: { email: normalized } })
  if (!user) {
    return {
      ok: false,
      error: "No account with that email. They need to register first.",
    }
  }
  const existing = await prisma.membership.findUnique({
    where: { orgId_userId: { orgId: auth.context.org.id, userId: user.id } },
  })
  if (existing) return { ok: false, error: "That person is already a member." }

  await prisma.membership.create({
    data: { orgId: auth.context.org.id, userId: user.id, role },
  })
  revalidatePath("/dashboard/settings")
  return { ok: true, message: `${user.name} added as ${role}.` }
}

async function ownerCount(orgId: string) {
  return prisma.membership.count({ where: { orgId, role: "owner" } })
}

export async function changeMemberRole(
  membershipId: string,
  role: string,
): Promise<SettingsActionState> {
  const auth = await authorize("manage_members")
  if (!auth.ok) return { ok: false, error: auth.error }
  if (!isRole(role)) return { ok: false, error: "Choose a valid role." }

  const membership = await prisma.membership.findFirst({
    where: { id: membershipId, orgId: auth.context.org.id },
    include: { user: { select: { email: true } } },
  })
  if (!membership) return { ok: false, error: "Member not found." }
  if (membership.userId === auth.context.user.id && role !== "owner" && (await ownerCount(auth.context.org.id)) === 1) {
    return { ok: false, error: "You are the last owner; promote someone else first." }
  }
  if (membership.role === "owner" && role !== "owner" && auth.context.role !== "owner") {
    return { ok: false, error: "Only an owner can change another owner's role." }
  }
  if (role === "owner" && auth.context.role !== "owner") {
    return { ok: false, error: "Only an owner can grant ownership." }
  }
  if (membership.role === "owner" && role !== "owner" && (await ownerCount(auth.context.org.id)) <= 1) {
    return { ok: false, error: "The workspace needs at least one owner." }
  }

  await prisma.membership.update({ where: { id: membership.id }, data: { role } })
  revalidatePath("/dashboard/settings")
  return { ok: true, message: `${membership.user.email} is now ${role}.` }
}

export async function removeMember(membershipId: string): Promise<SettingsActionState> {
  const auth = await authorize("manage_members")
  if (!auth.ok) return { ok: false, error: auth.error }

  const membership = await prisma.membership.findFirst({
    where: { id: membershipId, orgId: auth.context.org.id },
    include: { user: { select: { email: true } } },
  })
  if (!membership) return { ok: false, error: "Member not found." }
  if (membership.role === "owner" && (await ownerCount(auth.context.org.id)) <= 1) {
    return { ok: false, error: "The workspace needs at least one owner." }
  }
  if (membership.role === "owner" && auth.context.role !== "owner") {
    return { ok: false, error: "Only an owner can remove an owner." }
  }
  if (membership.userId === auth.context.user.id) {
    return { ok: false, error: "You cannot remove yourself from the workspace." }
  }

  await prisma.membership.delete({ where: { id: membership.id } })
  revalidatePath("/dashboard/settings")
  return { ok: true, message: `${membership.user.email} removed.` }
}

export async function switchOrganization(orgId: string): Promise<void> {
  const context = await getOrgContext()
  if (!context) redirect("/login")
  const membership = await prisma.membership.findUnique({
    where: { orgId_userId: { orgId, userId: context.user.id } },
  })
  if (!membership) redirect("/dashboard/settings")
  const jar = await cookies()
  jar.set(ACTIVE_ORG_COOKIE, orgId, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  })
  redirect("/dashboard")
}

// ---------------------------------------------------------------------------
// Form wrappers: plain <form action={...}> stays usable without client state,
// and every outcome is echoed back on the settings page.
// ---------------------------------------------------------------------------

function back(result: SettingsActionState): never {
  redirect(
    `/dashboard/settings?${
      result.ok
        ? `message=${encodeURIComponent(result.message)}`
        : `error=${encodeURIComponent(result.error)}`
    }`,
  )
}

export async function updateOrgNameForm(formData: FormData): Promise<void> {
  back(await updateOrgName(String(formData.get("name") ?? "")))
}

export async function setBooksLockedThroughForm(formData: FormData): Promise<void> {
  back(await setBooksLockedThrough(String(formData.get("date") ?? "")))
}

export async function addMemberForm(formData: FormData): Promise<void> {
  back(
    await addMemberByEmail(
      String(formData.get("email") ?? ""),
      String(formData.get("role") ?? "viewer"),
    ),
  )
}

export async function changeMemberRoleForm(formData: FormData): Promise<void> {
  back(
    await changeMemberRole(
      String(formData.get("membershipId") ?? ""),
      String(formData.get("role") ?? ""),
    ),
  )
}

export async function removeMemberForm(formData: FormData): Promise<void> {
  back(await removeMember(String(formData.get("membershipId") ?? "")))
}

export async function createOrganizationForm(formData: FormData): Promise<void> {
  await createOrganization(String(formData.get("name") ?? ""))
}

export async function createOrganization(name: string): Promise<void> {
  const context = await getOrgContext()
  if (!context) redirect("/login")
  const trimmed = name.trim()
  if (trimmed.length < 2 || trimmed.length > 80) {
    redirect("/dashboard/settings?error=Workspace+name+must+be+2-80+characters")
  }

  let orgId = ""
  for (let attempt = 0; attempt < 3 && !orgId; attempt++) {
    try {
      const org = await prisma.$transaction(async (tx) => {
        const created = await tx.organization.create({
          data: {
            name: trimmed,
            slug: `${slugifyName(trimmed)}-${randomBytes(3).toString("hex")}`,
          },
        })
        await tx.membership.create({
          data: { orgId: created.id, userId: context.user.id, role: "owner" },
        })
        await seedChartOfAccounts(tx, created.id)
        return created
      })
      orgId = org.id
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") continue
      throw error
    }
  }
  if (!orgId) redirect("/dashboard/settings?error=Could+not+create+workspace")
  const jar = await cookies()
  jar.set(ACTIVE_ORG_COOKIE, orgId, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  })
  redirect("/dashboard")
}
