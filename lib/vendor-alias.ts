import { prisma } from "@/lib/db"
import { normalizeEntityName } from "@/lib/fuzzy"

/**
 * A vendor alias is a confirmed identity: "the payer string ABC Trading on the
 * bank feed is really ABC Traders Ltd". Aliases are per workspace, learned when
 * a human approves a fuzzy reconciliation match, and are consulted before
 * treating a payer as a different vendor.
 */
export interface AliasRecord {
  alias: string
  aliasClean: string
  vendor: string
  vendorClean: string
  source: string
  confidence: number
}

export type AliasIndex = Map<string, AliasRecord>

type AliasClient = {
  vendorAlias: {
    findMany: (args: { where: { orgId: string } }) => Promise<
      Array<{
        alias: string
        aliasClean: string
        vendor: string
        vendorClean: string
        source: string
        confidence: number
      }>
    >
    findUnique: (args: {
      where: { orgId_alias: { orgId: string; alias: string } }
    }) => Promise<{ alias: string; confidence: number } | null>
    upsert: (args: {
      where: { orgId_alias: { orgId: string; alias: string } }
      create: {
        orgId: string
        alias: string
        aliasClean: string
        vendor: string
        vendorClean: string
        source: string
        confidence: number
        createdBy?: string | null
      }
      update: {
        vendor: string
        vendorClean: string
        source: string
        confidence: number
      }
    }) => Promise<AliasRecord>
  }
}

export async function loadVendorAliasIndex(
  orgId: string,
  client: AliasClient = prisma as unknown as AliasClient,
): Promise<AliasIndex> {
  const rows = await client.vendorAlias.findMany({ where: { orgId } })
  const index: AliasIndex = new Map()
  for (const row of rows) {
    const existing = index.get(row.aliasClean)
    if (!existing || row.confidence >= existing.confidence) {
      index.set(row.aliasClean, {
        alias: row.alias,
        aliasClean: row.aliasClean,
        vendor: row.vendor,
        vendorClean: row.vendorClean,
        source: row.source,
        confidence: row.confidence,
      })
    }
  }
  return index
}

export function resolveVendorAlias(
  index: AliasIndex,
  name: string,
): AliasRecord | null {
  const clean = normalizeEntityName(name)
  if (!clean) return null
  return index.get(clean) ?? null
}

/** True when both names belong to the same vendor, directly or via an alias. */
export function isSameVendor(
  index: AliasIndex,
  nameA: string,
  nameB: string,
): boolean {
  const a = normalizeEntityName(nameA)
  const b = normalizeEntityName(nameB)
  if (!a || !b) return false
  if (a === b) return true
  const aliasA = index.get(a)
  const aliasB = index.get(b)
  const vendorA = aliasA?.vendorClean ?? a
  const vendorB = aliasB?.vendorClean ?? b
  return vendorA === vendorB
}

export async function learnVendorAlias(
  input: {
    orgId: string
    alias: string
    vendor: string
    source?: string
    confidence?: number
    createdBy?: string | null
  },
  client: AliasClient = prisma as unknown as AliasClient,
): Promise<AliasRecord | null> {
  const alias = input.alias.trim().slice(0, 200)
  const aliasClean = normalizeEntityName(alias)
  const vendor = input.vendor.trim().slice(0, 200)
  const vendorClean = normalizeEntityName(vendor)

  if (!aliasClean || !vendorClean || aliasClean === vendorClean) return null

  const existing = await client.vendorAlias.findUnique({
    where: { orgId_alias: { orgId: input.orgId, alias } },
  })
  const confidence = Math.max(existing?.confidence ?? 0, input.confidence ?? 100)

  return client.vendorAlias.upsert({
    where: { orgId_alias: { orgId: input.orgId, alias } },
    create: {
      orgId: input.orgId,
      alias,
      aliasClean,
      vendor,
      vendorClean,
      source: input.source ?? "review",
      confidence,
      createdBy: input.createdBy ?? null,
    },
    update: {
      vendor,
      vendorClean,
      source: input.source ?? "review",
      confidence,
    },
  })
}
