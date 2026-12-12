import { useQuery } from '@tanstack/react-query'

import { getPosCatalog, getPosRegister, type PosCatalogItem, type PosRegister } from '@/lib/pos-api'
import { queryKeys, type QueryScope } from '@/lib/query-keys'

export const POS_REGISTER_STALE_MS = 60_000
export const POS_CATALOG_STALE_MS = 30_000

export function usePosRegisterQuery(
  token: string | null,
  scope: QueryScope | null,
  deviceKey: string,
) {
  return useQuery({
    queryKey: scope
      ? queryKeys.pos.register(scope, deviceKey)
      : ['pos', 'register', 'disabled'],
    queryFn: () => getPosRegister(token!, deviceKey),
    enabled: Boolean(token && scope && deviceKey),
    staleTime: POS_REGISTER_STALE_MS,
    refetchOnMount: false,
    refetchOnWindowFocus: false,
  })
}

export function usePosCatalogQuery(
  token: string | null,
  scope: QueryScope | null,
  deviceKey: string,
  filters: { q?: string; categoryId?: string | null; limit?: number },
) {
  return useQuery({
    queryKey: scope
      ? queryKeys.pos.catalog(scope, deviceKey, filters as Record<string, unknown>)
      : ['pos', 'catalog', 'disabled'],
    queryFn: async () => {
      const res = await getPosCatalog(token!, {
        deviceKey,
        q: filters.q,
        categoryId: filters.categoryId || undefined,
        limit: filters.limit ?? 80,
      })
      return res.items
    },
    enabled: Boolean(token && scope && deviceKey),
    staleTime: POS_CATALOG_STALE_MS,
    placeholderData: (prev) => prev,
    refetchOnMount: false,
    refetchOnWindowFocus: false,
  })
}

export type { PosCatalogItem, PosRegister }