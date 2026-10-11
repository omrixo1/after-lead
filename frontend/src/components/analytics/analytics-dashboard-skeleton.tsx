import { KPI_ROW_THEMES, type KpiRowTheme } from '@/components/analytics/analytics-dashboard-shared'
import { KpiMetricSparklineSkeleton } from '@/components/analytics/kpi-metric-sparkline-area'
import { academyCard } from '@/lib/academy-ui'
import { cn } from '@/lib/utils'
import { Skeleton } from '@/components/ui/Skeleton'

const VALUE_WIDTHS = ['w-[4.5rem]', 'w-[5.5rem]', 'w-[3.5rem]', 'w-[4rem]'] as const

function KpiSpreadsheetCardSkeleton({
  rowTheme,
  valueWidth = 'w-[4.5rem]',
  showInsight = false,
}: {
  rowTheme: KpiRowTheme
  valueWidth?: string
  showInsight?: boolean
}) {
  return (
    <article
      aria-hidden
      className={cn(
        'relative flex flex-col rounded-2xl border p-4',
        rowTheme.card,
      )}
    >
      <div className="relative z-[1] flex flex-col">
        <div className="flex items-start justify-between gap-2">
          <Skeleton className="h-2.5 w-[4.5rem] rounded-sm opacity-60" />
          <div className="flex shrink-0 items-start gap-2">
            <div className="w-[4.75rem] pt-0.5">
              <KpiMetricSparklineSkeleton />
            </div>
            <Skeleton className={cn('size-8 shrink-0 rounded-lg opacity-50', rowTheme.iconWrap)} />
          </div>
        </div>
      <Skeleton className={cn('mt-3 h-7 rounded-md', valueWidth)} />
      <div className="mt-2 flex items-center gap-1.5">
        <Skeleton className="size-3.5 shrink-0 rounded-full" />
        <Skeleton className="h-3 w-28 rounded-sm" />
      </div>
      {showInsight ? <Skeleton className="mt-1.5 h-2.5 w-16 rounded-sm opacity-80" /> : null}
      </div>
    </article>
  )
}

export function MetricsSpreadsheetGridSkeleton() {
  return (
    <div className="space-y-3 md:space-y-4" aria-busy="true" aria-label="Chargement des métriques">
      {[0, 1, 2, 3].map((rowIndex) => {
        const rowTheme = KPI_ROW_THEMES[rowIndex]!
        return (
          <div key={rowIndex} className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4">
            {Array.from({ length: 4 }, (_, col) => (
              <KpiSpreadsheetCardSkeleton
                key={col}
                rowTheme={rowTheme}
                valueWidth={VALUE_WIDTHS[col % VALUE_WIDTHS.length]}
                showInsight={rowIndex === 1 && col === 3}
              />
            ))}
          </div>
        )
      })}
    </div>
  )
}

export function AnalyticsPanelSkeleton({
  accentClass,
  lineCount = 6,
  variant = 'list',
}: {
  accentClass: string
  lineCount?: number
  variant?: 'list' | 'chart' | 'metrics'
}) {
  return (
    <article
      aria-hidden
      className={cn(
        academyCard,
        'overflow-hidden p-0 ring-1 ring-black/[0.03] dark:ring-white/[0.06]',
      )}
    >
      <div className={cn('h-1 w-full', accentClass)} />
      <div className="px-5 py-5 sm:px-6 sm:py-6">
        <Skeleton className="h-4 w-36 rounded-md" />
        <Skeleton className="mt-1.5 h-3 w-52 max-w-full rounded-md opacity-70" />

        {variant === 'list' ? (
          <ul className="mt-5 space-y-3">
            {Array.from({ length: lineCount }, (_, i) => (
              <li key={i} className="flex items-center justify-between gap-4">
                <Skeleton className="h-3.5 w-24 rounded-sm" />
                <Skeleton className={cn('h-3.5 rounded-sm', i === lineCount - 1 ? 'w-20' : 'w-16')} />
              </li>
            ))}
          </ul>
        ) : null}

        {variant === 'chart' ? (
          <div className="mt-4 flex flex-col items-center">
            <Skeleton className="size-[180px] rounded-full" />
            <div className="mt-4 flex flex-wrap justify-center gap-3">
              {Array.from({ length: 4 }, (_, i) => (
                <Skeleton key={i} className="h-3 w-16 rounded-full" />
              ))}
            </div>
          </div>
        ) : null}

        {variant === 'metrics' ? (
          <div className="mt-4 space-y-6">
            <div className="grid gap-2 sm:grid-cols-2">
              <div>
                <Skeleton className="h-3 w-16 rounded-sm" />
                <Skeleton className="mt-1 h-8 w-20 rounded-md" />
              </div>
              <div>
                <Skeleton className="h-3 w-20 rounded-sm" />
                <Skeleton className="mt-1 h-8 w-20 rounded-md" />
              </div>
            </div>
            <Skeleton className="h-3 w-full rounded-full" />
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Skeleton className="h-3 w-24 rounded-sm" />
                <Skeleton className="mt-1 h-5 w-16 rounded-md" />
              </div>
              <div>
                <Skeleton className="h-3 w-24 rounded-sm" />
                <Skeleton className="mt-1 h-5 w-16 rounded-md" />
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </article>
  )
}

export function FulfillmentBreakdownSkeleton() {
  return (
    <section className="space-y-3" aria-busy="true" aria-label="Chargement fulfillment">
      <div>
        <Skeleton className="h-4 w-56 rounded-md" />
        <Skeleton className="mt-1.5 h-3 w-72 max-w-full rounded-md opacity-70" />
      </div>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-52 rounded-2xl" />
        ))}
      </div>
    </section>
  )
}

export function AnalyticsDashboardBodySkeleton() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Chargement du dashboard analytics">
      <MetricsSpreadsheetGridSkeleton />

      <section className="grid gap-6 lg:grid-cols-2">
        <AnalyticsPanelSkeleton
          accentClass="bg-[color-mix(in_srgb,var(--brand-green)_35%,white)]"
          lineCount={7}
          variant="list"
        />
        <AnalyticsPanelSkeleton
          accentClass="bg-[color-mix(in_srgb,var(--brand-navy)_28%,white)]"
          variant="chart"
        />
      </section>

      <section className="grid gap-6 lg:grid-cols-2">
        <AnalyticsPanelSkeleton
          accentClass="bg-[color-mix(in_srgb,var(--brand-orange)_30%,white)]"
          variant="metrics"
        />
        <AnalyticsPanelSkeleton
          accentClass="bg-[color-mix(in_srgb,var(--brand-orange)_24%,white)]"
          variant="metrics"
        />
      </section>
    </div>
  )
}

/** Skeleton compact pour la zone Pub / Meta dans la toolbar. */
export function AnalyticsToolbarPubSkeleton() {
  return (
    <span
      aria-hidden
      className="inline-flex h-7 items-center gap-1.5 rounded-md border border-[#E2E8F0] bg-background/80 px-2 dark:border-border"
    >
      <Skeleton className="h-3.5 w-14 rounded-sm" />
      <Skeleton className="h-3 w-8 rounded-sm opacity-70" />
    </span>
  )
}
