import type { ShippingManifestListItem, UnmanifestedOrder } from '@/lib/shipping-api'

/** Filter value: every carrier. */
export const MANIFEST_CARRIER_ALL = 'all'
/** Filter value: orders / manifests without carrier account (After Lead label, in-house). */
export const MANIFEST_CARRIER_NONE = 'none'

export function carrierFilterKey(account: { id: string } | null | undefined): string {
  return account?.id ?? MANIFEST_CARRIER_NONE
}

/** Carrier options present in manifests + pending orders (no carrier last). */
export function manifestCarrierOptions(
  manifests: Pick<ShippingManifestListItem, 'carrierAccount'>[],
  pending: Pick<UnmanifestedOrder, 'carrierAccount'>[],
): Array<{ key: string; name: string | null }> {
  const byKey = new Map<string, string | null>()
  for (const row of [...manifests, ...pending]) {
    byKey.set(carrierFilterKey(row.carrierAccount), row.carrierAccount?.name ?? null)
  }
  return [...byKey.entries()]
    .map(([key, name]) => ({ key, name }))
    .sort((a, b) => (a.name === null ? 1 : b.name === null ? -1 : a.name.localeCompare(b.name)))
}

export function matchesCarrierFilter(account: { id: string } | null | undefined, filter: string): boolean {
  return filter === MANIFEST_CARRIER_ALL || carrierFilterKey(account) === filter
}

/**
 * Open manifest an order can join: same carrier account (or both none) and compatible
 * warehouse. A manifest is one carrier handover, so carriers are never mixed.
 */
export function pickManifestForOrder(
  manifests: ShippingManifestListItem[],
  order: Pick<UnmanifestedOrder, 'carrierAccount' | 'warehouse'>,
  preferredId?: string | null,
): ShippingManifestListItem | null {
  const fits = manifests.filter(
    (m) =>
      !m.locked &&
      m.status === 'OPEN' &&
      carrierFilterKey(m.carrierAccount) === carrierFilterKey(order.carrierAccount) &&
      (!m.warehouse || !order.warehouse || m.warehouse.id === order.warehouse.id),
  )
  return fits.find((m) => m.id === preferredId) ?? fits[0] ?? null
}
