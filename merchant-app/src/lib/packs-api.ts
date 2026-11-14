import { apiFetch } from '@/lib/api'

export type PackComponent = {
  variantId: string
  qty: number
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
  packTemplate: { id: string; code: string; name: string } | null
  available: number | null
  prepackFree: number
  marginHint: number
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
    components: Array<{ componentVariantId: string; qty: number }>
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
    components: Array<{ componentVariantId: string; qty: number }>
    active: boolean
  }>,
) {
  return apiFetch<PackRow>(`/inventory/packs/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    token,
    body: JSON.stringify(body),
  })
}
