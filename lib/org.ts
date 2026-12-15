import { cookies } from "next/headers"
import { redirect } from "next/navigation"

import { getCurrentUser } from "@/lib/auth"
import { prisma } from "@/lib/db"

export const ACTIVE_ORG_COOKIE = "ls_org"

export const ROLES = ["owner", "admin", "accountant", "viewer"] as const
export type Role = (typeof ROLES)[number]

export type Capability =
  | "read"
  | "write_books"
  | "review"
  | "manage_org"
  | "manage_members"
  | "delete_data"

const ROLE_CAPABILITIES: Record<Role, readonly Capability[]> = {
  owner: ["read", "write_books", "review", "manage_org", "manage_members", "delete_data"],
  admin: ["read", "write_books", "review", "manage_org", "manage_members", "delete_data"],
  accountant: ["read", "write_books", "review"],
  viewer: ["read"],
}

export function isRole(value: unknown): value is Role {
  return typeof value === "string" && (ROLES as readonly string[]).includes(value)
}

export function can(role: string, capability: Capability): boolean {
  return isRole(role) && ROLE_CAPABILITIES[role].includes(capability)
}

export function roleCapabilities(role: string): readonly Capability[] {
  return isRole(role) ? ROLE_CAPABILITIES[role] : []
}

export function slugifyName(name: string): string {
  const base = name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
  return base || "workspace"
}

export interface OrgContext {
  user: { id: string; name: string; email: string }
  org: { id: string; name: string; slug: string; plan: string; booksLockedThrough: Date | null }
  membershipId: string
  role: Role
}

export async function listMemberships(userId: string) {
  return prisma.membership.findMany({
    where: { userId },
    include: { org: { select: { id: true, name: true, slug: true, plan: true } } },
    orderBy: { createdAt: "asc" },
  })
}

/**
 * The request's tenant: the org selected by the ls_org cookie when the user is
 * a member, otherwise the user's first membership. Every query must use it.
 */
export async function getOrgContext(): Promise<OrgContext | null> {
  const user = await getCurrentUser()
  if (!user) return null

  const jar = await cookies()
  const preferred = jar.get(ACTIVE_ORG_COOKIE)?.value

  const membership = preferred
    ? await prisma.membership.findUnique({
        where: { orgId_userId: { orgId: preferred, userId: user.id } },
        include: { org: true },
      })
    : null

  const resolved =
    membership ??
    (await prisma.membership.findFirst({
      where: { userId: user.id },
      include: { org: true },
      orderBy: { createdAt: "asc" },
    }))

  if (!resolved) return null

  return {
    user,
    org: {
      id: resolved.org.id,
      name: resolved.org.name,
      slug: resolved.org.slug,
      plan: resolved.org.plan,
      booksLockedThrough: resolved.org.booksLockedThrough,
    },
    membershipId: resolved.id,
    role: isRole(resolved.role) ? resolved.role : "viewer",
  }
}

/** Page/server-action guard: redirects anonymous users and unauthorized roles. */
export async function requireOrg(capability: Capability = "read"): Promise<OrgContext> {
  const context = await getOrgContext()
  if (!context) redirect("/login")
  if (!can(context.role, capability)) {
    redirect(`/dashboard?denied=${encodeURIComponent(capability)}`)
  }
  return context
}

/** Route-handler guard: returns 401/403 responses instead of redirecting. */
export async function requireApiOrg(
  capability: Capability = "read",
): Promise<{ context: OrgContext } | { response: Response }> {
  const context = await getOrgContext()
  if (!context) {
    return {
      response: Response.json({ ok: false, error: "Sign in to continue." }, { status: 401 }),
    }
  }
  if (!can(context.role, capability)) {
    return {
      response: Response.json(
        { ok: false, error: `Your role (${context.role}) cannot perform this action.` },
        { status: 403 },
      ),
    }
  }
  return { context }
}
