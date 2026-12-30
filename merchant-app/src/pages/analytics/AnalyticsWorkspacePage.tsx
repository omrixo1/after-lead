import { useCallback, useEffect, useRef } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { UrlTabs } from '@/components/layout/UrlTabs'
import { AnalyticsPageHeader } from '@/components/analytics'
import { useAnalyticsUrlFilters } from '@/components/analytics/use-analytics-filters'
import { useAuth } from '@/auth/auth-context'
import { fetchAnalyticsHub, fetchAnalyticsReport } from '@/lib/analytics-api'
import { useI18n } from '@/lib/i18n'
import { ANALYTICS_TABS } from '@/lib/nav-config'
import { PAGE_GUTTER_X } from '@/lib/page-layout'
import { queryKeys } from '@/lib/query-keys'
import { useMyAccess } from '@/lib/use-my-access'
import { useQueryScope } from '@/lib/use-query-scope'
import { useStoreScope } from '@/lib/use-store-scope'
import { cn } from '@/lib/utils'
import { AnalyticsHubPage } from '@/pages/analytics/AnalyticsHubPage'
import { AnalyticsPrepPage } from '@/pages/analytics/AnalyticsPrepPage'
import { AnalyticsReportPage } from '@/pages/analytics/AnalyticsReportPage'
import { AnalyticsEntrepotPage } from '@/pages/analytics/AnalyticsEntrepotPage'

const REPORT_TABS = ANALYTICS_TABS.map((tab) => tab.id)

/** Legacy `?tab=handout` (Dotations) → Préparation. */
const EXTRA_TAB_IDS = ['handout'] as const

/** Analytique — filters above underline tabs; full panel width. */
export function AnalyticsWorkspacePage() {
  const { t } = useI18n()
  const { token } = useAuth()
  const { can } = useMyAccess(token)
  const TAB_KEYS: Record<string, string> = {
    overview: 'analytics.overview',
    commandes: 'analytics.orders',
    confirmations: 'analytics.confirmations',
    agents: 'analytics.agents',
    equipes: 'analytics.teams',
    presence: 'analytics.presence',
    entrepot: 'analytics.warehouse',
    preparation: 'analytics.preparation',
    livraison: 'analytics.delivery',
    produits: 'analytics.products',
    leads: 'analytics.leads',
  }
  const canTab = (id: string) => {
    const key = TAB_KEYS[id]
    if (!key) return false
    if (id === 'entrepot' || id === 'preparation') {
      return can(key) || can('warehouse.all_warehouses')
    }
    return can(key)
  }
  const canReports = can('analytics.overview')
  const { filters, setFilters } = useAnalyticsUrlFilters()
  const { boutiques, boutiqueId: storeId } = useStoreScope()
  const scope = useQueryScope()
  const queryClient = useQueryClient()
  const exportRef = useRef<(() => void) | null>(null)

  const registerExport = useCallback((fn: (() => void) | null) => {
    exportRef.current = fn
  }, [])

  // Prefetch hub + every report tab so first switches paint from cache (<1 s).
  useEffect(() => {
    if (!token || !scope || !canReports) return
    const boutiqueId = filters.boutiqueId ?? storeId
    const requestFilters = {
      ...filters,
      boutiqueId,
      memberIds: [] as string[],
      connectionId: null as string | null,
      provider: null as string | null,
    }
    const filterKey = {
      preset: requestFilters.preset,
      from: requestFilters.from ?? '',
      to: requestFilters.to ?? '',
      dateBase: requestFilters.dateBase ?? 'created',
      boutiqueId: boutiqueId ?? 'all',
      members: '',
      connectionId: '',
      provider: '',
      agentId: '',
      productId: '',
      excludeDupFake: false,
    }
    void queryClient.prefetchQuery({
      queryKey: [
        ...queryKeys.reports.hub(scope, 'analytics'),
        filters.preset,
        filters.from ?? '',
        filters.to ?? '',
        filters.compare,
        boutiqueId ?? 'all',
      ],
      queryFn: () =>
        fetchAnalyticsHub(token, {
          preset: filters.preset,
          from: filters.from,
          to: filters.to,
          dateBase: filters.dateBase,
          boutiqueId,
          compare: filters.compare,
        }),
      staleTime: 60_000,
    })
    const reportIds = ['orders', 'confirmations', 'agents', 'teams', 'presence', 'delivery', 'products', 'leads'] as const
    for (const id of reportIds) {
      void queryClient.prefetchQuery({
        queryKey: queryKeys.reports.report(scope, id, filterKey),
        queryFn: () => fetchAnalyticsReport(token, id, requestFilters),
        staleTime: 60_000,
      })
    }
  }, [token, scope, canReports, filters, storeId, queryClient])

  const tabs = REPORT_TABS.filter((id) => canTab(id)).map((id) => ({
    id,
    label: t(ANALYTICS_TABS.find((tab) => tab.id === id)!.labelKey),
  }))

  const shops = boutiques.map((b) => ({ id: b.id, name: b.name }))

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-surface-1">
      <div className={cn('w-full shrink-0', PAGE_GUTTER_X, 'pt-4')}>
        <AnalyticsPageHeader
          filters={filters}
          onChange={setFilters}
          shops={shops}
          onExport={() => exportRef.current?.()}
        />
      </div>
      <div className="flex min-h-0 w-full flex-1 flex-col pt-3">
        <UrlTabs
          tabs={tabs}
          extraTabIds={EXTRA_TAB_IDS}
          className="min-h-0 flex-1 gap-3"
          barClassName={PAGE_GUTTER_X}
        >
          {(tab) => {
            if (tab === 'overview') {
              return <AnalyticsHubPage embedded registerExport={registerExport} filters={filters} />
            }
            if (tab === 'entrepot') return <AnalyticsEntrepotPage />
            if (tab === 'preparation' || tab === 'handout') return <AnalyticsPrepPage />
            return <AnalyticsReportPage reportPath={tab} />
          }}
        </UrlTabs>
      </div>
    </div>
  )
}
