import { buildQuery } from '@/lib/api'
import { publicStorefrontFetch } from '@/lib/public-storefront-api'
import type { Product, ProductQuery } from '@/products/types'

type PublicProductDto = {
  id: string
  title: string
  handle: string
  description: string | null
  salePrice: number
  compareAtPrice: number | null
  currency: string
  images: string[]
  inStock: boolean
  stockQty: number
  collectionIds: string[]
}

type PublicProductsPage = {
  data: PublicProductDto[]
  total: number
  nextCursor: string | null
  hasMore: boolean
}

function mapPublicProduct(row: PublicProductDto): Product {
  return {
    id: row.id,
    title: row.title,
    price: row.salePrice,
    compareAtPrice: row.compareAtPrice ?? undefined,
    currency: 'TND',
    image: row.images[0] ?? '',
    images: row.images,
    inStock: row.inStock,
    stockQty: row.stockQty,
    collectionIds: row.collectionIds,
    handle: row.handle,
  }
}

async function fetchPublicProductsPage(
  storefrontHost: string,
  params: Record<string, string | number | undefined | null>,
): Promise<PublicProductsPage> {
  return publicStorefrontFetch<PublicProductsPage>(
    `/public/products${buildQuery(params)}`,
    storefrontHost,
  )
}

async function fetchAllPublicProducts(
  storefrontHost: string,
  filters: { collectionId?: string; q?: string; max?: number },
): Promise<Product[]> {
  const items: PublicProductDto[] = []
  let cursor: string | undefined
  const max = filters.max ?? 100

  do {
    const page = await fetchPublicProductsPage(storefrontHost, {
      collectionId: filters.collectionId,
      q: filters.q,
      cursor,
      limit: Math.min(100, max - items.length),
    })
    items.push(...page.data)
    if (!page.hasMore || items.length >= max) break
    cursor = page.nextCursor ?? undefined
  } while (cursor)

  return items.slice(0, max).map(mapPublicProduct)
}

/** Hydrate une ProductQuery depuis l’API publique (prix serveur, produits publiés). */
export async function hydratePublicProductQuery(
  storefrontHost: string,
  query: ProductQuery,
): Promise<Product[]> {
  if (query.source === 'collection' && query.collectionId) {
    const products = await fetchAllPublicProducts(storefrontHost, {
      collectionId: query.collectionId,
      max: query.limit,
    })
    return products.slice(0, query.limit)
  }

  if (query.source === 'manual' && query.productIds && query.productIds.length > 0) {
    const all = await fetchAllPublicProducts(storefrontHost, { max: 200 })
    const byId = new Map(all.map((p) => [p.id, p]))
    const order = new Map(query.productIds.map((id, i) => [id, i]))
    return query.productIds
      .map((id) => byId.get(id))
      .filter((p): p is Product => p != null)
      .sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0))
      .slice(0, query.limit)
  }

  return []
}
