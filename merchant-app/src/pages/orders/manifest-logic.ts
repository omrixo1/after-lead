// i18n-ignore-file — pure logic (carrier keys, Tunis day bounds); no UI copy.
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

/** Calendar day in Africa/Tunis (en-CA → YYYY-MM-DD). */
export function tunisDayKey(isoOrDate: string | Date): string {
  const d = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Tunis' }).format(d)
}

export function isSameTunisDay(iso: string, now = new Date()): boolean {
  return tunisDayKey(iso) === tunisDayKey(now)
}

/**
 * Open manifest an order can join: same carrier account (or both none), compatible
 * warehouse, and **created today** (Africa/Tunis). One handover sheet per day —
 * never reuse yesterday’s OPEN manifest.
 */
export function pickManifestForOrder(
  manifests: ShippingManifestListItem[],
  order: Pick<UnmanifestedOrder, 'carrierAccount' | 'warehouse'>,
  preferredId?: string | null,
  now = new Date(),
): ShippingManifestListItem | null {
  const fits = manifests.filter(
    (m) =>
      !m.locked &&
      m.status === 'OPEN' &&
      isSameTunisDay(m.createdAt, now) &&
      carrierFilterKey(m.carrierAccount) === carrierFilterKey(order.carrierAccount) &&
      (!m.warehouse || !order.warehouse || m.warehouse.id === order.warehouse.id),
  )
  return fits.find((m) => m.id === preferredId) ?? fits[0] ?? null
}

export type AddToManifestResult = {
  added: number
  /** Manifest the first added order landed in (to open it afterwards). */
  firstManifestId: string | null
  failures: Array<{ order: UnmanifestedOrder; error: unknown }>
}

/**
 * Adds orders to a fitting open manifest, creating one per carrier + warehouse when none fits.
 * Sequential on purpose: a manifest created for the first order is reused by the next ones.
 */
export async function addOrdersToManifests(
  orders: UnmanifestedOrder[],
  ctx: {
    manifests: ShippingManifestListItem[]
    preferredId?: string | null
    create: (order: UnmanifestedOrder) => Promise<string>
    add: (manifestId: string, orderId: string) => Promise<unknown>
  },
): Promise<AddToManifestResult> {
  const created = new Map<string, string>()
  const result: AddToManifestResult = { added: 0, firstManifestId: null, failures: [] }
  for (const order of orders) {
    const key = `${carrierFilterKey(order.carrierAccount)}|${order.warehouse?.id ?? ''}`
    try {
      let manifestId =
        created.get(key) ?? pickManifestForOrder(ctx.manifests, order, ctx.preferredId)?.id
      if (!manifestId) {
        manifestId = await ctx.create(order)
        created.set(key, manifestId)
      }
      await ctx.add(manifestId, order.id)
      result.added += 1
      result.firstManifestId ??= manifestId
    } catch (error) {
      result.failures.push({ order, error })
    }
  }
  return result
}
