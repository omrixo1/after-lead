import { useStoreScope } from '@/lib/use-store-scope'
import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import {
  ChevronRight,
  Clock,
  Headset,
  Package,
  PhoneCall,
  ShoppingBag,
  Truck,
  Users,
  Warehouse,
  type LucideIcon,
} from 'lucide-react'
import { InfoTip, LoadingCrossfade, RollingNumber, SkeletonBar } from '@afterlead/ui'

import { useAuth } from '@/auth/auth-context'
import { AnalyticsHubSkeleton } from '@/components/skeletons/page-skeletons'
import { fetchAnalyticsHub, type AnalyticsHub } from '@/lib/analytics-api'
import { useInventorySettingsQuery } from '@/lib/config-queries'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { REPORT_PAGE_MAX_W } from '@/lib/page-layout'
import { queryKeys } from '@/lib/query-keys'
import { useMyAccess } from '@/lib/use-my-access'
import { useQueryScope } from '@/lib/use-query-scope'
import { fetchWmsTeamBoard, type WmsTeamFilters } from '@/lib/wms-team-api'
import { formatCount, formatPct } from '@/pages/analytics/analytics-format'
import { formatMoneyTnCompact } from '@/pages/home/home-format'
import { cn } from '@/lib/utils'

type Numbers = { hub?: AnalyticsHub; packedToday?: number }

type HubCard = {
  id: string
  to: string
  labelKey: MessageKey
  descKey: MessageKey
  metricKey: MessageKey
  icon: LucideIcon
  permission: string | readonly string[]
  value: (n: Numbers) => string | null | undefined
}

const CARDS: HubCard[] = [
  {
    id: 'orders',
    to: '/app/analytics?tab=commandes',
    labelKey: 'nav.analytics.orders',
    descKey: 'analytics.orders.desc',
    metricKey: 'analyticsHub.metric.orders',
    icon: ShoppingBag,
    permission: 'analytics.view',
    value: (n) => n.hub && formatCount(n.hub.orders),
  },
  {
    id: 'confirmations',
    to: '/app/analytics?tab=confirmations',
    labelKey: 'nav.analytics.confirmations',
    descKey: 'analytics.confirmations.desc',
    metricKey: 'analyticsHub.metric.confirmationRate',
    icon: PhoneCall,
    permission: 'analytics.view',
    value: (n) => n.hub && formatPct(n.hub.confirmationRate),
  },
  {
    id: 'agents',
    to: '/app/analytics?tab=agents',
    labelKey: 'nav.analytics.agents',
    descKey: 'analytics.agents.desc',
    metricKey: 'analyticsHub.metric.calls',
    icon: Headset,
    permission: 'analytics.view',
    value: (n) => n.hub && formatCount(n.hub.calls),
  },
  {
    id: 'teams',
    to: '/app/analytics?tab=equipes',
    labelKey: 'nav.analytics.teams',
    descKey: 'analytics.teams.desc',
    metricKey: 'analyticsHub.metric.activeAgents',
    icon: Users,
    permission: 'analytics.view',
    value: (n) => n.hub && formatCount(n.hub.activeAgents),
  },
  {
    id: 'presence',
    to: '/app/analytics?tab=presence',
    labelKey: 'nav.analytics.presence',
    descKey: 'analytics.presence.desc',
    metricKey: 'analyticsHub.metric.onlineNow',
    icon: Clock,
    permission: 'analytics.view',
    value: (n) => n.hub && formatCount(n.hub.onlineNow),
  },
  {
    id: 'warehouseTeam',
    to: '/app/analytics?tab=entrepot',
    labelKey: 'nav.tab.entrepot',
    descKey: 'analyticsHub.desc.warehouseTeam',
    metricKey: 'analyticsHub.metric.packedToday',
    icon: Warehouse,
    permission: ['wms.team.view', 'wms.all_warehouses'],
    value: (n) => (n.packedToday == null ? undefined : formatCount(n.packedToday)),
  },
  {
    id: 'preparation',
    to: '/app/analytics?tab=preparation',
    labelKey: 'nav.analytics.preparation',
    descKey: 'analyticsPrep.subtitle',
    metricKey: 'analyticsPrep.kpi.parcels',
    icon: Package,
    permission: ['wms.team.view', 'wms.all_warehouses'],
    value: (n) => (n.packedToday == null ? undefined : formatCount(n.packedToday)),
  },
  {
    id: 'delivery',
    to: '/app/analytics?tab=livraison',
    labelKey: 'nav.analytics.delivery',
    descKey: 'analytics.delivery.desc',
    metricKey: 'analyticsHub.metric.deliveryRate',
    icon: Truck,
    permission: 'analytics.view',
    value: (n) => n.hub && formatPct(n.hub.deliveryRate),
  },
  {
    id: 'products',
    to: '/app/analytics?tab=produits',
    labelKey: 'nav.analytics.products',
    descKey: 'analytics.products.desc',
    metricKey: 'analyticsHub.metric.revenue',
    icon: Package,
    permission: 'analytics.view',
    value: (n) => n.hub && (n.hub.revenue == null ? '—' : formatMoneyTnCompact(n.hub.revenue)),
  },
]

const TEAM_TODAY: WmsTeamFilters = { period: 'today', shift: 'all' }

/** Analytique overview cards. `embedded` hides the page chrome when shown inside workspace tabs. */
export function AnalyticsHubPage({ embedded = false }: { embedded?: boolean } = {}) {
  const { t } = useI18n()
  const { token } = useAuth()
  const scope = useQueryScope()
  const { loaded, can } = useMyAccess(token)
  const invQ = useInventorySettingsQuery(token, scope)
  const settingsReady = invQ.data !== undefined || invQ.isError

  const reports = useMemo(
    () =>
      CARDS.filter((card) => {
        const keys = [card.permission].flat()
        return keys.some((key) => can(key))
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [loaded],
  )
  const needsHub = reports.some((r) => r.permission === 'analytics.view')
  const needsTeam = reports.some((r) => r.id === 'warehouseTeam')

  const { boutiqueId: storeId } = useStoreScope()
  const hubQ = useQuery({
    queryKey: scope ? [...queryKeys.reports.hub(scope, 'analytics'), storeId ?? 'all'] : ['reports', 'hub', 'disabled'],
    queryFn: () => fetchAnalyticsHub(token!, storeId),
    enabled: Boolean(token && scope && loaded && needsHub),
    staleTime: 60_000,
  })
  const teamQ = useQuery({
    queryKey: scope ? queryKeys.orders.wmsTeam(scope, 'board', TEAM_TODAY) : ['orders', 'wmsTeam', 'disabled'],
    queryFn: () => fetchWmsTeamBoard(token!, TEAM_TODAY),
    enabled: Boolean(token && scope && loaded && needsTeam),
    staleTime: 30_000,
  })

  const numbers: Numbers = {
    hub: hubQ.data,
    packedToday: teamQ.data?.summary.ordersPacked,
  }

  const body = (
    <div className={cn('mx-auto flex flex-col gap-6', REPORT_PAGE_MAX_W, !embedded && 'p-4 md:p-6')}>
      <LoadingCrossfade loading={!loaded || !settingsReady} skeleton={<AnalyticsHubSkeleton />}>
        {reports.length === 0 ? (
          <p className="py-12 text-center text-body-md text-neutral-500">{t('analyticsHub.empty')}</p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {reports.map((card) => (
              <ReportCard
                key={card.id}
                card={card}
                value={card.value(numbers)}
                failed={card.id === 'warehouseTeam' ? teamQ.isError : hubQ.isError}
              />
            ))}
          </div>
        )}
      </LoadingCrossfade>
    </div>
  )

  if (embedded) return body

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="border-b border-neutral-200 px-4 py-3 dark:border-neutral-800">
        <h1 className="flex flex-wrap items-center gap-1.5 text-chart-value tracking-tight">
          {t('analyticsHub.title')}
          <InfoTip text={t('analyticsHub.subtitle')} />
        </h1>
      </div>
      <div className="min-h-0 flex-1 overflow-auto">{body}</div>
    </div>
  )
}

function ReportCard({
  card,
  value,
  failed,
}: {
  card: HubCard
  value: string | null | undefined
  failed: boolean
}) {
  const { t } = useI18n()
  const Icon = card.icon
  return (
    <Link
      to={card.to}
      className="group flex flex-col rounded-xl border border-surface-border bg-surface-2 p-4 shadow-card outline-none transition-colors hover:border-primary/40 focus-visible:ring-2 focus-visible:ring-primary/40"
    >
      <span className="flex items-center gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-200">
          <Icon className="size-4" aria-hidden />
        </span>
        <span className="min-w-0 flex-1 truncate text-heading-lg">{t(card.labelKey)}</span>
        <ChevronRight
          className="size-4 shrink-0 text-neutral-400 transition-transform group-hover:translate-x-0.5 rtl:rotate-180 rtl:group-hover:-translate-x-0.5"
          aria-hidden
        />
      </span>
      <span className="mt-2 truncate text-body-md text-neutral-500">{t(card.descKey)}</span>
      <div className="mt-4 h-lh text-display-sm">
        <LoadingCrossfade
          loading={value == null && !failed}
          skeleton={
            <span className="flex h-lh items-center">
              <SkeletonBar value width={96} />
            </span>
          }
        >
          <RollingNumber value={failed ? '—' : value} className="block tabular-nums tracking-tight" />
        </LoadingCrossfade>
      </div>
      <span className="mt-1 text-body-sm text-neutral-500">{t(card.metricKey)}</span>
    </Link>
  )
}
