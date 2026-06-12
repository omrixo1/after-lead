export function prependManualCodTableOrders<T>(
  manualOrders: T[],
  universalOrders: T[],
): T[] {
  return [...manualOrders, ...universalOrders]
}

export function sliceCodTableMergedPage<T>(
  sortedOrders: T[],
  perPage: number,
  universalHasMore: boolean,
): { pageOrders: T[]; mergedHasMore: boolean } {
  const mergedHasMore = sortedOrders.length > perPage || universalHasMore
  const pageOrders = mergedHasMore
    ? sortedOrders.slice(0, perPage)
    : sortedOrders
  return { pageOrders, mergedHasMore }
}
