import type { QueryClient } from '@tanstack/react-query'

import type { ReturnsOrdersResponse, ReturnsSummary } from '@/lib/returns-api'
import {
  sessionCacheGet,
  sessionCacheInvalidatePrefix,
  sessionCacheSet,
  sessionCacheUpdate,
} from '@/lib/session-data-cache'

const NS = 'returns'
export const RETURNS_SESSION_CACHE_TTL_MS = 5 * 60 * 1000

export function returnsSummaryCacheKey(shopDomain: string | null | undefined): string {
  return `summary\u0000${shopDomain?.trim() ?? ''}`
}

export function returnsOrdersCacheKey(
  shopDomain: string | null | undefined,
  received: string,
  search: string,
  page: number,
): string {
  return `orders\u0000${shopDomain?.trim() ?? ''}\u0000${received}\u0000${search}\u0000${page}`
}

export function getReturnsSummaryCache(
  shopDomain: string | null | undefined,
  ttlMs = RETURNS_SESSION_CACHE_TTL_MS,
): ReturnsSummary | null {
  return sessionCacheGet<ReturnsSummary>(NS, returnsSummaryCacheKey(shopDomain), ttlMs)
}

export function setReturnsSummaryCache(
  shopDomain: string | null | undefined,
  value: ReturnsSummary,
): void {
  sessionCacheSet(NS, returnsSummaryCacheKey(shopDomain), { ...value })
}

export function getReturnsOrdersCache(
  shopDomain: string | null | undefined,
  received: string,
  search: string,
  page: number,
  ttlMs = RETURNS_SESSION_CACHE_TTL_MS,
): ReturnsOrdersResponse | null {
  return sessionCacheGet<ReturnsOrdersResponse>(
    NS,
    returnsOrdersCacheKey(shopDomain, received, search, page),
    ttlMs,
  )
}

export function setReturnsOrdersCache(
  shopDomain: string | null | undefined,
  received: string,
  search: string,
  page: number,
  value: ReturnsOrdersResponse,
): void {
  sessionCacheSet(NS, returnsOrdersCacheKey(shopDomain, received, search, page), {
    ...value,
    items: value.items.map((row) => ({ ...row })),
  })
}

export function invalidateReturnsSessionCache(shopDomain?: string | null): void {
  const prefix = shopDomain?.trim() ? `${shopDomain.trim()}\u0000` : ''
  if (prefix) {
    sessionCacheInvalidatePrefix(NS, `summary\u0000${prefix}`)
    sessionCacheInvalidatePrefix(NS, `orders\u0000${prefix}`)
  } else {
    sessionCacheInvalidatePrefix(NS, '')
  }
}

export function optimisticRemovePendingReturns(
  queryClient: QueryClient,
  shopDomain: string | null | undefined,
  search: string,
  page: number,
  orderIds: string[],
): void {
  const n = orderIds.length
  if (n === 0) return
  const idSet = new Set(orderIds)

  queryClient.setQueryData<ReturnsSummary>(['returns', 'summary', shopDomain], (prev) => {
    if (!prev) return prev
    return {
      ...prev,
      pendingReceiptCount: Math.max(0, prev.pendingReceiptCount - n),
      receivedAtWarehouseCount: prev.receivedAtWarehouseCount + n,
    }
  })

  queryClient.setQueryData<ReturnsOrdersResponse>(
    ['returns', 'orders', shopDomain, 'pending', search, page],
    (prev) => {
      if (!prev) return prev
      return {
        ...prev,
        total: Math.max(0, prev.total - n),
        items: prev.items.filter((row) => !idSet.has(row.id)),
      }
    },
  )

  patchReturnsAfterConfirm(shopDomain, 'pending', search, page, orderIds)
}

export function patchReturnsAfterConfirm(
  shopDomain: string | null | undefined,
  received: 'pending' | 'received',
  search: string,
  page: number,
  orderIds: string[],
): void {
  const idSet = new Set(orderIds)
  const n = orderIds.length
  if (n === 0) return

  sessionCacheUpdate<ReturnsSummary>(NS, returnsSummaryCacheKey(shopDomain), (prev) => ({
    ...prev,
    pendingReceiptCount: Math.max(0, prev.pendingReceiptCount - n),
    receivedAtWarehouseCount: prev.receivedAtWarehouseCount + n,
  }))

  if (received === 'pending') {
    sessionCacheUpdate<ReturnsOrdersResponse>(
      NS,
      returnsOrdersCacheKey(shopDomain, received, search, page),
      (prev) => ({
        ...prev,
        total: Math.max(0, prev.total - n),
        items: prev.items.filter((row) => !idSet.has(row.id)),
      }),
    )
  }
}
