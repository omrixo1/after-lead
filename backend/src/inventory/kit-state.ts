import type { PrismaClient } from '@prisma/client'

import {
  KIT_IGNORE_BARCODE_PREFIX,
  KIT_PENDING_BARCODE_PREFIX,
  KIT_SHOPIFY_BARCODE_PREFIX,
  isKitIgnoreBarcode,
  isKitPendingBarcode,
  isKitShopifyBarcode,
} from './kit-shopify-marker'

export type VariantKitSource = 'NONE' | 'MANUAL' | 'SHOPIFY'

export type KitState = {
  kitSource: VariantKitSource
  kitPendingShopify: boolean
  kitIgnoredAt: Date | null
  /** True when values came from Variant columns (migration A applied). */
  fromColumns: boolean
}

let columnsReady: boolean | null = null

/** Cached probe: Variant.kitSource exists (migration A applied). */
export async function kitStateColumnsReady(prisma: PrismaClient): Promise<boolean> {
  if (columnsReady != null) return columnsReady
  try {
    const rows = await prisma.$queryRaw<Array<{ exists: boolean }>>`
      SELECT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'Variant'
          AND column_name = 'kitSource'
      ) AS exists
    `
    columnsReady = Boolean(rows[0]?.exists)
  } catch {
    columnsReady = false
  }
  return columnsReady
}

/** Test helper — reset the columns probe cache. */
export function resetKitStateColumnsCache() {
  columnsReady = null
}

function emptyState(): KitState {
  return {
    kitSource: 'NONE',
    kitPendingShopify: false,
    kitIgnoredAt: null,
    fromColumns: false,
  }
}

/**
 * Prefer Variant.kitSource / kitPendingShopify / kitIgnoredAt when migration A is applied;
 * otherwise (or as merge) fall back to al:kit:* marker barcodes.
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

  if (await kitStateColumnsReady(prisma)) {
    try {
      const rows = await prisma.$queryRawUnsafe<
        Array<{
          id: string
          kitSource: string
          kitPendingShopify: boolean
          kitIgnoredAt: Date | null
        }>
      >(
        `SELECT id, "kitSource"::text AS "kitSource", "kitPendingShopify", "kitIgnoredAt"
         FROM "Variant"
         WHERE "tenantId" = $1 AND id = ANY($2::text[])`,
        tenantId,
        ids,
      )
      for (const r of rows) {
        const source = (r.kitSource === 'MANUAL' || r.kitSource === 'SHOPIFY' ? r.kitSource : 'NONE') as VariantKitSource
        out.set(r.id, {
          kitSource: source,
          kitPendingShopify: Boolean(r.kitPendingShopify),
          kitIgnoredAt: r.kitIgnoredAt ? new Date(r.kitIgnoredAt) : null,
          fromColumns: true,
        })
      }
    } catch {
      // Columns race / drift — fall through to markers.
    }
  }

  const markers = await prisma.variantBarcode.findMany({
    where: {
      tenantId,
      variantId: { in: ids },
      OR: [
        { value: { startsWith: KIT_SHOPIFY_BARCODE_PREFIX } },
        { value: { startsWith: KIT_PENDING_BARCODE_PREFIX } },
        { value: { startsWith: KIT_IGNORE_BARCODE_PREFIX } },
      ],
    },
    select: { variantId: true, value: true, createdAt: true },
  })
  for (const m of markers) {
    const cur = out.get(m.variantId) ?? emptyState()
    if (isKitShopifyBarcode(m.value) && cur.kitSource === 'NONE') {
      cur.kitSource = 'SHOPIFY'
    }
    if (isKitPendingBarcode(m.value) && !cur.kitPendingShopify) {
      cur.kitPendingShopify = true
    }
    if (isKitIgnoreBarcode(m.value) && !cur.kitIgnoredAt) {
      cur.kitIgnoredAt = m.createdAt
    }
    out.set(m.variantId, cur)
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
