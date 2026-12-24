import { apiFetch } from '@/lib/api'

export type PackComponent = {
  variantId: string
  qty: number
  free?: boolean
  title?: string
  sku?: string | null
  barcode?: string | null
  imageUrl?: string | null
}

export type PackRow = {
  id: string
  productId: string
  title: string
  imageUrl: string | null
  sku: string | null
  barcode: string | null
  price: number
  compareAtPrice: number | null
  active: boolean
  boutique: { id: string; name: string } | null
  components: PackComponent[]
  componentCount?: number
  syncedFromShopify?: boolean
  hasChannelMapping?: boolean
  packTemplate: { id: string; code: string; name: string } | null
  available: number | null
  kitLimiting?: { variantId: string; title: string; available: number; qty: number } | null
  prepackFree: number
  /** null when a component is missing costPrice. */
  marginHint: number | null
  marginMissingCost?: string | null
  openOrderCount?: number
  /** Ready parcels still on a previous composition of this kit. */
  oldCompositionParcels?: number
}

export function fetchPack(token: string, id: string) {
  return apiFetch<PackRow>(`/inventory/packs/${encodeURIComponent(id)}`, { token })
}

export function fetchPacks(
  token: string,
  opts?: { boutiqueId?: string; warehouseId?: string; q?: string },
) {
  const q = new URLSearchParams()
  if (opts?.boutiqueId) q.set('boutiqueId', opts.boutiqueId)
  if (opts?.warehouseId) q.set('warehouseId', opts.warehouseId)
  if (opts?.q) q.set('q', opts.q)
  const qs = q.toString()
  return apiFetch<{ items: PackRow[] }>(`/inventory/packs${qs ? `?${qs}` : ''}`, { token })
}

export type KitCandidate = {
  variantId: string
  productId: string
  title: string
  variantTitle: string
  sku: string | null
  imageUrl: string | null
  price: number
  reason: 'title' | 'shopify_pending'
  boutique: { id: string; name: string } | null
  orderCount: number
}

export function fetchKitCandidates(token: string) {
  return apiFetch<{ items: KitCandidate[] }>(`/inventory/packs/candidates`, { token })
}

export function fetchKitCandidateCount(token: string) {
  return apiFetch<{ total: number }>(`/inventory/packs/candidates/count`, { token })
}

export function ignoreKitCandidates(token: string, variantIds: string[]) {
  return apiFetch<{ ignored: number }>(`/inventory/packs/candidates/ignore`, {
    method: 'POST',
    token,
    body: JSON.stringify({ variantIds }),
  })
}

/** Attach kit components to an existing catalogue variant (keeps SKU / price / name). */
export function definePack(
  token: string,
  body: { variantId: string; components: Array<{ componentVariantId: string; qty: number; free?: boolean }> },
) {
  return apiFetch<PackRow>(`/inventory/packs/define`, {
    method: 'POST',
    token,
    body: JSON.stringify(body),
  })
}

export function createPack(
  token: string,
  body: {
    title: string
    boutiqueId: string
    sku?: string | null
    barcode?: string | null
    price: number
    compareAtPrice?: number | null
    imageUrl?: string | null
    components: Array<{ componentVariantId: string; qty: number; free?: boolean }>
    active?: boolean
  },
) {
  return apiFetch<PackRow>(`/inventory/packs`, {
    method: 'POST',
    token,
    body: JSON.stringify(body),
  })
}

export function updatePack(
  token: string,
  id: string,
  body: Partial<{
    title: string
    boutiqueId: string
    sku: string | null
    barcode: string | null
    price: number
    compareAtPrice: number | null
    imageUrl: string | null
    components: Array<{ componentVariantId: string; qty: number; free?: boolean }>
    active: boolean
    applyToOpenOrders: boolean
  }>,
) {
  return apiFetch<PackRow>(`/inventory/packs/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    token,
    body: JSON.stringify(body),
  })
}
