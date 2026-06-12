import type { Collection, Product } from '@/dashboard/data/types'

const STORAGE_KEY = 'erp_catalog_list_cache_v1'
const TTL_MS = 5 * 60 * 1000

export type CatalogListCache = {
  websiteId: string
  products: Product[]
  collections: Collection[]
  productsCursor: string | null
  productsHasMore: boolean
  productsTotal: number
  collectionsCursor: string | null
  collectionsHasMore: boolean
  fetchedAt: number
}

function readEnvelope(): CatalogListCache | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as CatalogListCache
    if (!parsed?.websiteId || !Array.isArray(parsed.products) || !Array.isArray(parsed.collections)) {
      return null
    }
    if (Date.now() - parsed.fetchedAt > TTL_MS) return null
    return parsed
  } catch {
    return null
  }
}

export function readCatalogListCache(websiteId: string): CatalogListCache | null {
  const cached = readEnvelope()
  if (!cached || cached.websiteId !== websiteId) return null
  return cached
}

export function writeCatalogListCache(snapshot: Omit<CatalogListCache, 'fetchedAt'>): void {
  try {
    const payload: CatalogListCache = { ...snapshot, fetchedAt: Date.now() }
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(payload))
  } catch {
    // ignore
  }
}

export function clearCatalogListCache(): void {
  try {
    sessionStorage.removeItem(STORAGE_KEY)
  } catch {
    // ignore
  }
}
