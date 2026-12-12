import { useQuery } from '@tanstack/react-query'

import { fetchSkuConflictCount } from '@/lib/inventory-api'
import { queryKeys, type QueryScope } from '@/lib/query-keys'

export const SKU_CONFLICT_COUNT_STALE_MS = 60_000

export function useSkuConflictCountQuery(token: string | null, scope: QueryScope | null) {
  return useQuery({
    queryKey: scope
      ? queryKeys.stock.skuConflictCount(scope)
      : ['stock', 'skuConflictCount', 'disabled'],
    queryFn: async () => {
      const res = await fetchSkuConflictCount(token!)
      return res.total
    },
    enabled: Boolean(token && scope),
    staleTime: SKU_CONFLICT_COUNT_STALE_MS,
    refetchOnMount: false,
    refetchOnWindowFocus: false,
  })
}