import { UrlTabs } from '@/components/layout/UrlTabs'
import { useAuth } from '@/auth/auth-context'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { useMyAccess } from '@/lib/use-my-access'
import { AnalyticsHubPage } from '@/pages/analytics/AnalyticsHubPage'
import { AnalyticsPrepPage } from '@/pages/analytics/AnalyticsPrepPage'
import { AnalyticsReportPage } from '@/pages/analytics/AnalyticsReportPage'
import { WmsTeamPage } from '@/pages/wms/team/WmsTeamPage'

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

/** Analytique — one hub; reports as ?tab=. */
export function AnalyticsWorkspacePage() {
  const { t } = useI18n()
  const { token } = useAuth()
  const { can } = useMyAccess(token)
  const canReports = can('analytics.view')
  const canWarehouse = can('wms.team.view') || can('wms.all_warehouses')

  const tabs = REPORT_TABS.filter((id) => {
    if (id === 'overview') return true
    if (id === 'entrepot' || id === 'preparation') return canWarehouse
    return canReports
  }).map((id) => ({ id, label: t(REPORT_LABEL[id]) }))

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden bg-surface-1 p-3 sm:p-4">
      <UrlTabs tabs={tabs} extraTabIds={EXTRA_TAB_IDS}>
        {(tab) => {
          if (tab === 'overview') return <AnalyticsHubPage embedded />
          if (tab === 'entrepot') return <WmsTeamPage />
          if (tab === 'preparation' || tab === 'handout') return <AnalyticsPrepPage />
          return <AnalyticsReportPage reportPath={tab} />
        }}
      </UrlTabs>
    </div>
  )
}
