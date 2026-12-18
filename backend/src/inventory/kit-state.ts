import type { PrismaClient, VariantKitSource } from '@prisma/client'

export type { VariantKitSource }

export type KitState = {
  kitSource: VariantKitSource
  kitPendingShopify: boolean
  kitIgnoredAt: Date | null
  fromColumns: true
}

function emptyState(): KitState {
  return {
    kitSource: 'NONE',
    kitPendingShopify: false,
    kitIgnoredAt: null,
    fromColumns: true,
  }
}

/**
 * Read kit state from Variant.kitSource / kitPendingShopify / kitIgnoredAt.
 * Marker barcodes (al:kit:*) were removed by migration B — columns only.
 */
export async function loadKitStateMap(
  prisma: PrismaClient,
  tenantId: string,
  variantIds: string[],
): Promise<Map<string, KitState>> {
  const ids = [...new Set(variantIds.filter(Boolean))]
  const out = new Map<string, KitState>()
  for (const id of ids) out.set(id, emptyState())
  if (!ids.length) return out

  const rows = await prisma.variant.findMany({
    where: { tenantId, id: { in: ids } },
    select: {
      id: true,
      kitSource: true,
      kitPendingShopify: true,
      kitIgnoredAt: true,
    },
  })
  for (const r of rows) {
    out.set(r.id, {
      kitSource: r.kitSource,
      kitPendingShopify: r.kitPendingShopify,
      kitIgnoredAt: r.kitIgnoredAt,
      fromColumns: true,
    })
  }
  return out
}

export function isKitShopifyFromState(state: KitState | undefined): boolean {
  return state?.kitSource === 'SHOPIFY'
}

export function isKitPendingFromState(state: KitState | undefined): boolean {
  return Boolean(state?.kitPendingShopify)
}

export function isKitIgnoredFromState(state: KitState | undefined): boolean {
  return Boolean(state?.kitIgnoredAt)
}

/** @deprecated Columns always present after migrate deploy on the new project. */
export async function kitStateColumnsReady(_prisma: PrismaClient): Promise<boolean> {
  return true
}

/** @deprecated No-op — probe cache removed. */
export function resetKitStateColumnsCache() {}
