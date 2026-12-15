export const dynamic = "force-dynamic"

import { can, listMemberships, requireOrg } from "@/lib/org"
import { prisma } from "@/lib/db"
import { formatDate } from "@/components/dashboard/format"
import { PageHeader } from "@/components/dashboard/page-header"
import {
  addMemberForm,
  changeMemberRoleForm,
  createOrganizationForm,
  removeMemberForm,
  setBooksLockedThroughForm,
  switchOrganization,
  updateOrgNameForm,
} from "@/app/dashboard/settings/actions"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"

const ROLES = ["owner", "admin", "accountant", "viewer"] as const

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ message?: string; error?: string }>
}) {
  const { org, role, user } = await requireOrg()
  const { message, error } = await searchParams

  const [members, workspaces] = await Promise.all([
    prisma.membership.findMany({
      where: { orgId: org.id },
      include: { user: { select: { id: true, name: true, email: true, createdAt: true } } },
      orderBy: { createdAt: "asc" },
    }),
    listMemberships(user.id),
  ])

  const canManageOrg = can(role, "manage_org")
  const canManageMembers = can(role, "manage_members")
  const ownerCount = members.filter((member) => member.role === "owner").length

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Settings & team"
        description={`Workspace administration for ${org.name}. Your role: ${role}.`}
      />

      {message ? (
        <p className="border border-l-4 border-l-primary bg-muted/40 p-3 text-sm">{message}</p>
      ) : null}
      {error ? (
        <p className="border border-l-4 border-l-destructive bg-muted/40 p-3 text-sm text-destructive">
          {error}
        </p>
      ) : null}

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Workspace</CardTitle>
            <CardDescription>
              {org.slug} · plan {org.plan} · {members.length} member
              {members.length === 1 ? "" : "s"}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <form action={updateOrgNameForm} className="flex flex-wrap items-end gap-2">
              <Field className="min-w-56 flex-1">
                <FieldLabel htmlFor="org-name">Name</FieldLabel>
                <Input
                  id="org-name"
                  name="name"
                  defaultValue={org.name}
                  disabled={!canManageOrg}
                />
              </Field>
              <Button type="submit" variant="outline" disabled={!canManageOrg}>
                Save
              </Button>
            </form>
            {!canManageOrg ? (
              <p className="text-xs text-muted-foreground">
                Only owners and admins can rename the workspace.
              </p>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Books lock</CardTitle>
            <CardDescription>
              {org.booksLockedThrough
                ? `Closed through ${formatDate(org.booksLockedThrough)}. Entries on or before that date are refused.`
                : "Books are open. Closing a period makes posted entries immutable."}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <form action={setBooksLockedThroughForm} className="flex flex-wrap items-end gap-2">
              <Field>
                <FieldLabel htmlFor="books-lock">Close through</FieldLabel>
                <Input
                  id="books-lock"
                  name="date"
                  type="date"
                  defaultValue={
                    org.booksLockedThrough
                      ? org.booksLockedThrough.toISOString().slice(0, 10)
                      : ""
                  }
                  disabled={!canManageOrg}
                />
              </Field>
              <Button type="submit" variant="outline" disabled={!canManageOrg}>
                Apply
              </Button>
            </form>
            <p className="text-xs text-muted-foreground">
              Leave empty and apply to reopen. Corrections in a closed period must be
              posted as reversals in the open period.
            </p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Team</CardTitle>
          <CardDescription>
            Roles are the authorization boundary: owner/admin manage the workspace,
            accountant keeps the books, viewer is read-only.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="overflow-x-auto border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Member</TableHead>
                  <TableHead>Joined</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead className="text-right">Remove</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {members.map((member) => {
                  const isSelf = member.userId === user.id
                  const lastOwner = member.role === "owner" && ownerCount <= 1
                  return (
                    <TableRow key={member.id}>
                      <TableCell>
                        <span className="block font-medium">{member.user.name}</span>
                        <span className="text-xs text-muted-foreground">
                          {member.user.email}
                          {isSelf ? " (you)" : ""}
                        </span>
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {formatDate(member.createdAt)}
                      </TableCell>
                      <TableCell>
                        <form action={changeMemberRoleForm} className="flex items-center gap-1">
                          <input type="hidden" name="membershipId" value={member.id} />
                          <NativeSelect
                            name="role"
                            defaultValue={member.role}
                            size="sm"
                            disabled={!canManageMembers || lastOwner}
                          >
                            {ROLES.map((option) => (
                              <NativeSelectOption key={option} value={option}>
                                {option}
                              </NativeSelectOption>
                            ))}
                          </NativeSelect>
                          <Button
                            type="submit"
                            size="sm"
                            variant="ghost"
                            disabled={!canManageMembers || lastOwner}
                          >
                            Save
                          </Button>
                        </form>
                      </TableCell>
                      <TableCell className="text-right">
                        <form action={removeMemberForm}>
                          <input type="hidden" name="membershipId" value={member.id} />
                          <Button
                            type="submit"
                            size="sm"
                            variant="ghost"
                            disabled={
                              !canManageMembers ||
                              isSelf ||
                              lastOwner ||
                              (member.role === "owner" && role !== "owner")
                            }
                          >
                            Remove
                          </Button>
                        </form>
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </div>

          {canManageMembers ? (
            <form action={addMemberForm} className="flex flex-wrap items-end gap-2">
              <Field className="min-w-64 flex-1">
                <FieldLabel htmlFor="member-email">Add an existing account</FieldLabel>
                <Input
                  id="member-email"
                  name="email"
                  type="email"
                  placeholder="teammate@company.com"
                  required
                />
                <FieldDescription>
                  They must already have a LedgerSentry account.
                </FieldDescription>
              </Field>
              <Field>
                <FieldLabel htmlFor="member-role">Role</FieldLabel>
                <NativeSelect id="member-role" name="role" defaultValue="accountant">
                  {ROLES.map((option) => (
                    <NativeSelectOption key={option} value={option}>
                      {option}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </Field>
              <Button type="submit" variant="outline">
                Add member
              </Button>
            </form>
          ) : (
            <p className="text-xs text-muted-foreground">
              Only owners and admins can manage members.
            </p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Workspaces</CardTitle>
          <CardDescription>
            Each workspace has its own books, documents, and team. You are a member of{" "}
            {workspaces.length}.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {workspaces.map((membership) => (
            <div
              key={membership.org.id}
              className="flex flex-wrap items-center gap-2 border p-3"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{membership.org.name}</p>
                <p className="text-xs text-muted-foreground">
                  {membership.org.slug} · {membership.role} · {membership.org.plan}
                </p>
              </div>
              {membership.org.id === org.id ? (
                <Badge variant="secondary">current</Badge>
              ) : (
                <form action={switchOrganization.bind(null, membership.org.id)}>
                  <Button type="submit" size="sm" variant="outline">
                    Switch
                  </Button>
                </form>
              )}
            </div>
          ))}

          <form action={createOrganizationForm} className="flex flex-wrap items-end gap-2 border-t pt-3">
            <Field className="min-w-56 flex-1">
              <FieldLabel htmlFor="new-org">New workspace</FieldLabel>
              <Input id="new-org" name="name" placeholder="Second company" required />
            </Field>
            <Button type="submit" variant="outline">
              Create workspace
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  )
}
