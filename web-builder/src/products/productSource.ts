import { readBridgeCatalog } from '@/lib/builder-bridge'
import { MOCK_COLLECTIONS, MOCK_PRODUCTS } from '@/products/mockProducts'
import {
  fetchCatalogCollections,
  fetchCatalogProducts,
  type DashboardCatalogProduct,
  type DashboardCollection,
} from '@/lib/dashboard-api'
import type { Collection, Product } from './types'

/**
 * Couche d'accès catalogue — SEUL point d'entrée pour le builder.
 * Lit le catalogue marchand partagé via la mock API du dashboard ERP.
 */

let productsCache: Product[] | null = null
let collectionsCache: Collection[] | null = null
let loadPromise: Promise<void> | null = null

function mapProduct(p: DashboardCatalogProduct): Product {
  return {
    id: p.id,
    title: p.title,
    price: p.price,
    compareAtPrice: p.compareAtPrice,
    currency: p.currency,
    image: p.images[0] ?? '',
    images: p.images,
    inStock: p.inStock,
    stockQty: p.stockQty,
    collectionIds: p.collectionIds,
    handle: p.handle,
  }
}

function mapCollection(c: DashboardCollection): Collection {
  return {
    id: c.id,
    title: c.title,
    handle: c.handle,
    productIds: c.productIds,
    parentId: c.parentId ?? null,
  }
}

async function ensureCatalogLoaded(): Promise<void> {
  if (productsCache && collectionsCache) return
  if (loadPromise) return loadPromise

  loadPromise = (async () => {
    const bridged = readBridgeCatalog()
    if (bridged) {
      productsCache =
        bridged.products.length > 0 ? bridged.products : [...MOCK_PRODUCTS]
      collectionsCache =
        bridged.collections.length > 0 ? bridged.collections : [...MOCK_COLLECTIONS]
      return
    }

    const [products, collections] = await Promise.all([
      fetchCatalogProducts(),
      fetchCatalogCollections(),
    ])
    productsCache =
      products.length > 0 ? products.map(mapProduct) : [...MOCK_PRODUCTS]
    collectionsCache =
      collections.length > 0 ? collections.map(mapCollection) : [...MOCK_COLLECTIONS]
  })()

  try {
    await loadPromise
  } catch {
    loadPromise = null
    throw new Error('Impossible de charger le catalogue depuis le dashboard.')
  }
}

/** Invalide le cache — ex. après édition prix côté catalogue (rechargement page). */
export function invalidateCatalogCache(): void {
  productsCache = null
  collectionsCache = null
  loadPromise = null
}

function delay<T>(value: T, ms = 80): Promise<T> {
  return new Promise((resolve) => setTimeout(() => resolve(value), ms))
}

export function getProductsByIds(ids: string[]): Promise<Product[]> {
  return ensureCatalogLoaded().then(() => {
    const byId = new Map((productsCache ?? []).map((p) => [p.id, p]))
    const products = ids.map((id) => byId.get(id)).filter((p): p is Product => p != null)
    return delay(products)
  })
}

export function getProductsByCollection(
  collectionId: string,
  limit?: number,
  includeSubcollections = false,
): Promise<Product[]> {
  return ensureCatalogLoaded().then(() => {
    const allCollections = collectionsCache ?? []
    const collection = allCollections.find((c) => c.id === collectionId)
    if (!collection) return delay([])

    const productIdSet = new Set<string>(collection.productIds)
    if (includeSubcollections) {
      const walkDescendants = (parentId: string) => {
        for (const child of allCollections.filter((c) => c.parentId === parentId)) {
          for (const pid of child.productIds) productIdSet.add(pid)
          walkDescendants(child.id)
        }
      }
      walkDescendants(collectionId)
    }

    const byId = new Map((productsCache ?? []).map((p) => [p.id, p]))
    const products = [...productIdSet]
      .map((id) => byId.get(id))
      .filter((p): p is Product => p != null)

    const capped = limit != null ? products.slice(0, limit) : products
    return delay(capped)
  })
}

export function getCollections(): Promise<Collection[]> {
  return ensureCatalogLoaded().then(() => delay([...(collectionsCache ?? [])]))
}

export function searchProducts(query: string): Promise<Product[]> {
  return ensureCatalogLoaded().then(() => {
    const q = query.trim().toLowerCase()
    const all = productsCache ?? []
    if (!q) return delay([...all])

    const results = all.filter(
      (p) =>
        p.title.toLowerCase().includes(q) ||
        p.handle.toLowerCase().includes(q) ||
        p.id.toLowerCase().includes(q),
    )
    return delay(results)
  })
}
