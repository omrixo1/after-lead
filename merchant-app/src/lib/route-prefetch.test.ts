import { QueryClient } from '@tanstack/react-query'
import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/route-chunks', () => {
  const load = () => Promise.resolve({})
  return {
    loadAnalyticsWorkspacePage: load,
    loadCalendarPage: load,
    loadCatalogWorkspacePage: load,
    loadExpeditionPage: load,
    loadFinancePage: load,
    loadHrEmployeesPage: load,
    loadHrLeavesPage: load,
    loadHrPresencePage: load,
    loadHrPayrollPage: load,
    loadHrSettingsPage: load,
    loadHomePage: load,
    loadOrdersWorkspacePage: load,
    loadPurchasingWorkspacePage: load,
    loadReturnsPage: load,
    loadSettingsLayout: load,
    loadStockWorkspacePage: load,
    loadWmsPreparationPage: load,
    loadWmsReceptionPage: load,
  }
})
vi.mock('@/lib/dashboard-api', () => ({
  fetchDashboardAttention: vi.fn(() => Promise.resolve({ attention: true })),
  fetchDashboardOverview: vi.fn(() => Promise.resolve({ overview: true })),
}))
vi.mock('@/lib/expedition-api', () => ({ fetchExpeditionPage: vi.fn(() => Promise.resolve({ lots: [] })) }))
vi.mock('@/lib/analytics-api', () => ({ fetchAnalyticsHub: vi.fn(() => Promise.resolve({ hub: true })) }))
vi.mock('@/lib/finance-api', () => ({
  fetchFinanceOverview: vi.fn(() => Promise.resolve({ cash: true })),
}))
vi.mock('@/lib/inventory-api', () => ({
  fetchProductsPage: vi.fn(() => Promise.resolve({ items: [], total: 0 })),
}))

import { HOME_DEFAULT_DASH_FILTERS } from '@/lib/dashboard-queries'
import { queryKeys } from '@/lib/query-keys'
import { prefetchRoute } from '@/lib/route-prefetch'

const scope = { tenantId: 't1', userId: 'u1' }

describe('prefetchRoute', () => {
  it('warms the exact keys the pages read (Accueil, Expédition, Analytique, Catalogue, Finance)', async () => {
    const queryClient = new QueryClient()
    const ctx = { queryClient, token: 'tok', scope, boutiqueId: null }
    prefetchRoute('/app', ctx)
    prefetchRoute('/app/orders/expedition?tab=today', ctx)
    prefetchRoute('/app/analytics', ctx)
    prefetchRoute('/app/products', ctx)
    prefetchRoute('/app/finance', ctx)
    await vi.waitFor(() => expect(queryClient.isFetching()).toBe(0))

    // HomePage's initial filters (custom from/to empty → undefined) + store scope.
    const homeFilters = { ...HOME_DEFAULT_DASH_FILTERS, from: undefined, to: undefined, boutiqueId: null }
    expect(queryClient.getQueryData(queryKeys.dashboard.overview(scope, homeFilters))).toEqual({ overview: true })
    expect(
      queryClient.getQueryData(
        queryKeys.dashboard.attention(scope, { memberIds: [], connectionId: null, provider: null, boutiqueId: null }),
      ),
    ).toEqual({ attention: true })
    expect(queryClient.getQueryData(queryKeys.orders.expeditionPage(scope))).toEqual({ lots: [] })
    expect(
      queryClient.getQueryData([
        ...queryKeys.reports.hub(scope, 'analytics'),
        '30d',
        '',
        '',
        'previous',
        'all',
      ]),
    ).toEqual({ hub: true })
    expect(
      queryClient.getQueryData(
        queryKeys.stock.list(scope, {
          area: 'products-catalog-page',
          status: 'ACTIVE',
          page: 1,
          pageSize: 25,
          lowStock: false,
          outOfStock: false,
          unmapped: undefined,
          q: undefined,
          connectionId: undefined,
          categoryId: undefined,
        }),
      ),
    ).toEqual({ items: [], total: 0 })
    expect(queryClient.getQueryData(queryKeys.finance.overview(scope, { boutiqueId: null }))).toEqual({
      cash: true,
    })
  })

  it('ignores unknown routes and works without a session (chunk only)', () => {
    expect(() => prefetchRoute('/app/unknown', null)).not.toThrow()
    expect(() => prefetchRoute('/app/finance', null)).not.toThrow()
  })
})
