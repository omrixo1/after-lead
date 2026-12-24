import { apiFetch } from '@/lib/api'

export type OfferSource = 'override' | 'default' | 'base'

export type VariantOfferSpec = {
  units: number
  /** Fixed price of the N units, or null. */
  price: number | null
  /** Discount % on N × unit price, or null. */
  discountPct: number | null
  source: OfferSource
  /** A size every product has (Unité, workspace default offers): cannot be removed per product. */
  workspaceDefault?: boolean
}

export type VariantOffers = {
  variantId: string
  /** Catalog unit price of the variant. */
  unitPrice: number
  offers: VariantOfferSpec[]
}

export type OfferDefault = { units: number; discountPct: number }

export function fetchVariantOffers(token: string, variantIds: string[]) {
  return apiFetch<{ items: VariantOffers[] }>(`/offers/variants?variantIds=${encodeURIComponent(variantIds.join(','))}`, { token })
}

export function saveVariantOffers(
  token: string,
  variantId: string,
  offers: Array<{ units: number; price?: number | null; discountPct?: number | null; reset?: boolean }>,
) {
  return apiFetch<VariantOffers | null>(`/offers/variants/${encodeURIComponent(variantId)}`, {
    method: 'PUT',
    token,
    body: JSON.stringify({ offers }),
  })
}

/** A pack the shop already sells (same variant, quantity and total on ≥ 3 Shopify orders): a suggestion only. */
export type DetectedPack = { variantId: string; units: number; price: number; orders: number }

export function fetchDetectedPacks(token: string, productId: string) {
  return apiFetch<{ items: DetectedPack[] }>(`/offers/detected?productId=${encodeURIComponent(productId)}`, { token })
}

export function fetchOfferDefaults(token: string) {
  return apiFetch<{ items: OfferDefault[] }>('/offers/defaults', { token })
}

export function saveOfferDefaults(token: string, items: OfferDefault[]) {
  return apiFetch<{ items: OfferDefault[] }>('/offers/defaults', {
    method: 'PUT',
    token,
    body: JSON.stringify({ items }),
  })
}

/** Stock side of a variant's offers: free units (null = never blocked) and the sizes with a ready bag. */
export type VariantAvailability = {
  variantId: string
  tracked: boolean
  available: number | null
  readyBags: number[]
}

export function fetchOfferAvailability(token: string, variantIds: string[]) {
  return apiFetch<{ items: VariantAvailability[] }>(
    `/offers/availability?variantIds=${encodeURIComponent(variantIds.join(','))}`,
    { token },
  )
}

/** A row of « Tous les produits » (« + Ajouter »): a variant of the active catalogue with its offers and stock. */
export type CatalogRow = {
  productId: string
  variantId: string
  title: string
  variantTitle: string | null
  imageUrl: string | null
  sku: string | null
  /** Catalog unit price of the variant. */
  price: number
  availability: VariantAvailability
  /** Null for a pack: sold as one unit. */
  offers: VariantOffers | null
  isBundle?: boolean
  kitComponentCount?: number
}

/** The whole active catalogue, in stock first (the picker filters it locally). */
export function fetchOfferCatalog(token: string) {
  return apiFetch<{ items: CatalogRow[]; truncated: boolean }>('/offers/catalog', { token })
}

/** A cross-sell product of « + Ajouter »: the variant that gets sold, its offers come from /offers/variants. */
export type CrossSellProduct = {
  productId: string
  variantId: string
  title: string
  variantTitle: string | null
  imageUrl: string | null
  sku: string | null
  /** Catalog unit price of the variant. */
  price: number
}

export function fetchOfferSuggestions(token: string, productIds: string[]) {
  return apiFetch<{ source: 'manual' | 'topSellers'; items: CrossSellProduct[] }>(
    `/offers/suggestions?productIds=${encodeURIComponent(productIds.join(','))}`,
    { token },
  )
}
