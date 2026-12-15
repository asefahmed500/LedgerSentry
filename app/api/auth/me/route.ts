import { NextResponse } from "next/server"

import { getCurrentUser } from "@/lib/auth"
import { getOrgContext, listMemberships } from "@/lib/org"

export async function GET() {
  const user = await getCurrentUser()
  if (!user) {
    return NextResponse.json({ ok: false, error: "Not signed in" }, { status: 401 })
  }
  const [context, memberships] = await Promise.all([
    getOrgContext(),
    listMemberships(user.id),
  ])
  return NextResponse.json({
    ok: true,
    user,
    org: context
      ? {
          id: context.org.id,
          name: context.org.name,
          slug: context.org.slug,
          plan: context.org.plan,
          role: context.role,
        }
      : null,
    memberships: memberships.map((membership) => ({
      orgId: membership.org.id,
      name: membership.org.name,
      slug: membership.org.slug,
      role: membership.role,
    })),
  })
}
