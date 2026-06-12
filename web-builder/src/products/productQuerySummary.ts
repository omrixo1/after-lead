import { getCollections } from './productSource'
import type { ProductQuery } from './types'

let collectionsCache: Awaited<ReturnType<typeof getCollections>> | null = null

async function loadCollections() {
  if (!collectionsCache) collectionsCache = await getCollections()
  return collectionsCache
}

export async function productQuerySummary(query: ProductQuery): Promise<string> {
  if (query.source === 'collection' && query.collectionId) {
    const collections = await loadCollections()
    const col = collections.find((c) => c.id === query.collectionId)
    const allCollections = collections
    let total = col?.productIds.length ?? 0
    if (col && query.includeSubcollections) {
      const descendantIds: string[] = []
      const walk = (parentId: string) => {
        for (const child of allCollections.filter((c) => c.parentId === parentId)) {
          descendantIds.push(...child.productIds)
          walk(child.id)
        }
      }
      walk(col.id)
      total = new Set([...col.productIds, ...descendantIds]).size
    }
    const count = Math.min(total, query.limit)
    const scope = query.includeSubcollections ? ' (avec sous-catégories)' : ''
    return col
      ? `Collection : ${col.title}${scope} — ${count} produit${count > 1 ? 's' : ''}`
      : 'Collection non trouvée'
  }

  if (query.source === 'manual') {
    const n = query.productIds?.length ?? 0
    return `${n} produit${n > 1 ? 's' : ''} sélectionné${n > 1 ? 's' : ''}`
  }

  return 'Aucune source configurée'
}
