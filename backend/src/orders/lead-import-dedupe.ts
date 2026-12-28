import type { StoredOrderLine } from '../inventory/inventory.types'
import { isOpenOrderStatus, type ExistingPhoneHit } from './lead-import-classify'

export const LEAD_DUP_WINDOW_MS = 30 * 24 * 60 * 60 * 1000

export type LeadCatalogVariant = {
  id: string
  sku: string | null
  title: string | null
  price: unknown
  imageUrl: string | null
  requiresShipping: boolean
  product: { id: string; title: string; imageUrl: string | null }
}

/**
 * A phone already on an open order, or on any order from the last 30 days,
 * is a duplicate unless the importer checked « importer quand même ».
 * The same phone in the same batch is always blocked (unique index).
 */
export function leadPhoneBlocksImport(
  hits: Array<Pick<ExistingPhoneHit, 'status' | 'createdAt'>>,
  importDuplicates: boolean,
  now = new Date(),
): boolean {
  if (importDuplicates) return false
  const since = new Date(now.getTime() - LEAD_DUP_WINDOW_MS)
  return hits.some((hit) => isOpenOrderStatus(hit.status) || hit.createdAt >= since)
}

export function leadImportProductQuery(
  rowProduct: string | null | undefined,
  defaultProduct: string | null | undefined,
): string | null {
  const query = String(rowProduct ?? '').trim() || String(defaultProduct ?? '').trim()
  return query || null
}

/** No product chosen → no lines. Never a placeholder « Article ». */
export function leadImportLines(catalog: LeadCatalogVariant[], query: string | null): StoredOrderLine[] {
  if (!query) return []
  const q = query.trim().toLowerCase()
  const bySku = catalog.find((v) => (v.sku ?? '').trim().toLowerCase() === q)
  const byName =
    bySku ??
    catalog.find((v) => v.product.title.trim().toLowerCase() === q) ??
    catalog.find((v) => `${v.product.title} ${v.title ?? ''}`.trim().toLowerCase() === q)
  if (!byName) {
    return [
      {
        title: query.trim(),
        quantity: 1,
        unitPrice: 0,
        mappingStatus: 'UNMAPPED',
        lineType: 'PRODUCT',
      },
    ]
  }
  const catalogTitle = byName.product.title + (byName.title ? ` — ${byName.title}` : '')
  return [
    {
      title: catalogTitle,
      variantTitle: byName.title || undefined,
      quantity: 1,
      unitPrice: Number(byName.price ?? 0) || 0,
      sku: byName.sku ?? undefined,
      variantId: byName.id,
      mappingStatus: 'MAPPED',
      lineType: 'PRODUCT',
      requiresShipping: byName.requiresShipping,
      imageUrl: byName.imageUrl || byName.product.imageUrl || undefined,
    },
  ]
}
