import { useMemo, useState } from 'react'

import {
  ChartCard,
  ChartGrid,
  ChartLine,
  ChartStackedBar,
  chartStatusColor,
  ORDER_SERIES_STATUS,
  type ChartGroupBy,
  type ChartSeriesDef,
} from '@/components/charts'
import { useI18n } from '@/lib/i18n'

type SeriesPoint = {
  day: string
  confirmed?: number
  pending?: number
  cancelled?: number
  delivered?: number
  revenue?: number
  orders?: number
}

function rangeDaysOf(series: SeriesPoint[]): number {
  if (series.length < 2) return series.length
  const a = new Date(series[0]!.day).getTime()
  const b = new Date(series[series.length - 1]!.day).getTime()
  if (!Number.isFinite(a) || !Number.isFinite(b)) return series.length
  return Math.max(1, Math.round((b - a) / 86_400_000) + 1)
}

/** Shared Accueil-style period charts for Analytics reports that expose `series`. */
export function AnalyticsSeriesCharts({
  series: raw,
  loading,
  error,
  onRetry,
}: {
  series: unknown
  loading?: boolean
  error?: string | null
  onRetry?: () => void
}) {
  const { t, locale } = useI18n()
  const [groupBy, setGroupBy] = useState<ChartGroupBy>('status')
  const series = (Array.isArray(raw) ? raw : []) as SeriesPoint[]
  const rangeDays = rangeDaysOf(series)

  const orderSeriesDefs: ChartSeriesDef[] = useMemo(
    () => [
      {
        key: 'confirmed',
        label: t('home.chart.confirmed'),
        color: chartStatusColor(ORDER_SERIES_STATUS.confirmed),
      },
      {
        key: 'pending',
        label: t('home.chart.pending'),
        color: chartStatusColor(ORDER_SERIES_STATUS.pending),
      },
      {
        key: 'cancelled',
        label: t('home.chart.cancelled'),
        color: chartStatusColor(ORDER_SERIES_STATUS.cancelled),
      },
      {
        key: 'delivered',
        label: t('home.chart.delivered'),
        color: chartStatusColor(ORDER_SERIES_STATUS.delivered),
      },
    ],
    [t],
  )

  const revenueSeriesDefs: ChartSeriesDef[] = useMemo(
    () => [
      {
        key: 'revenue',
        label: t('analytics.chart.revenue'),
        color: chartStatusColor('DELIVERED'),
      },
    ],
    [t],
  )

  if (!loading && series.length === 0) return null

  const byStatus = groupBy === 'status'
  const ordersFlat = series.map((d) => ({
    day: d.day,
    orders:
      Number(d.orders ?? 0) ||
      Number(d.confirmed ?? 0) +
        Number(d.pending ?? 0) +
        Number(d.cancelled ?? 0) +
        Number(d.delivered ?? 0),
  }))
  const ordersFlatSeries: ChartSeriesDef[] = [
    { key: 'orders', label: t('analytics.chart.orders'), color: 'var(--chart-blue)' },
  ]

  return (
    <ChartGrid>
      <ChartCard
        title={t('home.chart.ordersTitle')}
        series={byStatus ? orderSeriesDefs : ordersFlatSeries}
        data={(byStatus ? series : ordersFlat) as unknown as Array<Record<string, unknown>>}
        loading={loading}
        error={error}
        onRetry={onRetry}
        groupBy={groupBy}
        groupByOptions={['status', 'none']}
        onGroupByChange={setGroupBy}
        exportName="analytics-orders"
      >
        {({ hiddenKeys }) =>
          byStatus ? (
            <ChartStackedBar
              data={series as unknown as Array<Record<string, unknown>>}
              series={orderSeriesDefs}
              locale={locale}
              rangeDays={rangeDays}
              hiddenKeys={hiddenKeys}
            />
          ) : (
            <ChartLine
              data={ordersFlat}
              series={ordersFlatSeries}
              locale={locale}
              rangeDays={rangeDays}
              hiddenKeys={hiddenKeys}
            />
          )
        }
      </ChartCard>

      <ChartCard
        title={t('home.chart.revenueTitle')}
        series={revenueSeriesDefs}
        data={series as unknown as Array<Record<string, unknown>>}
        money
        loading={loading}
        error={error}
        onRetry={onRetry}
        emptyMessage={t('home.chart.revenueEmpty')}
        exportName="analytics-revenue"
      >
        {({ hiddenKeys }) => (
          <ChartLine
            data={series as unknown as Array<Record<string, unknown>>}
            series={revenueSeriesDefs}
            money
            locale={locale}
            rangeDays={rangeDays}
            hiddenKeys={hiddenKeys}
          />
        )}
      </ChartCard>
    </ChartGrid>
  )
}
