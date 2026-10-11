import type { LucideIcon } from 'lucide-react'
import { Bookmark, CircleDollarSign, ShoppingCart } from 'lucide-react'

import {
  MiniOrangeSparkline,
  MiniRevenueDualBars,
  MiniTealBars,
} from '@/components/charts/MiniKpiCharts'
import {
  academyCard,
  academyPill,
  academyTrendDown,
  academyTrendUp,
} from '@/lib/academy-ui'
import { cn } from '@/lib/utils'
import {
  academyDashboardKpis,
  kpiRevenueDualBars,
  kpiSessionsOrangeLine,
  kpiSingleTealBars,
  type AcademyKpi,
} from '@/lib/placeholder-data'

const icons: Record<'cart' | 'dollar' | 'bookmark', LucideIcon> = {
  cart: ShoppingCart,
  dollar: CircleDollarSign,
  bookmark: Bookmark,
}

/** Carrés ~40×40 px, fond teinté façon capture */
const iconSurface: Record<'cart' | 'dollar' | 'bookmark', string> = {
  cart: 'bg-[#26A69A]/12 text-[#26A69A]',
  dollar: 'bg-[#FF7043]/12 text-[#FF7043]',
  bookmark: 'bg-[#42A5F5]/12 text-[#42A5F5]',
}

function Trend({ kpi }: { kpi: AcademyKpi }) {
  if (!kpi.trend) return null
  const neg = kpi.trendNegative
  return (
    <span
      className={cn(
        'text-sm font-semibold tabular-nums',
        neg ? academyTrendDown : academyTrendUp,
      )}
    >
      {kpi.trend}
    </span>
  )
}

const kpiCardClass = cn(
  academyCard,
  'flex min-h-[176px] flex-col gap-3 p-3',
)

export function AcademyKpiRow() {
  return (
    <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
      {academyDashboardKpis.map((kpi) => {
        if (kpi.layout === 'dual-bar') {
          return (
            <article key={kpi.id} className={cn(kpiCardClass, 'justify-between')}>
              <p className="text-xs font-medium text-[#6B7280] dark:text-muted-foreground">
                {kpi.label}
              </p>
              <div className="flex items-baseline justify-between gap-2">
                <p className="text-2xl font-bold tracking-tight text-[#1F2937] dark:text-foreground">
                  {kpi.value}
                </p>
                <Trend kpi={kpi} />
              </div>
              <MiniRevenueDualBars data={kpiRevenueDualBars} />
              {kpi.hint ? (
                <p className="text-xs text-[#6B7280] dark:text-muted-foreground">{kpi.hint}</p>
              ) : null}
            </article>
          )
        }

        if (kpi.layout === 'single-bar') {
          return (
            <article key={kpi.id} className={cn(kpiCardClass, 'justify-between')}>
              <p className="text-xs font-medium text-[#6B7280] dark:text-muted-foreground">
                {kpi.label}
              </p>
              <div className="flex items-baseline justify-between gap-2">
                <p className="text-2xl font-bold tracking-tight text-[#1F2937] dark:text-foreground">
                  {kpi.value}
                </p>
                <Trend kpi={kpi} />
              </div>
              <MiniTealBars data={kpiSingleTealBars} />
              {kpi.hint ? (
                <p className="text-xs text-[#6B7280] dark:text-muted-foreground">{kpi.hint}</p>
              ) : null}
            </article>
          )
        }

        if (kpi.layout === 'line-hero') {
          return (
            <article key={kpi.id} className={cn(kpiCardClass, 'justify-between gap-2')}>
              <p className="text-xs font-medium text-[#6B7280] dark:text-muted-foreground">
                {kpi.label}
              </p>
              <MiniOrangeSparkline data={kpiSessionsOrangeLine} />
              <div className="flex items-end justify-between gap-2 pt-1">
                <p className="text-2xl font-bold tracking-tight text-[#1F2937] dark:text-foreground">
                  {kpi.hero}
                </p>
                <Trend kpi={kpi} />
              </div>
              {kpi.hint ? (
                <p className="text-xs text-[#6B7280] dark:text-muted-foreground">{kpi.hint}</p>
              ) : null}
            </article>
          )
        }

        if (kpi.layout === 'stat-icon' && kpi.statIcon) {
          const Icon = icons[kpi.statIcon]
          return (
            <article key={kpi.id} className={cn(kpiCardClass, 'justify-between gap-4')}>
              <div className="flex items-start justify-between gap-2">
                <div
                  className={cn(
                    'flex h-10 w-10 shrink-0 items-center justify-center rounded-lg',
                    iconSurface[kpi.statIcon],
                  )}
                >
                  <Icon className="size-5" aria-hidden />
                </div>
                <Trend kpi={kpi} />
              </div>
              <div>
                <p className="text-xs font-medium text-[#6B7280] dark:text-muted-foreground">
                  {kpi.label}
                </p>
                <p className="mt-1 text-2xl font-bold tracking-tight text-[#1F2937] dark:text-foreground">
                  {kpi.value}
                </p>
              </div>
              {kpi.pill ? (
                <span className={academyPill}>{kpi.pill}</span>
              ) : null}
            </article>
          )
        }

        return null
      })}
    </div>
  )
}
