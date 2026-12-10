import type { QueryClient } from '@tanstack/react-query'

import { fetchAnalyticsHub } from '@/lib/analytics-api'
import { prefetchHomeDashboard } from '@/lib/dashboard-queries'
import { fetchExpeditionPage } from '@/lib/expedition-api'
import { prefetchLastOrdersList } from '@/lib/orders-queries'
import { queryKeys, type QueryScope } from '@/lib/query-keys'
import {
  loadAnalyticsWorkspacePage,
  loadCatalogWorkspacePage,
  loadExpeditionPage,
  loadFinancePage,
  loadHomePage,
  loadOrdersWorkspacePage,
  loadPurchasingWorkspacePage,
  loadReturnsPage,
  loadSettingsLayout,
  loadStockWorkspacePage,
  loadWmsPreparationPage,
  loadWmsReceptionPage,
} from '@/lib/route-chunks'

export type RoutePrefetchContext = {
  queryClient: QueryClient
  token: string
  scope: QueryScope
  boutiqueId: string | null | undefined
}

type RouteEntry = {
  match: (path: string) => boolean
  chunk: () => Promise<unknown>
  data?: (ctx: RoutePrefetchContext) => void
}

const under = (prefix: string) => (path: string) => path === prefix || path.startsWith(`${prefix}/`)

/** Most specific first. */
const ROUTES: RouteEntry[] = [
  {
    match: under('/app/orders/expedition'),
    chunk: loadExpeditionPage,
    data: ({ queryClient, token, scope }) =>
      void queryClient.prefetchQuery({
        queryKey: queryKeys.orders.expeditionPage(scope),
        queryFn: () => fetchExpeditionPage(token),
        staleTime: 15_000,
      }),
  },
  { match: under('/app/orders/returns'), chunk: loadReturnsPage },
  {
    match: (path) => path === '/app/orders',
    chunk: loadOrdersWorkspacePage,
    data: ({ queryClient, token, scope }) => prefetchLastOrdersList(queryClient, token, scope),
  },
  {
    match: under('/app/analytics'),
    chunk: loadAnalyticsWorkspacePage,
    data: ({ queryClient, token, scope, boutiqueId }) =>
      void queryClient.prefetchQuery({
        queryKey: [
          ...queryKeys.reports.hub(scope, 'analytics'),
          '30d',
          '',
          '',
          'previous',
          boutiqueId ?? 'all',
        ],
        queryFn: () =>
          fetchAnalyticsHub(token, {
            preset: '30d',
            boutiqueId: boutiqueId ?? null,
            compare: 'previous',
          }),
        staleTime: 60_000,
      }),
  },
  { match: under('/app/finance'), chunk: loadFinancePage },
  { match: under('/app/products/catalog'), chunk: loadCatalogWorkspacePage },
  { match: under('/app/products/stock'), chunk: loadStockWorkspacePage },
  { match: under('/app/products/purchasing'), chunk: loadPurchasingWorkspacePage },
  { match: under('/app/wms/preparation'), chunk: loadWmsPreparationPage },
  { match: under('/app/wms/reception'), chunk: loadWmsReceptionPage },
  { match: under('/app/settings'), chunk: loadSettingsLayout },
  {
    match: (path) => path === '/app',
    chunk: loadHomePage,
    data: ({ queryClient, token, scope, boutiqueId }) => prefetchHomeDashboard(queryClient, token, scope, boutiqueId),
  },
]

const chunksRequested = new Set<RouteEntry>()
const lastDataPrefetch = new Map<RouteEntry, number>()
/** Hovering back and forth over the sidebar must not re-request the same page data every time. */
const DATA_PREFETCH_COOLDOWN_MS = 10_000

/** Sidebar hover / focus: load the page chunk and warm its main query (no-op when unknown). */
export function prefetchRoute(href: string, ctx: RoutePrefetchContext | null) {
  const path = href.split(/[?#]/)[0] ?? href
  const entry = ROUTES.find((r) => r.match(path))
  if (!entry) return
  if (!chunksRequested.has(entry)) {
    chunksRequested.add(entry)
    void entry.chunk().catch(() => chunksRequested.delete(entry))
  }
  if (!ctx || !entry.data) return
  const last = lastDataPrefetch.get(entry) ?? 0
  if (Date.now() - last < DATA_PREFETCH_COOLDOWN_MS) return
  lastDataPrefetch.set(entry, Date.now())
  entry.data(ctx)
}
