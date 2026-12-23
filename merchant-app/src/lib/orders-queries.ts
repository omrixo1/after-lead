import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { useEffect, useRef } from 'react'

import { getStoredToken } from '@/auth/token-storage'
import { onAccessTokenChange } from '@/auth/token-events'
import { isApiDown, pollWhileApiUp, subscribeApiReachability } from '@/lib/api-reachability'
import { REFRESH_UNAVAILABLE, refreshAccessToken } from '@/lib/auth-refresh'
import { listFiltersFromKey, listRowScope, removeListItem, rowBelongsToList } from '@/lib/order-list-scope'
import {
  fetchOrderCounts,
  fetchOrderDetail,
  fetchOrders,
  openOrdersStream,
  type OrderListItem,
  type OrderStatusApi,
  type OrdersCountsResponse,
  type OrdersListResponse,
  type OrdersQuery,
} from '@/lib/orders-api'
import { fetchWmsPackQueue, fetchWmsPickBoard } from '@/lib/inventory-api'
import {
  addPendingArrival,
  applyRemoteCountsMove,
  consumeAppliedEcho,
  dropPendingArrivals,
} from '@/lib/orders-live'
import { patchDashboardKpis, scheduleDashboardRefresh } from '@/lib/dashboard-live'
import { queryKeys, type QueryScope } from '@/lib/query-keys'
import { refetchIfRestored } from '@/lib/query-persist'
import { storageGet, storageSet } from '@/lib/storage'

export const ORDERS_LIST_STALE_MS = 30_000
export const ORDERS_COUNTS_STALE_MS = 30_000
export const ORDERS_COUNTS_POLL_MS = 30_000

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
    // SSE + tab prefetch refresh the list; avoid StrictMode / remount double GET /orders.
    // Rows restored from disk show at once and refresh in place.
    refetchOnMount: refetchIfRestored,
    refetchOnWindowFocus: false,
  })
}

type RememberedListFilters = { scope: string; filters: OrdersQuery }
let lastListFilters: RememberedListFilters | null = null
const scopeId = (scope: QueryScope) => `${scope.tenantId}:${scope.userId}`

/** The list the Commandes page last showed (tab, filters, page size): what the sidebar prefetch warms. */
export function rememberOrdersListFilters(scope: QueryScope | null, filters: OrdersQuery) {
  if (!scope) return
  lastListFilters = { scope: scopeId(scope), filters }
  try {
    storageSet('ordersLastListFilters', lastListFilters)
  } catch {
    /* storage blocked */
  }
}

function readLastListFilters(scope: QueryScope): OrdersQuery | null {
  let remembered = lastListFilters
  if (!remembered) {
    try {
      remembered = storageGet<RememberedListFilters>('ordersLastListFilters')
    } catch {
      remembered = null
    }
  }
  return remembered?.scope === scopeId(scope) ? remembered.filters : null
}

/** Sidebar hover / focus on Commandes: refresh the list it will open on (unknown before the first visit). */
export function prefetchLastOrdersList(queryClient: QueryClient, token: string, scope: QueryScope) {
  const filters = readLastListFilters(scope)
  if (filters) void prefetchOrdersList(queryClient, token, scope, filters)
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
    // AppShell + OrdersRichPage share the same hook; remount must not triple GET /orders/counts.
    refetchOnMount: refetchIfRestored,
    // Recounted on window focus and every 30 s while the tab is visible (paused while it is hidden).
    refetchOnWindowFocus: true,
    refetchInterval: pollWhileApiUp(ORDERS_COUNTS_POLL_MS),
    refetchIntervalInBackground: false,
  })
}

/** Terminal statuses: their tab badge is windowed (30 days) until the tab is opened. */
export const TERMINAL_API_STATUSES: ReadonlySet<string> = new Set([
  'DELIVERED',
  'PAID',
  'CANCELLED',
  'RETURNED',
  'LOST',
  'REFUNDED',
  'PARTIALLY_DELIVERED',
])

/**
 * Whole-history count of the terminal tab being opened (the shared counts only look at the last 30 days).
 * Same query key family as the counts, so recounts and window focus refresh it too.
 */
export function useOrderExactCountQuery(
  token: string | null,
  scope: QueryScope | null,
  filters: Omit<OrdersQuery, 'status' | 'page' | 'pageSize' | 'sort' | 'sortDir' | 'stockKind'>,
  exactStatuses: string[],
) {
  const exact = exactStatuses.join(',')
  return useQuery({
    queryKey: scope
      ? queryKeys.orders.counts(scope, { ...filters, exact } as Record<string, unknown>)
      : ['orders', 'counts', 'disabled-exact'],
    queryFn: () => fetchOrderCounts(token!, { ...filters, exact }),
    enabled: Boolean(token && scope && exact),
    staleTime: ORDERS_COUNTS_STALE_MS,
    gcTime: 30 * 60_000,
    refetchOnMount: refetchIfRestored,
    refetchOnWindowFocus: true,
    refetchInterval: pollWhileApiUp(ORDERS_COUNTS_POLL_MS),
    refetchIntervalInBackground: false,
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

/**
 * Patch the cached order lists with a change that arrived by SSE (another user, a carrier webhook, this screen).
 * A row that no longer matches its tab is removed, never patched in place; an order entering a tab is announced by
 * the « N nouvelles commandes » banner instead of being inserted under the user's cursor. The tab counts move at
 * once from the event (old status −1, new status +1) and the server recount confirms them shortly after.
 */
export async function patchOrderInListCaches(
  queryClient: QueryClient,
  scope: QueryScope,
  token: string,
  orderId: string,
  eventType: 'orders.created' | 'orders.updated',
  meta?: { status?: string; fromStatus?: string },
) {
  const eventAt = Date.now()
  // Echo of a change made from this screen: rows and counts have already moved.
  const echo = eventType === 'orders.updated' && consumeAppliedEcho(orderId, meta?.status as OrderStatusApi | undefined)
  let item: OrderListItem
  try {
    item = await fetchOrderDetail(token, orderId)
  } catch {
    // Fall back to soft invalidate of lists + counts.
    await queryClient.invalidateQueries({ queryKey: queryKeys.orders.all(scope) })
    return
  }

  const lists = queryClient
    .getQueryCache()
    .findAll({ queryKey: queryKeys.orders.all(scope) })
    .filter((query) => listFiltersFromKey(query.queryKey))
  // Status before the change: from the event, else from the row as the cached lists still show it.
  let from: OrderStatusApi | null = (meta?.fromStatus as OrderStatusApi | undefined) ?? null
  if (!from && eventType === 'orders.updated') {
    for (const query of lists) {
      const data = query.state.data as OrdersListResponse | undefined
      const row = data && 'items' in data ? data.items.find((r) => r.id === orderId) : undefined
      if (row) {
        from = row.status
        break
      }
    }
  }
  const moved = eventType === 'orders.created' || (from != null && from !== item.status)

  for (const query of lists) {
    const filters = listFiltersFromKey(query.queryKey)!
    const prev = query.state.data as OrdersListResponse | undefined
    if (!prev || !('items' in prev)) continue
    const rowScope = listRowScope(filters)
    const belongs = rowBelongsToList(item, filters)
    const idx = prev.items.findIndex((r) => r.id === orderId)

    if (idx < 0) {
      // An order entering the tab is announced, never inserted under the user's cursor.
      if (belongs === 'yes' && moved && !echo) addPendingArrival(rowScope, orderId)
      // Either way this list is out of date: it refetches the next time it is shown or the banner is used.
      if (belongs !== 'no') void queryClient.invalidateQueries({ queryKey: query.queryKey, exact: true, refetchType: 'none' })
      continue
    }
    if (belongs === 'no') {
      // Status changed: the row leaves this tab right away.
      queryClient.setQueryData(query.queryKey, removeListItem(prev, idx))
      dropPendingArrivals(rowScope, [orderId])
      continue
    }
    const items = prev.items.slice()
    items[idx] = { ...items[idx], ...item }
    queryClient.setQueryData(query.queryKey, { ...prev, items })
  }

  if (!echo && moved) {
    const previous = eventType === 'orders.created' ? null : from
    applyRemoteCountsMove(queryClient, scope, previous, item.status)
    patchDashboardKpis(queryClient, scope, { order: item, from: previous, eventAt })
  }
  scheduleCountsRefresh(queryClient, scope)
  scheduleWmsTeamRefresh(queryClient, scope)
}

const WMS_TEAM_REFRESH_MS = 10_000
let wmsTeamRefreshTimer: ReturnType<typeof setTimeout> | null = null
/** Server recount after a burst of changes: debounced 1 s, but never later than 6 s after the first one. */
const COUNTS_REFRESH_MS = 1_000
const COUNTS_REFRESH_MAX_MS = 6_000
let countsRefreshTimer: ReturnType<typeof setTimeout> | null = null
let countsBurstStartedAt = 0

function scheduleCountsRefresh(queryClient: QueryClient, scope: QueryScope) {
  const now = Date.now()
  if (countsRefreshTimer) {
    clearTimeout(countsRefreshTimer)
  } else {
    countsBurstStartedAt = now
  }
  const wait = Math.max(0, Math.min(COUNTS_REFRESH_MS, countsBurstStartedAt + COUNTS_REFRESH_MAX_MS - now))
  countsRefreshTimer = setTimeout(() => {
    countsRefreshTimer = null
    void queryClient.invalidateQueries({
      queryKey: [...queryKeys.orders.all(scope), 'counts'],
      refetchType: 'active',
    })
  }, wait)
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
    /** When set, soft-refresh only these query suffixes under orders (avoids station refetch storms). */
    softKeys?: string[]
    /**
     * App-wide listener (sidebar badges): an order change only schedules the debounced server recount, no row is
     * fetched or patched. Pages that show rows mount their own full listener.
     */
    countsOnly?: boolean
  },
) {
  const queryClient = useQueryClient()
  const pollMs = opts?.pollMs ?? 90_000
  const softKeys = opts?.softKeys
  const countsOnly = opts?.countsOnly === true
  const scopeRef = useRef(scope)
  scopeRef.current = scope
  const tokenRef = useRef(token)
  tokenRef.current = token

  useEffect(() => {
    if (!token || !scope) return
    let streamAc: AbortController | null = null
    let pollId: number | null = null
    let reconnectTimer: number | null = null
    let stopped = false
    let failStreak = 0
    let everOpened = false
    let unsubReach: (() => void) | null = null
    let unsubToken: (() => void) | null = null

    let softKeysTimer: ReturnType<typeof setTimeout> | null = null
    const softRefresh = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
      if (isApiDown()) return
      const s = scopeRef.current
      if (!s) return
      scheduleDashboardRefresh(queryClient, s)
      if (countsOnly || softKeys?.length) {
        if (countsOnly) scheduleCountsRefresh(queryClient, s)
        if (softKeys?.length) {
          // Coalesce SSE bursts: one station/badge refetch per ~1 s max (Expédition scale).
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
          }, 1_000)
        }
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
      if (stopped) return
      if (isApiDown()) {
        stopPoll()
        scheduleReconnect(8_000)
        return
      }
      const liveToken = getStoredToken() ?? tokenRef.current
      if (!liveToken) return
      streamAc?.abort()
      streamAc = new AbortController()
      const signal = streamAc.signal
      void openOrdersStream(
        liveToken,
        {
          onOpen: () => {
            // A stream that opens again after a drop may have missed events: recount and refresh now.
            if (everOpened) softRefresh()
            everOpened = true
            failStreak = 0
          },
          onChange: ({ type, orderId, status, fromStatus }) => {
            failStreak = 0
            stopPoll()
            const s = scopeRef.current
            const t = getStoredToken() ?? tokenRef.current
            if (s) scheduleDashboardRefresh(queryClient, s)
            if (!s || countsOnly || !t || type === 'orders.deleted') {
              softRefresh()
              return
            }
            // Station pages (handouts): never GET /orders/:id per event —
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
            void patchOrderInListCaches(queryClient, s, t, orderId, eventType, { status, fromStatus })
          },
          onError: (err) => {
            failStreak += 1
            // 401: refresh once, then reconnect with the new JWT (do not hammer with the dead token).
            const msg = err instanceof Error ? err.message : String(err ?? '')
            if (/\b401\b/.test(msg) || /SSE 401/.test(msg)) {
              void refreshAccessToken().then((next) => {
                if (next && next !== REFRESH_UNAVAILABLE) {
                  failStreak = 0
                  scheduleReconnect(250)
                } else {
                  startPoll()
                  scheduleReconnect(4_000)
                }
              })
              return
            }
            startPoll()
            scheduleReconnect(4_000)
          },
        },
        signal,
      )
        .then(() => {
          if (!stopped && !signal.aborted) {
            failStreak += 1
            startPoll()
            scheduleReconnect(2_000)
          }
        })
        .catch(() => {
          if (signal.aborted) return
          failStreak += 1
          startPoll()
          scheduleReconnect(4_000)
        })
    }

    connect()
    unsubToken = onAccessTokenChange((next) => {
      tokenRef.current = next
      if (!next || stopped) return
      // New access token: drop the old SSE (likely 401'ing) and open with the fresh JWT.
      failStreak = 0
      connect()
    })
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
    // Coming back to the window: recount at once (the stream may have been throttled in the background).
    const onFocus = () => {
      const s = scopeRef.current
      if (s && !softKeys?.length && !isApiDown()) scheduleCountsRefresh(queryClient, s)
    }
    window.addEventListener('focus', onFocus)
    return () => {
      stopped = true
      streamAc?.abort()
      stopPoll()
      if (softKeysTimer) clearTimeout(softKeysTimer)
      if (reconnectTimer != null) window.clearTimeout(reconnectTimer)
      unsubReach?.()
      unsubToken?.()
      document.removeEventListener('visibilitychange', onVis)
      window.removeEventListener('focus', onFocus)
    }
  }, [token, scope, queryClient, pollMs, countsOnly])
}

export type { OrdersCountsResponse, OrdersListResponse }
