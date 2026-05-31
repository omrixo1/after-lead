import { useEffect, useRef, useState, type ComponentType } from 'react'
import {
  Ban,
  Banknote,
  CalendarPlus,
  Package,
  RotateCcw,
  ShieldAlert,
  ShoppingBag,
  TrendingUp,
  UserCheck,
  Users,
  XCircle,
} from 'lucide-react'

import { KPI_CARD_HOVER_SHELL, KPI_ROW_THEMES } from '@/components/analytics/analytics-dashboard-shared'
import { SkeletonText } from '@/components/ui/Skeleton'
import type { CrmCustomerStats } from '@/lib/crm-api'
import { cn } from '@/lib/utils'

function formatCount(n: number): string {
  return Math.round(n).toLocaleString('fr-FR')
}

function formatTnd(value: number): string {
  return new Intl.NumberFormat('fr-FR', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(value)
}

function formatPct(value: number): string {
  return `${value.toFixed(1)} %`
}

function formatDecimal(value: number): string {
  return value.toLocaleString('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
}

function useCountUp(value: number, enabled: boolean) {
  const [display, setDisplay] = useState(enabled ? 0 : value)
  const prev = useRef(value)

  useEffect(() => {
    if (!enabled) {
      setDisplay(value)
      return
    }
    const from = prev.current
    const to = value
    prev.current = value
    if (from === to) {
      setDisplay(to)
      return
    }
    const start = performance.now()
    let raf = 0
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / 700)
      const eased = 1 - (1 - t) ** 3
      setDisplay(from + (to - from) * eased)
      if (t < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [value, enabled])

  return display
}

type MetricDef = {
  key: string
  title: string
  subtitle: string
  getValue: (s: CrmCustomerStats) => number
  format: (n: number) => string
  icon: ComponentType<{ className?: string }>
}

const METRICS: MetricDef[] = [
  {
    key: 'total',
    title: 'Total clients',
    subtitle: 'Base CRM consolidée',
    getValue: (s) => s.total,
    format: formatCount,
    icon: Users,
  },
  {
    key: 'active',
    title: 'Clients actifs',
    subtitle: 'Non blacklistés',
    getValue: (s) => s.active,
    format: formatCount,
    icon: UserCheck,
  },
  {
    key: 'revenue',
    title: 'CA lié (TND)',
    subtitle: 'Commandes rattachées aux téléphones',
    getValue: (s) => s.totalRevenueTnd,
    format: formatTnd,
    icon: Banknote,
  },
  {
    key: 'orders',
    title: 'Commandes liées',
    subtitle: 'Volume total sur la base clients',
    getValue: (s) => s.totalLinkedOrders,
    format: formatCount,
    icon: ShoppingBag,
  },
  {
    key: 'active30',
    title: 'Actifs 30 j',
    subtitle: 'Commande dans les 30 derniers jours',
    getValue: (s) => s.activeLast30Days,
    format: formatCount,
    icon: TrendingUp,
  },
  {
    key: 'newMonth',
    title: 'Nouveaux ce mois',
    subtitle: 'Première commande ce mois-ci',
    getValue: (s) => s.newThisMonth,
    format: formatCount,
    icon: CalendarPlus,
  },
  {
    key: 'returns',
    title: 'Retours cumulés',
    subtitle: 'Total retours enregistrés',
    getValue: (s) => s.totalReturns,
    format: formatCount,
    icon: RotateCcw,
  },
  {
    key: 'cancellations',
    title: 'Annulations',
    subtitle: 'Total annulations client',
    getValue: (s) => s.totalCancellations,
    format: formatCount,
    icon: XCircle,
  },
  {
    key: 'risky',
    title: 'Clients risqués',
    subtitle: 'Tag risky ou seuils retours/annulations',
    getValue: (s) => s.risky,
    format: formatCount,
    icon: ShieldAlert,
  },
  {
    key: 'blacklisted',
    title: 'Blacklistés',
    subtitle: 'Exclus des commandes',
    getValue: (s) => s.blacklisted,
    format: formatCount,
    icon: Ban,
  },
  {
    key: 'returnRate',
    title: 'Taux clients retour',
    subtitle: 'Clients avec ≥ 1 retour',
    getValue: (s) => s.clientReturnRatePct,
    format: formatPct,
    icon: Package,
  },
  {
    key: 'avgOrders',
    title: 'Cmd. / client',
    subtitle: 'Moyenne commandes par fiche',
    getValue: (s) => s.avgOrdersPerClient,
    format: formatDecimal,
    icon: Package,
  },
]

function CrmMetricCard({
  metric,
  stats,
  themeIndex,
  animate,
}: {
  metric: MetricDef
  stats: CrmCustomerStats
  themeIndex: number
  animate: boolean
}) {
  const theme = KPI_ROW_THEMES[themeIndex % KPI_ROW_THEMES.length]!
  const Icon = metric.icon
  const raw = metric.getValue(stats)
  const animated = useCountUp(raw, animate)

  return (
    <div className={KPI_CARD_HOVER_SHELL}>
      <article className={cn('flex h-full min-h-[132px] flex-col rounded-2xl border p-4', theme.card)}>
        <div className="flex items-start justify-between gap-2">
          <p className={cn('min-w-0 flex-1 text-[10px] font-semibold uppercase tracking-[0.1em]', theme.label)}>
            {metric.title}
          </p>
          <span className={cn('flex size-8 shrink-0 items-center justify-center rounded-lg', theme.iconWrap)}>
            <Icon className={cn('size-4', theme.iconColor)} aria-hidden />
          </span>
        </div>
        <p className="mt-3 text-left text-[1.65rem] font-bold leading-none tabular-nums tracking-tight text-[var(--brand-black)] dark:text-[var(--brand-white)]">
          {metric.format(animated)}
        </p>
        <p className="mt-1.5 text-[11px] leading-snug text-muted-foreground">{metric.subtitle}</p>
      </article>
    </div>
  )
}

function CrmMetricsSkeleton() {
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {Array.from({ length: 8 }).map((_, i) => (
        <div key={i} className="rounded-2xl border border-border/70 bg-card p-4">
          <SkeletonText className="mb-3 h-3 w-24" />
          <SkeletonText className="mb-2 h-8 w-20" />
          <SkeletonText className="h-3 w-full" />
        </div>
      ))}
    </div>
  )
}

type CrmMetricsGridProps = {
  stats: CrmCustomerStats | undefined
  loading?: boolean
}

export function CrmMetricsGrid({ stats, loading }: CrmMetricsGridProps) {
  if (loading || !stats) return <CrmMetricsSkeleton />

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {METRICS.map((metric, i) => (
          <CrmMetricCard key={metric.key} metric={metric} stats={stats} themeIndex={i} animate />
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border border-[#E8EAED]/80 bg-[#FAFBFC]/90 px-4 py-2.5 text-xs text-[#525866] dark:border-border dark:bg-muted/20 dark:text-muted-foreground">
        <span>
          <strong className="font-semibold text-foreground">{formatCount(stats.clientsWithReturns)}</strong> clients
          avec retours
        </span>
        <span aria-hidden>·</span>
        <span>
          Taux blacklist :{' '}
          <strong className="font-semibold text-foreground">
            {stats.total > 0 ? formatPct((stats.blacklisted / stats.total) * 100) : '0 %'}
          </strong>
        </span>
        <span aria-hidden>·</span>
        <span>
          Part risqués :{' '}
          <strong className="font-semibold text-foreground">
            {stats.total > 0 ? formatPct((stats.risky / stats.total) * 100) : '0 %'}
          </strong>
        </span>
      </div>
    </div>
  )
}
