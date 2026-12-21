import type { StoredOrderLine } from './inventory.types'

/** Frozen kit / quantity-offer component on an order line. */
export type KitSnapshotComponent = {
  /** Existing consumers (pick, labels, returns) read this. */
  variantId: string
  componentVariantId: string
  qty: number
  title?: string
  /** Unit cost in TND at snapshot time. */
  unitCost?: number | null
  /** Cost only — no share of kit revenue. */
  free?: boolean
}

export function kitComponentId(c: { variantId?: string | null; componentVariantId?: string | null }): string {
  return String(c.componentVariantId || c.variantId || '')
}

export function lineKitComponents(line: Pick<StoredOrderLine, 'bundleComponents'>): KitSnapshotComponent[] {
  const raw = line.bundleComponents
  if (!Array.isArray(raw) || !raw.length) return []
  const out: KitSnapshotComponent[] = []
  for (const c of raw) {
    const id = kitComponentId(c)
    const qty = Math.trunc(Number(c.qty) || 0)
    if (!id || qty <= 0) continue
    out.push({
      variantId: id,
      componentVariantId: id,
      qty,
      title: c.title,
      unitCost: c.unitCost ?? null,
      free: Boolean(c.free),
    })
  }
  return out
}

export function snapshotFromCatalog(
  components: Array<{
    componentVariantId: string
    qty: number
    title?: string | null
    unitCost?: number | null
    free?: boolean
  }>,
): KitSnapshotComponent[] {
  return components
    .filter((c) => c.componentVariantId && c.qty > 0)
    .map((c) => ({
      variantId: c.componentVariantId,
      componentVariantId: c.componentVariantId,
      qty: Math.trunc(c.qty),
      title: c.title || undefined,
      unitCost: c.unitCost ?? null,
      free: Boolean(c.free),
    }))
}

/** Open orders that still hold a kit (not shipped / not terminal). */
export const KIT_OPEN_ORDER_STATUSES = [
  'PENDING',
  'CONFIRMED',
  'AWAITING_STOCK',
  'AWAITING_PARCEL',
  'PACKING',
  'READY_TO_SHIP',
  'POSTPONED',
  'UNREACHABLE',
  'ON_HOLD',
] as const
