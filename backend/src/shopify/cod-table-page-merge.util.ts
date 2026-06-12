import {
  compareCodTableOrders,
  sortCodOrdersLikeFrontend,
  type CodTableShopifyOrder,
  type ConfLite,
} from './cod-orders-table.util'

/**
 * Curseur opaque v2 — offset dans le flux fusionné trié.
 *
 * TODO(perf): passer à un curseur composite keyset ({ uoCursor, manualCursor } ou
 * dernière clé `compareCodTableOrders`) si un tenant dépasse ~5k UO dans la fenêtre
 * 120j — le scan slim actuel reste O(N) sur le jeu filtré.
 */
export type CodTableMergeCursor = {
  v: 2
  offset: number
}

export function decodeCodTableMergeCursor(
  raw: string | undefined | null,
): CodTableMergeCursor | null {
  if (!raw?.trim()) return null
  try {
    const parsed = JSON.parse(
      Buffer.from(raw.trim(), 'base64url').toString('utf8'),
    ) as { v?: number; offset?: number; firstSeenAt?: string; id?: string }
    if (parsed?.v === 2 && typeof parsed.offset === 'number' && parsed.offset >= 0) {
      return { v: 2, offset: Math.floor(parsed.offset) }
    }
    // Curseur UO-only legacy (v1) : repartir du début du flux fusionné.
    return null
  } catch {
    return null
  }
}

export function encodeCodTableMergeCursor(
  cursor: CodTableMergeCursor | null,
): string | null {
  if (!cursor) return null
  return Buffer.from(JSON.stringify(cursor), 'utf8').toString('base64url')
}

/** Fusionne deux listes déjà triées selon `compareCodTableOrders`. */
export function mergeSortedCodTableOrders<T extends CodTableShopifyOrder>(
  left: T[],
  right: T[],
  confByOrderId: Map<string, ConfLite>,
  now: Date = new Date(),
): T[] {
  const out: T[] = []
  let i = 0
  let j = 0
  while (i < left.length || j < right.length) {
    if (
      j >= right.length ||
      (i < left.length &&
        compareCodTableOrders(left[i]!, right[j]!, confByOrderId, now) <= 0)
    ) {
      out.push(left[i]!)
      i += 1
    } else {
      out.push(right[j]!)
      j += 1
    }
  }
  return out
}

export function sortAndMergeCodTableOrders<T extends CodTableShopifyOrder>(
  manualOrders: T[],
  universalOrders: T[],
  confByOrderId: Map<string, ConfLite>,
  now: Date = new Date(),
): T[] {
  const sortedManual = sortCodOrdersLikeFrontend(
    manualOrders,
    confByOrderId,
    now,
  ) as T[]
  const sortedUniversal = sortCodOrdersLikeFrontend(
    universalOrders,
    confByOrderId,
    now,
  ) as T[]
  return mergeSortedCodTableOrders(
    sortedManual,
    sortedUniversal,
    confByOrderId,
    now,
  )
}

export function paginateCodTableMergedOrders<T extends CodTableShopifyOrder>(
  input: {
    manualOrders: T[]
    universalOrders: T[]
    confByOrderId: Map<string, ConfLite>
    perPage: number
    cursor: CodTableMergeCursor | null
    now?: Date
  },
): {
  pageOrders: T[]
  nextCursor: CodTableMergeCursor | null
  hasMore: boolean
  mergedTotal: number
} {
  const now = input.now ?? new Date()
  const merged = sortAndMergeCodTableOrders(
    input.manualOrders,
    input.universalOrders,
    input.confByOrderId,
    now,
  )
  const offset = input.cursor?.offset ?? 0
  const pageOrders = merged.slice(offset, offset + input.perPage)
  const nextOffset = offset + pageOrders.length
  const hasMore = nextOffset < merged.length
  return {
    pageOrders,
    nextCursor: hasMore ? { v: 2, offset: nextOffset } : null,
    hasMore,
    mergedTotal: merged.length,
  }
}

/** Utilitaire tests : parcourt toutes les pages et vérifie la couverture. */
export function collectAllCodTableMergedPages<T extends CodTableShopifyOrder>(
  input: {
    manualOrders: T[]
    universalOrders: T[]
    confByOrderId: Map<string, ConfLite>
    perPage: number
    now?: Date
  },
): T[][] {
  const pages: T[][] = []
  let cursor: CodTableMergeCursor | null = null
  for (;;) {
    const page: ReturnType<typeof paginateCodTableMergedOrders<T>> =
      paginateCodTableMergedOrders({
        ...input,
        cursor,
      })
    if (page.pageOrders.length === 0) break
    pages.push(page.pageOrders)
    if (!page.hasMore || !page.nextCursor) break
    cursor = page.nextCursor
  }
  return pages
}
