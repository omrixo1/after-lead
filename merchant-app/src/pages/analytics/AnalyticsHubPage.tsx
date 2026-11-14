import { useEffect, useMemo, useState } from 'react'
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
  Wallet,
  Warehouse,
  type LucideIcon,
} from 'lucide-react'
import { Skeleton } from '@afterlead/ui'

import { useAuth } from '@/auth/auth-context'
import { AnalyticsHubSkeleton } from '@/components/skeletons/page-skeletons'
import { fetchAnalyticsHub, type AnalyticsHub } from '@/lib/analytics-api'
import { useInventorySettingsQuery } from '@/lib/config-queries'
import { fetchFinanceReports } from '@/lib/finance-api'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { ANALYTICS_NAV, filterNavByFlags, groupNavByHeading, type MerchantNavItem } from '@/lib/merchant-nav'
import { queryKeys } from '@/lib/query-keys'
import { ensureSidebarModulesLoaded, readCachedSidebarModules, type SidebarModules } from '@/lib/sidebar-modules'
import { useMyAccess } from '@/lib/use-my-access'
import { useQueryScope } from '@/lib/use-query-scope'
import { fetchWmsTeamBoard, type WmsTeamFilters } from '@/lib/wms-team-api'
import { formatCount, formatPct } from '@/pages/analytics/analytics-format'
import { formatMoneyTnCompact } from '@/pages/home/home-format'

type Numbers = { hub?: AnalyticsHub; packedToday?: number; netCashMillimes?: number }

const CARDS: Record<
  string,
  { icon: LucideIcon; descKey: MessageKey; metricKey: MessageKey; value: (n: Numbers) => string | null | undefined }
> = {
  'analytics.orders': {
    icon: ShoppingBag,
    descKey: 'analytics.orders.desc',
    metricKey: 'analyticsHub.metric.orders',
    value: (n) => n.hub && formatCount(n.hub.orders),
  },
  'analytics.confirmations': {
    icon: PhoneCall,
    descKey: 'analytics.confirmations.desc',
    metricKey: 'analyticsHub.metric.confirmationRate',
    value: (n) => n.hub && formatPct(n.hub.confirmationRate),
  },
  'analytics.agents': {
    icon: Headset,
    descKey: 'analytics.agents.desc',
    metricKey: 'analyticsHub.metric.calls',
    value: (n) => n.hub && formatCount(n.hub.calls),
  },
  'analytics.teams': {
    icon: Users,
    descKey: 'analytics.teams.desc',
    metricKey: 'analyticsHub.metric.activeAgents',
    value: (n) => n.hub && formatCount(n.hub.activeAgents),
  },
  'analytics.presence': {
    icon: Clock,
    descKey: 'analytics.presence.desc',
    metricKey: 'analyticsHub.metric.onlineNow',
    value: (n) => n.hub && formatCount(n.hub.onlineNow),
  },
  'analytics.warehouseTeam': {
    icon: Warehouse,
    descKey: 'analyticsHub.desc.warehouseTeam',
    metricKey: 'analyticsHub.metric.packedToday',
    value: (n) => (n.packedToday == null ? undefined : formatCount(n.packedToday)),
  },
  'analytics.delivery': {
    icon: Truck,
    descKey: 'analytics.delivery.desc',
    metricKey: 'analyticsHub.metric.deliveryRate',
    value: (n) => n.hub && formatPct(n.hub.deliveryRate),
  },
  'analytics.products': {
    icon: Package,
    descKey: 'analytics.products.desc',
    metricKey: 'analyticsHub.metric.revenue',
    value: (n) => n.hub && (n.hub.revenue == null ? '—' : formatMoneyTnCompact(n.hub.revenue)),
  },
  'analytics.finance': {
    icon: Wallet,
    descKey: 'analyticsHub.desc.finance',
    metricKey: 'analyticsHub.metric.netCash',
    value: (n) => (n.netCashMillimes == null ? undefined : formatMoneyTnCompact(n.netCashMillimes / 1000)),
  },
}

const TEAM_TODAY: WmsTeamFilters = { period: 'today', shift: 'all' }

function useSidebarModules() {
  const { token } = useAuth()
  const [modules, setModules] = useState<SidebarModules>(() => readCachedSidebarModules())
  useEffect(() => {
    if (token) void ensureSidebarModulesLoaded(token).then(setModules)
  }, [token])
  return modules
}

/** Analytique overview: one card per report the member can open, grouped like the sidebar. */
export function AnalyticsHubPage() {
  const { t } = useI18n()
  const { token } = useAuth()
  const scope = useQueryScope()
  const { access, loaded, can } = useMyAccess(token)
  const invQ = useInventorySettingsQuery(token, scope)
  const modules = useSidebarModules()
  const settingsReady = invQ.data !== undefined || invQ.isError

  const reports = useMemo(
    () =>
      filterNavByFlags(ANALYTICS_NAV, { wmsEnabled: Boolean(invQ.data?.wmsEnabled), lotsEnabled: true })
        .filter((item) => item.id !== 'analytics.overview' && CARDS[item.id])
        .filter((item) => !item.module || modules[item.module] !== false)
        .filter((item) => [item.viewPermission ?? []].flat().some((key) => can(key))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [invQ.data?.wmsEnabled, modules, access],
  )
  const shows = (id: string) => reports.some((r) => r.id === id)
  const needsHub = reports.some((r) => r.viewPermission === 'analytics.view')

  const hubQ = useQuery({
    queryKey: scope ? queryKeys.reports.hub(scope, 'analytics') : ['reports', 'hub', 'disabled'],
    queryFn: () => fetchAnalyticsHub(token!),
    enabled: Boolean(token && scope && loaded && needsHub),
    staleTime: 60_000,
  })
  const teamQ = useQuery({
    queryKey: scope ? queryKeys.orders.wmsTeam(scope, 'board', TEAM_TODAY) : ['orders', 'wmsTeam', 'disabled'],
    queryFn: () => fetchWmsTeamBoard(token!, TEAM_TODAY),
    enabled: Boolean(token && scope && loaded && shows('analytics.warehouseTeam')),
    staleTime: 30_000,
  })
  const financeQ = useQuery({
    queryKey: scope ? queryKeys.reports.hub(scope, 'finance') : ['reports', 'finance', 'disabled'],
    queryFn: () => fetchFinanceReports(token!) as Promise<{ cashFlow?: { net?: { amountMillimes: number } } }>,
    enabled: Boolean(token && scope && loaded && shows('analytics.finance')),
    staleTime: 60_000,
  })

  const numbers: Numbers = {
    hub: hubQ.data,
    packedToday: teamQ.data?.summary.ordersPacked,
    netCashMillimes: financeQ.data?.cashFlow?.net?.amountMillimes,
  }
  const failed = (id: string) =>
    id === 'analytics.warehouseTeam' ? teamQ.isError : id === 'analytics.finance' ? financeQ.isError : hubQ.isError

  if (!loaded || !settingsReady) {
    return (
      <div className="p-4 md:p-6">
        <AnalyticsHubSkeleton />
      </div>
    )
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="border-b border-neutral-200 px-4 py-3 dark:border-neutral-800">
        <h1 className="text-[20px] font-semibold tracking-tight">{t('analyticsHub.title')}</h1>
        <p className="text-[13px] text-neutral-500">{t('analyticsHub.subtitle')}</p>
      </div>
      <div className="min-h-0 flex-1 overflow-auto p-4 md:p-6">
        <div className="mx-auto flex max-w-[1400px] flex-col gap-6">
          {reports.length === 0 ? (
            <p className="py-12 text-center text-[13px] text-neutral-500">{t('analyticsHub.empty')}</p>
          ) : (
            groupNavByHeading(reports).map((group) => (
              <section key={group.heading ?? 'other'} className="flex flex-col gap-2">
                {group.heading ? (
                  <h2 className="text-[12px] font-semibold uppercase tracking-[0.06em] text-neutral-500">
                    {t(group.heading as MessageKey)}
                  </h2>
                ) : null}
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {group.items.map((item) => (
                    <ReportCard key={item.id} item={item} value={CARDS[item.id]!.value(numbers)} failed={failed(item.id)} />
                  ))}
                </div>
              </section>
            ))
          )}
        </div>
      </div>
    </div>
  )
}

function ReportCard({
  item,
  value,
  failed,
}: {
  item: MerchantNavItem
  value: string | null | undefined
  failed: boolean
}) {
  const { t } = useI18n()
  const card = CARDS[item.id]!
  const Icon = card.icon
  return (
    <Link
      to={item.to}
      className="group flex flex-col rounded-xl border border-surface-border bg-surface-2 p-4 shadow-card outline-none transition-colors hover:border-primary/40 focus-visible:ring-2 focus-visible:ring-primary/40"
    >
      <span className="flex items-center gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-200">
          <Icon className="size-4" aria-hidden />
        </span>
        <span className="min-w-0 flex-1 truncate text-[15px] font-semibold">{t(item.labelKey as MessageKey)}</span>
        <ChevronRight
          className="size-4 shrink-0 text-neutral-400 transition-transform group-hover:translate-x-0.5 rtl:rotate-180 rtl:group-hover:-translate-x-0.5"
          aria-hidden
        />
      </span>
      <span className="mt-2 truncate text-[13px] text-neutral-500">{t(card.descKey)}</span>
      {value == null && !failed ? (
        <Skeleton className="mt-4 h-7 w-24 rounded-md" />
      ) : (
        <span className="mt-4 text-[24px] font-semibold leading-7 tabular-nums tracking-tight">
          {failed ? '—' : value}
        </span>
      )}
      <span className="mt-1 text-[12px] text-neutral-500">{t(card.metricKey)}</span>
    </Link>
  )
}
