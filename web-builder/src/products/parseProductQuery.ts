import { DEFAULT_PRODUCT_QUERY } from '@/products/defaults'
import type { ProductQuery } from '@/products/types'

export function parseProductQuery(value: unknown): ProductQuery {
  if (value && typeof value === 'object') {
    const q = value as Record<string, unknown>
    return {
      source: q.source === 'manual' ? 'manual' : 'collection',
      collectionId: typeof q.collectionId === 'string' ? q.collectionId : undefined,
      productIds: Array.isArray(q.productIds)
        ? q.productIds.filter((id): id is string => typeof id === 'string')
        : undefined,
      limit: typeof q.limit === 'number' && q.limit > 0 ? q.limit : DEFAULT_PRODUCT_QUERY.limit,
      includeSubcollections: q.includeSubcollections === true,
    }
  }
  return { ...DEFAULT_PRODUCT_QUERY }
}
