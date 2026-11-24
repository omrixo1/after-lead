import { useQuery, useQueryClient, type QueryClient, type QueryKey } from '@tanstack/react-query'
import { useEffect, useRef } from 'react'

import { isApiDown, subscribeApiReachability } from '@/lib/api-reachability'
import { listFiltersFromKey, listRowScope, removeListItem, rowBelongsToList } from '@/lib/order-list-scope'
import {
  fetchOrderCounts,
  fetchOrderDetail,
  fetchOrders,
  openOrdersStream,
  type OrderListItem,
  type OrdersCountsResponse,
  type OrdersListResponse,
  type OrdersQuery,
} from '@/lib/orders-api'
import { fetchWmsPackQueue, fetchWmsPickBoard } from '@/lib/inventory-api'
import { queryKeys, type QueryScope } from '@/lib/query-keys'

export const ORDERS_LIST_STALE_MS = 30_000
export const ORDERS_COUNTS_STALE_MS = 30_000

export function useOrdersListQuery(
  token: string | null,
  scope: QueryScope | null,
  filters: OrdersQuery,
  /**
   * False while an input of `filters` is still loading (stock mode, workflow stage): fetching
   * now would request the wrong list and then a second one once they resolve.
   */
  ready = true,
) {
  return useQuery({
    queryKey: scope
      ? queryKeys.orders.list(scope, filters as Record<string, unknown>)
      : ['orders', 'list', 'disabled'],
    queryFn: () => fetchOrders(token!, filters),
    enabled: Boolean(token && scope && ready),
    staleTime: ORDERS_LIST_STALE_MS,
    gcTime: 30 * 60_000,
    // Previous rows only while paging / sorting the same tab — never across tabs, filters or search.
    placeholderData: (prev, prevQuery) => {
      const prevFilters = prevQuery ? listFiltersFromKey(prevQuery.queryKey) : null
      return prev && prevFilters && listRowScope(prevFilters) === listRowScope(filters) ? prev : undefined
    },
    refetchOnMount: true,
    refetchOnWindowFocus: false,
  })
}

/** Warm a tab's first page (hover / focus on the tab) so switching is instant. */
export function prefetchOrdersList(
  queryClient: QueryClient,
  token: string,
  scope: QueryScope,
  filters: OrdersQuery,
) {
  return queryClient.prefetchQuery({
    queryKey: queryKeys.orders.list(scope, filters as Record<string, unknown>),
    queryFn: () => fetchOrders(token, filters),
    staleTime: ORDERS_LIST_STALE_MS,
  })
}

export function useOrderCountsQuery(
  token: string | null,
  scope: QueryScope | null,
  filters: Omit<OrdersQuery, 'status' | 'page' | 'pageSize' | 'sort' | 'sortDir' | 'stockKind'>,
  enabled = true,
) {
  return useQuery({
    queryKey: scope
      ? queryKeys.orders.counts(scope, filters as Record<string, unknown>)
      : ['orders', 'counts', 'disabled'],
    queryFn: () => fetchOrderCounts(token!, filters),
    enabled: Boolean(token && scope && enabled),
    staleTime: ORDERS_COUNTS_STALE_MS,
    gcTime: 30 * 60_000,
    refetchOnMount: true,
    refetchOnWindowFocus: false,
  })
}

/** Prefetch next page while idle (SWR). */
export function usePrefetchOrdersNextPage(
  token: string | null,
  scope: QueryScope | null,
  filters: OrdersQuery,
  pageCount: number,
) {
  const queryClient = useQueryClient()
  const page = filters.page ?? 1
  useEffect(() => {
    if (!token || !scope) return
    if (page >= pageCount) return
    const nextFilters = { ...filters, page: page + 1 }
    void queryClient.prefetchQuery({
      queryKey: queryKeys.orders.list(scope, nextFilters as Record<string, unknown>),
      queryFn: () => fetchOrders(token, nextFilters),
      staleTime: ORDERS_LIST_STALE_MS,
    })
  }, [token, scope, page, pageCount, filters, queryClient])
}

function upsertListItem(
  prev: OrdersListResponse | undefined,
  item: OrderListItem,
): OrdersListResponse | undefined {
  if (!prev) return prev
  const idx = prev.items.findIndex((r) => r.id === item.id)
  if (idx >= 0) {
    const items = prev.items.slice()
    items[idx] = { ...items[idx], ...item }
    return { ...prev, items }
  }
  // New order on page 1 / newest-first — prepend if it fits the current page window.
  if ((prev.page ?? 1) === 1) {
    const items = [item, ...prev.items]
    if (items.length > prev.pageSize) items.pop()
    return {
      ...prev,
      items,
      total: prev.total + 1,
      pageCount: Math.max(1, Math.ceil((prev.total + 1) / prev.pageSize)),
    }
  }
  return { ...prev, total: prev.total + 1 }
}

/** Patch all cached order list pages for this tenant with a fresh row (SSE). */
export async function patchOrderInListCaches(
  queryClient: QueryClient,
  scope: QueryScope,
  token: string,
  orderId: string,
  eventType: 'orders.created' | 'orders.updated',
) {
  let item: OrderListItem
  try {
    item = await fetchOrderDetail(token, orderId)
  } catch {
    // Fall back to soft invalidate of lists + counts.
    await queryClient.invalidateQueries({ queryKey: queryKeys.orders.all(scope) })
    return
  }

  const toRefetch: QueryKey[] = []
  for (const query of queryClient.getQueryCache().findAll({ queryKey: queryKeys.orders.all(scope) })) {
    const filters = listFiltersFromKey(query.queryKey)
    const prev = query.state.data as OrdersListResponse | undefined
    if (!filters || !prev || !('items' in prev)) continue
    const belongs = rowBelongsToList(item, filters)
    const idx = prev.items.findIndex((r) => r.id === orderId)

    if (eventType === 'orders.created') {
      if (belongs === 'yes') queryClient.setQueryData(query.queryKey, upsertListItem(prev, item))
      else if (belongs === 'unknown') toRefetch.push(query.queryKey)
      continue
    }
    if (idx < 0) {
      // The order may have just entered this list: refetch it next time it is shown.
      if (belongs !== 'no') void queryClient.invalidateQueries({ queryKey: query.queryKey, exact: true, refetchType: 'none' })
      continue
    }
    if (belongs === 'no') {
      // Status changed: the row leaves this tab right away.
      queryClient.setQueryData(query.queryKey, removeListItem(prev, idx))
      continue
    }
    const items = prev.items.slice()
    items[idx] = { ...items[idx], ...item }
    queryClient.setQueryData(query.queryKey, { ...prev, items })
  }
  for (const queryKey of toRefetch) {
    void queryClient.invalidateQueries({ queryKey, exact: true, refetchType: 'active' })
  }

  scheduleCountsRefresh(queryClient, scope)
  scheduleWmsTeamRefresh(queryClient, scope)
}

const WMS_TEAM_REFRESH_MS = 10_000
let wmsTeamRefreshTimer: ReturnType<typeof setTimeout> | null = null
const COUNTS_REFRESH_MS = 5_000
let countsRefreshTimer: ReturnType<typeof setTimeout> | null = null

/** Dedupe /orders/counts: at most one refetch per 5 s across SSE bursts. */
function scheduleCountsRefresh(queryClient: QueryClient, scope: QueryScope) {
  if (countsRefreshTimer) return
  countsRefreshTimer = setTimeout(() => {
    countsRefreshTimer = null
    void queryClient.invalidateQueries({
      queryKey: [...queryKeys.orders.all(scope), 'counts'],
      refetchType: 'active',
    })
  }, COUNTS_REFRESH_MS)
}

/** « Équipe entrepôt » aggregates: at most one background refetch per 10 s while order events arrive. */
function scheduleWmsTeamRefresh(queryClient: QueryClient, scope: QueryScope) {
  if (wmsTeamRefreshTimer) return
  wmsTeamRefreshTimer = setTimeout(() => {
    wmsTeamRefreshTimer = null
    void queryClient.invalidateQueries({
      queryKey: [...queryKeys.orders.all(scope), 'wmsTeam'],
      refetchType: 'active',
    })
  }, WMS_TEAM_REFRESH_MS)
}

/**
 * Live SSE for orders: patch rows in place; poll only while disconnected.
 */
/** Pack station queue; refreshed by the orders SSE stream (same `orders` key root). */
export function useWmsPackQueueQuery(
  token: string | null,
  scope: QueryScope | null,
  warehouseId: string | null,
  enabled = true,
) {
  return useQuery({
    queryKey: scope
      ? queryKeys.orders.packQueue(scope, warehouseId)
      : ['orders', 'packQueue', 'disabled'],
    queryFn: async () => (await fetchWmsPackQueue(token!, { warehouseId })).items,
    enabled: Boolean(token && scope && enabled),
    staleTime: ORDERS_LIST_STALE_MS,
  })
}

/** Pick board of one warehouse; refreshed by the orders SSE stream (same `orders` key root). */
export function useWmsPickBoardQuery(
  token: string | null,
  scope: QueryScope | null,
  warehouseId: string | null,
  enabled = true,
) {
  return useQuery({
    queryKey: scope
      ? queryKeys.orders.pickBoard(scope, warehouseId)
      : ['orders', 'pickBoard', 'disabled'],
    queryFn: () => fetchWmsPickBoard(token!, warehouseId!),
    enabled: Boolean(token && scope && warehouseId && enabled),
    staleTime: ORDERS_LIST_STALE_MS,
  })
}

export function useOrdersSse(
  token: string | null,
  scope: QueryScope | null,
  opts?: {
    pollMs?: number
    /** When set, soft-refresh only these query suffixes under orders (avoids Étiquetage storms). */
    softKeys?: string[]
  },
) {
  const queryClient = useQueryClient()
  const pollMs = opts?.pollMs ?? 90_000
  const softKeys = opts?.softKeys
  const scopeRef = useRef(scope)
  scopeRef.current = scope

  useEffect(() => {
    if (!token || !scope) return
    const ac = new AbortController()
    let pollId: number | null = null
    let reconnectTimer: number | null = null
    let stopped = false
    let failStreak = 0
    let unsubReach: (() => void) | null = null

    let softKeysTimer: ReturnType<typeof setTimeout> | null = null
    const softRefresh = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
      if (isApiDown()) return
      const s = scopeRef.current
      if (!s) return
      if (softKeys?.length) {
        // Coalesce SSE bursts: one handouts/etiquetage refetch per 2 s max.
        if (softKeysTimer) return
        softKeysTimer = setTimeout(() => {
          softKeysTimer = null
          const scopeNow = scopeRef.current
          if (!scopeNow) return
          for (const key of softKeys) {
            void queryClient.invalidateQueries({
              queryKey: [...queryKeys.orders.all(scopeNow), key],
              refetchType: 'active',
            })
          }
        }, 2_000)
        return
      }
      // Full soft refresh: lists + WMS stations, but never blanket-refetch counts
      // (counts are debounced via scheduleCountsRefresh on row patches).
      void queryClient.invalidateQueries({
        queryKey: queryKeys.orders.all(s),
        refetchType: 'active',
        predicate: (q) => {
          const path = q.queryKey
          return !(Array.isArray(path) && path.includes('counts'))
        },
      })
      scheduleCountsRefresh(queryClient, s)
    }

    const startPoll = () => {
      if (pollId != null || isApiDown()) return
      pollId = window.setInterval(softRefresh, pollMs)
    }
    const stopPoll = () => {
      if (pollId != null) {
        window.clearInterval(pollId)
        pollId = null
      }
    }

    const scheduleReconnect = (baseMs: number) => {
      if (stopped) return
      if (reconnectTimer != null) window.clearTimeout(reconnectTimer)
      const delay = isApiDown()
        ? Math.min(60_000, 4_000 * 2 ** Math.min(failStreak, 4))
        : Math.min(30_000, baseMs * 2 ** Math.min(failStreak, 3))
      reconnectTimer = window.setTimeout(connect, delay)
    }

    const connect = () => {
      if (stopped || ac.signal.aborted) return
      if (isApiDown()) {
        stopPoll()
        scheduleReconnect(8_000)
        return
      }
      void openOrdersStream(
        token,
        {
          onChange: ({ type, orderId }) => {
            failStreak = 0
            stopPoll()
            const s = scopeRef.current
            if (!s) {
              softRefresh()
              return
            }
            // Station pages (Étiquetage / handouts): never GET /orders/:id per event —
            // that was the 7k-request storm. Invalidate only the softKeys suffix.
            if (softKeys?.length) {
              softRefresh()
              return
            }
            if (!orderId) {
              softRefresh()
              return
            }
            const eventType =
              type === 'orders.created' ? 'orders.created' : 'orders.updated'
            void patchOrderInListCaches(queryClient, s, token, orderId, eventType)
          },
          onError: () => {
            failStreak += 1
            startPoll()
            scheduleReconnect(4_000)
          },
        },
        ac.signal,
      )
        .then(() => {
          if (!stopped) {
            failStreak += 1
            startPoll()
            scheduleReconnect(2_000)
          }
        })
        .catch(() => {
          failStreak += 1
          startPoll()
          scheduleReconnect(4_000)
        })
    }

    connect()
    unsubReach = subscribeApiReachability(() => {
      if (stopped) return
      if (isApiDown()) {
        stopPoll()
        scheduleReconnect(8_000)
      } else {
        failStreak = 0
        connect()
      }
    })
    const onVis = () => {
      if (document.visibilityState === 'visible') softRefresh()
    }
    document.addEventListener('visibilitychange', onVis)
    return () => {
      stopped = true
      ac.abort()
      stopPoll()
      if (softKeysTimer) clearTimeout(softKeysTimer)
      if (reconnectTimer != null) window.clearTimeout(reconnectTimer)
      unsubReach?.()
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [token, scope, queryClient, pollMs])
}

export type { OrdersCountsResponse, OrdersListResponse }
