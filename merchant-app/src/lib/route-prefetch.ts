import type { QueryClient } from '@tanstack/react-query'

import { fetchAnalyticsHub } from '@/lib/analytics-api'
import { prefetchHomeDashboard } from '@/lib/dashboard-queries'
import { fetchExpeditionPage } from '@/lib/expedition-api'
import { fetchFinanceOverview } from '@/lib/finance-api'
import { fetchProductsPage } from '@/lib/inventory-api'
import { prefetchLastOrdersList } from '@/lib/orders-queries'
import { queryKeys, type QueryScope } from '@/lib/query-keys'
import {
  loadAnalyticsWorkspacePage,
  loadCalendarPage,
  loadCatalogWorkspacePage,
  loadConfirmationGroupLayout,
  loadExpeditionPage,
  loadFinancePage,
  loadHrEmployeesPage,
  loadHrLeavesPage,
  loadHrPresencePage,
  loadHrPayrollPage,
  loadHrSettingsPage,
  loadHomePage,
  loadInventoryGroupLayout,
  loadOrdersWorkspacePage,
  loadPurchasingWorkspacePage,
  loadReturnsPage,
  loadSettingsAccountWorkspace,
  loadSettingsActivityPage,
  loadSettingsAiAccessPage,
  loadSettingsBrandsWorkspace,
  loadSettingsCompanyWorkspace,
  loadSettingsLayout,
  loadSettingsLocationCodesPage,
  loadSettingsShippingPage,
  loadSettingsStockAlertsPage,
  loadSettingsStockRulesPage,
  loadSettingsStockSourcePage,
  loadSettingsTeamWorkspace,
  loadSettingsWarehousesPage,
  loadSettingsWmsPage,
  loadStockWorkspacePage,
  loadWorkflowGroupLayout,
  loadWmsPreparationPage,
  loadWmsReceptionPage,
  SETTINGS_CHUNK_LOADERS,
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
  {
    match: under('/app/finance'),
    chunk: loadFinancePage,
    data: ({ queryClient, token, scope, boutiqueId }) =>
      void queryClient.prefetchQuery({
        queryKey: queryKeys.finance.overview(scope, { boutiqueId: boutiqueId ?? null }),
        queryFn: () => fetchFinanceOverview(token, { boutiqueId: boutiqueId ?? undefined }),
        staleTime: 30_000,
      }),
  },
  { match: (path) => path === '/app/hr/employees' || path === '/app/hr', chunk: loadHrEmployeesPage },
  { match: (path) => path === '/app/hr/leaves', chunk: loadHrLeavesPage },
  { match: (path) => path === '/app/hr/presence', chunk: loadHrPresencePage },
  { match: (path) => path === '/app/hr/payroll', chunk: loadHrPayrollPage },
  { match: (path) => path === '/app/hr/parametres', chunk: loadHrSettingsPage },
  { match: under('/app/hr'), chunk: loadHrEmployeesPage },
  // Real paths: /app/products, /app/products/inventory, /app/products/achats (not …/catalog|/stock|/purchasing).
  { match: under('/app/products/inventory'), chunk: loadStockWorkspacePage },
  { match: under('/app/products/achats'), chunk: loadPurchasingWorkspacePage },
  {
    match: (path) => path === '/app/products',
    chunk: loadCatalogWorkspacePage,
    data: ({ queryClient, token, scope }) => {
      const filters = {
        area: 'products-catalog-page' as const,
        status: 'ACTIVE' as const,
        page: 1,
        pageSize: 25,
        lowStock: false,
        outOfStock: false,
        unmapped: undefined as undefined,
        q: undefined as undefined,
        connectionId: undefined as undefined,
        categoryId: undefined as undefined,
      }
      void queryClient.prefetchQuery({
        queryKey: queryKeys.stock.list(scope, filters),
        queryFn: () =>
          fetchProductsPage(token, {
            status: 'ACTIVE',
            page: 1,
            pageSize: 25,
            lowStock: false,
            outOfStock: false,
          }),
        staleTime: 30_000,
      })
    },
  },
  { match: under('/app/wms/preparation'), chunk: loadWmsPreparationPage },
  { match: under('/app/wms/reception'), chunk: loadWmsReceptionPage },
  { match: under('/app/settings/compte'), chunk: loadSettingsAccountWorkspace },
  { match: under('/app/settings/entreprise'), chunk: loadSettingsCompanyWorkspace },
  { match: under('/app/settings/marques'), chunk: loadSettingsBrandsWorkspace },
  { match: under('/app/settings/equipe'), chunk: loadSettingsTeamWorkspace },
  { match: under('/app/settings/workflow'), chunk: loadWorkflowGroupLayout },
  { match: under('/app/settings/confirmation'), chunk: loadConfirmationGroupLayout },
  {
    match: under('/app/settings/inventaire'),
    chunk: () =>
      Promise.all([
        loadInventoryGroupLayout(),
        loadSettingsStockSourcePage(),
        loadSettingsStockAlertsPage(),
        loadSettingsStockRulesPage(),
        loadSettingsWmsPage(),
        loadSettingsLocationCodesPage(),
        loadSettingsWarehousesPage(),
      ]).then(() => ({})),
  },
  { match: under('/app/settings/livraison'), chunk: loadSettingsShippingPage },
  { match: under('/app/settings/assistant-ia'), chunk: loadSettingsAiAccessPage },
  { match: under('/app/settings/activite'), chunk: loadSettingsActivityPage },
  { match: under('/app/settings'), chunk: loadSettingsLayout },
  {
    match: (path) => path === '/app',
    chunk: loadHomePage,
    data: ({ queryClient, token, scope, boutiqueId }) => prefetchHomeDashboard(queryClient, token, scope, boutiqueId),
  },
  { match: under('/app/calendar'), chunk: loadCalendarPage },
]

/** Idle warm of every Réglages chunk once the settings layout mounts. */
export function prefetchAllSettingsChunks() {
  for (const load of SETTINGS_CHUNK_LOADERS) {
    void load().catch(() => {})
  }
}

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
