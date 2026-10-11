import {
  useInfiniteQuery,
  useQuery,
  type QueryClient,
  type InfiniteData,
} from '@tanstack/react-query'
import {
  fetchPackPickOrdersPage,
  listPackPickViewCounts,
  packPickOrderMatchesView,
  type PackPickListResponse,
  type PackPickOrder,
  type PackPickView,
} from '@/lib/pack-pick-api'
import { listAdmins } from '@/lib/users-api'
import { isDriverMode } from '@/lib/user-utils'

export const packPickOrdersKey = (
  view: PackPickView,
  shopDomain: string | null,
  warehouseId?: string | null,
) => ['pack-pick', 'orders', view, shopDomain ?? '', warehouseId?.trim() ?? ''] as const
export const packPickCountsKey = (shopDomain: string | null, warehouseId?: string | null) =>
  ['pack-pick', 'counts', shopDomain ?? '', warehouseId?.trim() ?? ''] as const
export const packPickDriversKey = ['pack-pick', 'drivers'] as const

export const PACK_PICK_PIPELINE_VIEWS = [
  'to-pack',
  'ready',
  'in-progress',
  'completed',
] as const satisfies readonly PackPickView[]

const ORDERS_STALE_MS = 30_000

export function flattenPackPickPages(
  data: InfiniteData<PackPickListResponse> | undefined,
): PackPickOrder[] {
  if (!data?.pages?.length) return []
  return data.pages.flatMap((p) => p.data)
}

export function usePackPickOrders(
  token: string | null,
  view: PackPickView,
  enabled: boolean,
  shopDomain: string | null,
  warehouseId?: string | null,
) {
  const wh = warehouseId?.trim() || undefined
  return useInfiniteQuery({
    queryKey: packPickOrdersKey(view, shopDomain, wh),
    enabled: enabled && !!token,
    queryFn: ({ pageParam }) =>
      fetchPackPickOrdersPage(token!, view, {
        ...(shopDomain ? { shopDomain } : {}),
        warehouseId: wh,
        cursor: pageParam as string | undefined,
      }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) =>
      last.hasMore && last.nextCursor ? last.nextCursor : undefined,
    staleTime: ORDERS_STALE_MS,
    gcTime: 10 * 60_000,
  })
}

export function usePackPickViewCounts(
  token: string | null,
  enabled: boolean,
  shopDomain: string | null,
  warehouseId?: string | null,
) {
  const wh = warehouseId?.trim() || undefined
  return useQuery({
    queryKey: packPickCountsKey(shopDomain, wh),
    queryFn: () =>
      listPackPickViewCounts(token!, {
        ...(shopDomain ? { shopDomain } : {}),
        warehouseId: wh,
      }),
    enabled: enabled && !!token,
    staleTime: ORDERS_STALE_MS,
    gcTime: 10 * 60_000,
  })
}

export function usePackPickDrivers(token: string | null, enabled: boolean) {
  return useQuery({
    queryKey: packPickDriversKey,
    enabled: enabled && !!token,
    queryFn: async () => {
      const users = await listAdmins(token!)
      const seen = new Set<string>()
      return users.filter((u) => {
        if (!isDriverMode(u)) return false
        if (seen.has(u.id)) return false
        seen.add(u.id)
        return true
      })
    },
    staleTime: 5 * 60_000,
    gcTime: 15 * 60_000,
  })
}

export function prefetchPackPickView(
  queryClient: QueryClient,
  token: string,
  view: PackPickView,
  shopDomain: string,
  warehouseId?: string | null,
) {
  const wh = warehouseId?.trim() || undefined
  return queryClient.prefetchInfiniteQuery({
    queryKey: packPickOrdersKey(view, shopDomain, wh),
    queryFn: ({ pageParam }) =>
      fetchPackPickOrdersPage(token, view, {
        shopDomain,
        warehouseId: wh,
        cursor: pageParam as string | undefined,
      }),
    initialPageParam: undefined as string | undefined,
    staleTime: ORDERS_STALE_MS,
  })
}

export function patchPackPickOrderInCache(
  queryClient: QueryClient,
  view: PackPickView,
  shopDomain: string | null,
  updated: PackPickOrder,
  warehouseId?: string | null,
) {
  queryClient.setQueryData<InfiniteData<PackPickListResponse>>(
    packPickOrdersKey(view, shopDomain, warehouseId),
    (prev) => {
      if (!prev) return prev
      const pages = prev.pages.map((page) => {
        if (!packPickOrderMatchesView(updated, view)) {
          return { ...page, data: page.data.filter((r) => r.id !== updated.id) }
        }
        const exists = page.data.some((r) => r.id === updated.id)
        if (exists) {
          return {
            ...page,
            data: page.data.map((r) => (r.id === updated.id ? updated : r)),
          }
        }
        return { ...page, data: [updated, ...page.data] }
      })
      return { ...prev, pages }
    },
  )
}

/** Après confirmation COD : rafraîchir toutes les vues Pack & Pick (tous entrepôts / boutiques). */
export function invalidatePackPickAfterCodConfirm(queryClient: QueryClient) {
  void queryClient.invalidateQueries({ queryKey: ['pack-pick'] })
}

/** Rafraîchit les autres onglets en arrière-plan après une transition de statut. */
export function refreshPackPickSiblingViews(
  queryClient: QueryClient,
  _currentView: PackPickView,
  shopDomain: string | null,
  warehouseId?: string | null,
) {
  for (const v of PACK_PICK_PIPELINE_VIEWS) {
    void queryClient.invalidateQueries({ queryKey: packPickOrdersKey(v, shopDomain, warehouseId) })
  }
  void queryClient.invalidateQueries({ queryKey: packPickCountsKey(shopDomain, warehouseId) })
}
