/**
 * Images libres via Pexels (proxy backend).
 *
 * Décision : les photos Pexels sont stockées comme URL CDN Pexels (hotlink),
 * pas copiées sur S3 — licence Pexels, pas de JWT requis à l’affichage.
 * Les uploads marchands passent par S3 (`uploadBuilderImageFile`).
 */
import { apiFetch } from '@/lib/api'

export type StockImagePhoto = {
  id: number
  alt: string
  photographer: string
  url: string
  thumbnailUrl: string
}

export type StockImageSearchResponse = {
  enabled: boolean
  photos: StockImagePhoto[]
  page: number
  perPage: number
  totalResults: number
  hasMore: boolean
}

export async function fetchStockImagesEnabled(): Promise<boolean> {
  try {
    const res = await apiFetch<{ enabled: boolean }>('/storefront/stock-images')
    return Boolean(res.enabled)
  } catch {
    return false
  }
}

export async function searchStockImages(
  query: string,
  page = 1,
): Promise<StockImageSearchResponse> {
  const q = encodeURIComponent(query.trim())
  return apiFetch<StockImageSearchResponse>(
    `/storefront/stock-images/search?q=${q}&page=${page}`,
  )
}
