import { useCallback, useEffect, useRef } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { UrlTabs } from '@/components/layout/UrlTabs'
import { AnalyticsPageHeader } from '@/components/analytics'
import { useAnalyticsUrlFilters } from '@/components/analytics/use-analytics-filters'
import { useAuth } from '@/auth/auth-context'
import { fetchAnalyticsHub, fetchAnalyticsReport } from '@/lib/analytics-api'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { ANALYTICS_PAGE_PAD, REPORT_PAGE_MAX_W } from '@/lib/page-layout'
import { queryKeys } from '@/lib/query-keys'
import { useMyAccess } from '@/lib/use-my-access'
import { useQueryScope } from '@/lib/use-query-scope'
import { useStoreScope } from '@/lib/use-store-scope'
import { cn } from '@/lib/utils'
import { AnalyticsHubPage } from '@/pages/analytics/AnalyticsHubPage'
import { AnalyticsPrepPage } from '@/pages/analytics/AnalyticsPrepPage'
import { AnalyticsReportPage } from '@/pages/analytics/AnalyticsReportPage'
import { AnalyticsEntrepotPage } from '@/pages/analytics/AnalyticsEntrepotPage'

const REPORT_TABS = [
  'overview',
  'commandes',
  'confirmations',
  'agents',
  'equipes',
  'presence',
  'entrepot',
  'preparation',
  'livraison',
  'produits',
] as const

/** Legacy `?tab=handout` (Dotations) → Préparation. */
const EXTRA_TAB_IDS = ['handout'] as const

const REPORT_LABEL: Record<(typeof REPORT_TABS)[number], MessageKey> = {
  overview: 'nav.tab.overview',
  commandes: 'nav.analytics.orders',
  confirmations: 'nav.analytics.confirmations',
  agents: 'nav.analytics.agents',
  equipes: 'nav.analytics.teams',
  presence: 'nav.analytics.presence',
  entrepot: 'nav.tab.entrepot',
  preparation: 'nav.analytics.preparation',
  livraison: 'nav.analytics.delivery',
  produits: 'nav.analytics.products',
}

/** Analytique — title + filters above underline tabs; content max 1280 centred. */
export function AnalyticsWorkspacePage() {
  const { t } = useI18n()
  const { token } = useAuth()
  const { can } = useMyAccess(token)
  const canReports = can('analytics.view')
  const canWarehouse = can('wms.team.view') || can('wms.all_warehouses')
  const { filters, setFilters } = useAnalyticsUrlFilters()
  const { boutiques, boutiqueId: storeId } = useStoreScope()
  const scope = useQueryScope()
  const queryClient = useQueryClient()
  const exportRef = useRef<(() => void) | null>(null)

  const registerExport = useCallback((fn: (() => void) | null) => {
    exportRef.current = fn
  }, [])

  // Prefetch hub (warms dashboard overview cache) + Commandes so tabs paint <1 s.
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
    void queryClient.prefetchQuery({
      queryKey: queryKeys.reports.report(scope, 'orders', filterKey),
      queryFn: () => fetchAnalyticsReport(token, 'orders', requestFilters),
      staleTime: 60_000,
    })
    void queryClient.prefetchQuery({
      queryKey: queryKeys.reports.report(scope, 'confirmations', filterKey),
      queryFn: () => fetchAnalyticsReport(token, 'confirmations', requestFilters),
      staleTime: 60_000,
    })
  }, [token, scope, canReports, filters, storeId, queryClient])

  const tabs = REPORT_TABS.filter((id) => {
    if (id === 'overview') return true
    if (id === 'entrepot' || id === 'preparation') return canWarehouse
    return canReports
  }).map((id) => ({ id, label: t(REPORT_LABEL[id]) }))

  const shops = boutiques.map((b) => ({ id: b.id, name: b.name }))

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-surface-1">
      <div className={cn('mx-auto w-full shrink-0', REPORT_PAGE_MAX_W, ANALYTICS_PAGE_PAD, 'pt-4')}>
        <AnalyticsPageHeader
          title={t('analyticsHub.title')}
          filters={filters}
          onChange={setFilters}
          shops={shops}
          onExport={() => exportRef.current?.()}
        />
      </div>
      <div className={cn('mx-auto flex min-h-0 w-full flex-1 flex-col', REPORT_PAGE_MAX_W, ANALYTICS_PAGE_PAD, 'pb-4 pt-3')}>
        <UrlTabs tabs={tabs} extraTabIds={EXTRA_TAB_IDS} className="min-h-0 flex-1 gap-3">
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
