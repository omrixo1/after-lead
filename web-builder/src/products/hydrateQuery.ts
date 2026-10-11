import { DEFAULT_PRODUCT_QUERY } from '@/products/defaults'

import { demoProducts } from './mockProducts'
import { getProductsByCollection, getProductsByIds } from './productSource'
import type { Product, ProductQuery } from './types'

function withDemoFallback(products: Product[], limit: number): Product[] {
  if (products.length > 0) return products
  return demoProducts(limit || DEFAULT_PRODUCT_QUERY.limit)
}

export async function hydrateProductQuery(query: ProductQuery): Promise<Product[]> {
  const limit = query.limit || DEFAULT_PRODUCT_QUERY.limit

  if (query.source === 'collection' && query.collectionId) {
    const products = await getProductsByCollection(
      query.collectionId,
      limit,
      query.includeSubcollections === true,
    )
    return withDemoFallback(products, limit)
  }

  if (query.source === 'manual' && query.productIds && query.productIds.length > 0) {
    const products = await getProductsByIds(query.productIds)
    const order = new Map(query.productIds.map((id, i) => [id, i]))
    const sorted = products
      .sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0))
      .slice(0, limit)
    return withDemoFallback(sorted, limit)
  }

  return demoProducts(limit)
}
