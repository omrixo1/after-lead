import { keepPreviousData, useQuery } from '@tanstack/react-query'

import { searchVariants, type VariantSearchHit } from '@/lib/inventory-api'
import { SEARCH_DEBOUNCE_MS, useDebouncedValue } from '@/lib/use-debounced-value'

export type UseVariantSearchArgs = {
  token: string | null | undefined
  /** Raw input value (debounced inside). */
  query: string
  warehouseId?: string | null
  /** Min characters before fetching (default 1). */
  minLength?: number
  stockable?: boolean
  enabled?: boolean
  /** Override debounce (default 150 ms). */
  debounceMs?: number
}

/**
 * Shared variant typeahead: debounce → TanStack Query with `keepPreviousData`,
 * AbortSignal on the request, query string in the key (back-navigation = cache hit).
 */
export function useVariantSearch({
  token,
  query,
  warehouseId,
  minLength = 1,
  stockable,
  enabled = true,
  debounceMs = SEARCH_DEBOUNCE_MS,
}: UseVariantSearchArgs) {
  const trimmed = query.trim()
  const debounced = useDebouncedValue(trimmed, debounceMs)
  const ready = Boolean(token && enabled && debounced.length >= minLength)

  const q = useQuery({
    queryKey: ['variant-search', warehouseId ?? null, stockable ? 1 : 0, debounced] as const,
    queryFn: ({ signal }): Promise<VariantSearchHit[]> =>
      searchVariants(token!, debounced, warehouseId || undefined, {
        stockable,
        signal,
      }),
    enabled: ready,
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  })

  const waitingDebounce = trimmed.length >= minLength && trimmed !== debounced
  const isPending = ready ? q.isPending : waitingDebounce && trimmed.length >= minLength
  const isFetching = ready ? q.isFetching || waitingDebounce : waitingDebounce
  // Settled for the displayed (debounced) query — empty must wait for this.
  const isFetched = ready ? q.isFetched && !waitingDebounce : false
  const items = ready ? (q.data ?? []) : []

  return {
    ...q,
    debouncedQuery: debounced,
    items,
    isPending: Boolean(isPending),
    isFetching: Boolean(isFetching),
    isFetched,
  }
}
