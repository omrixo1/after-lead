import type { ProductQuery } from './types'

export const DEFAULT_PRODUCT_QUERY: ProductQuery = {
  source: 'collection',
  collectionId: 'col-soins-visage',
  limit: 6,
  includeSubcollections: false,
}
