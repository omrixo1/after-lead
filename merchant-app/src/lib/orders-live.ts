import type { QueryClient, QueryKey } from '@tanstack/react-query'
import { useSyncExternalStore } from 'react'

import { listFiltersFromKey, removeListItem, statusesForListFilter } from '@/lib/order-list-scope'
import type {
  OrderListItem,
  OrderStatusApi,
  OrdersCountsResponse,
  OrdersListResponse,
} from '@/lib/orders-api'
import { queryKeys, type QueryScope } from '@/lib/query-keys'

/**
 * Live bookkeeping of the Orders screen:
 *  - a status change moves the row out of the tab and the tab counts at once (old −1, new +1),
 *    the server recount only confirms it a moment later;
 *  - orders arriving in the current tab are announced by a banner instead of shifting the rows.
 */

const RETURN_STATUSES = new Set<OrderStatusApi>(['RETURN_IN_TRANSIT', 'RETURNED'])

function isSet(v: unknown) {
  return v !== undefined && v !== null && v !== ''
}

/** Filters of an `orders.counts` query key, or null for other order keys. */
function countsFiltersFromKey(key: readonly unknown[]): Record<string, unknown> | null {
  if (key[key.length - 2] !== 'counts') return null
  const filters = key[key.length - 1]
  return filters && typeof filters === 'object' ? (filters as Record<string, unknown>) : null
}

/** Counts of an unfiltered view (no boutique, search, date…): any order of the workspace is in it. */
function isUnfilteredCounts(filters: Record<string, unknown>) {
  return !Object.values(filters).some(isSet)
}

/** New counts after one order went from `from` to `to` (`from` null = a new order). Never below zero. */
export function moveCounts(
  res: OrdersCountsResponse,
  from: OrderStatusApi | null,
  to: OrderStatusApi,
): OrdersCountsResponse {
  if (from === to) return res
  const byStatus = { ...res.byStatus }
  if (from) byStatus[from] = Math.max(0, (byStatus[from] ?? 0) - 1)
  byStatus[to] = (byStatus[to] ?? 0) + 1
  const returnsDelta = (RETURN_STATUSES.has(to) ? 1 : 0) - (from && RETURN_STATUSES.has(from) ? 1 : 0)
  const next: OrdersCountsResponse = {
    ...res,
    all: from ? res.all : res.all + 1,
    returns: Math.max(0, res.returns + returnsDelta),
    byStatus,
  }
  // A freshly confirmed order is not released to the warehouse yet; leaving CONFIRMED is settled by the recount.
  if (to === 'CONFIRMED' && res.confirmedUnreleased != null) next.confirmedUnreleased = res.confirmedUnreleased + 1
  return next
}

export type StatusMove = {
  id: string
  from: OrderStatusApi | null
  to: OrderStatusApi
  /** Fields to merge into the row when it stays in the list (status first). */
  patch?: Partial<OrderListItem>
}

/** Previous data of every cache entry a change touched, to roll it back on error. */
export type CacheSnapshot = Array<[QueryKey, unknown]>

/** Moves already applied from this screen: the SSE echo of the same change must not move the counts twice. */
const applied = new Map<string, { to: OrderStatusApi; at: number }>()
const APPLIED_TTL_MS = 20_000

function rememberApplied(moves: StatusMove[]) {
  const now = Date.now()
  for (const [id, entry] of applied) if (now - entry.at > APPLIED_TTL_MS) applied.delete(id)
  for (const m of moves) applied.set(m.id, { to: m.to, at: now })
}

/** True once per applied move: the matching SSE echo is swallowed. */
export function consumeAppliedEcho(orderId: string, status: OrderStatusApi | undefined): boolean {
  const entry = applied.get(orderId)
  if (!entry) return false
  applied.delete(orderId)
  return Date.now() - entry.at <= APPLIED_TTL_MS && (!status || status === entry.to)
}

/**
 * Optimistic status change from this screen: rows that no longer match their tab leave it (total −1), the others
 * change in place; the tab counts of the views that contain the row move (old −1, new +1).
 * `countsFilters`: the counts query of the current view (it contains the rows); every other counts query is left
 * to the server recount.
 */
export function applyStatusMoves(
  queryClient: QueryClient,
  scope: QueryScope,
  moves: StatusMove[],
  opts: { countsMatch: (filters: Record<string, unknown>) => boolean; echo?: boolean },
): CacheSnapshot {
  const snapshot: CacheSnapshot = []
  if (moves.length === 0) return snapshot

  for (const query of queryClient.getQueryCache().findAll({ queryKey: queryKeys.orders.all(scope) })) {
    const filters = listFiltersFromKey(query.queryKey)
    const prev = query.state.data
    if (filters && prev && typeof prev === 'object' && 'items' in prev) {
      const list = prev as OrdersListResponse
      let next = list
      for (const move of moves) {
        const idx = next.items.findIndex((r) => r.id === move.id)
        if (idx < 0) continue
        const statuses = statusesForListFilter(filters.status)
        if (statuses && !statuses.includes(move.to)) {
          next = removeListItem(next, idx)
        } else {
          const items = next.items.slice()
          items[idx] = { ...items[idx]!, ...move.patch, status: move.to }
          next = { ...next, items }
        }
      }
      if (next !== list) {
        snapshot.push([query.queryKey, prev])
        queryClient.setQueryData(query.queryKey, next)
      }
      continue
    }
    const countsFilters = countsFiltersFromKey(query.queryKey)
    if (countsFilters && prev && typeof prev === 'object' && 'byStatus' in prev && opts.countsMatch(countsFilters)) {
      let next = prev as OrdersCountsResponse
      for (const move of moves) next = moveCounts(next, move.from, move.to)
      snapshot.push([query.queryKey, prev])
      queryClient.setQueryData(query.queryKey, next)
    }
  }
  if (opts.echo !== false) rememberApplied(moves)
  return snapshot
}

/**
 * A change that arrived by SSE (another user, a carrier webhook): only the unfiltered counts move at once —
 * a filtered view might not contain the order — and the server recount settles the rest.
 */
export function applyRemoteCountsMove(
  queryClient: QueryClient,
  scope: QueryScope,
  from: OrderStatusApi | null,
  to: OrderStatusApi,
) {
  if (from === to) return
  for (const query of queryClient.getQueryCache().findAll({ queryKey: queryKeys.orders.all(scope) })) {
    const filters = countsFiltersFromKey(query.queryKey)
    const data = query.state.data
    if (!filters || !isUnfilteredCounts(filters) || !data || typeof data !== 'object' || !('byStatus' in data)) continue
    queryClient.setQueryData(query.queryKey, moveCounts(data as OrdersCountsResponse, from, to))
  }
}

export function rollbackSnapshot(queryClient: QueryClient, snapshot: CacheSnapshot) {
  for (const [key, data] of snapshot) queryClient.setQueryData(key, data)
}

// ── New arrivals banner ──────────────────────────────────────────────────────────────────────────────────

const arrivals = new Map<string, Set<string>>()
const listeners = new Set<() => void>()
let version = 0

function emit() {
  version += 1
  for (const l of listeners) l()
}

/** An order that just entered this tab's rows (new or moved in): announced, not inserted. */
export function addPendingArrival(rowScope: string, orderId: string) {
  const set = arrivals.get(rowScope) ?? new Set<string>()
  if (set.has(orderId)) return
  set.add(orderId)
  arrivals.set(rowScope, set)
  emit()
}

/** Arrivals that reached the list (it was refetched) or left the tab again no longer need announcing. */
export function dropPendingArrivals(rowScope: string, ids?: Iterable<string>) {
  const set = arrivals.get(rowScope)
  if (!set) return
  if (!ids) arrivals.delete(rowScope)
  else {
    let changed = false
    for (const id of ids) changed = set.delete(id) || changed
    if (!changed) return
    if (set.size === 0) arrivals.delete(rowScope)
  }
  emit()
}

export function pendingArrivalCount(rowScope: string): number {
  return arrivals.get(rowScope)?.size ?? 0
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Number of orders waiting behind the « Afficher » banner of a tab. */
export function usePendingArrivals(rowScope: string): number {
  useSyncExternalStore(subscribe, () => version)
  return pendingArrivalCount(rowScope)
}
