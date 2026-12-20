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
import { AnalyticsSegmented } from '@/components/analytics'
import { useI18n } from '@/lib/i18n'

type SeriesPoint = {
  day: string
  confirmed?: number
  pending?: number
  awaitingStock?: number
  cancelled?: number
  delivered?: number
  revenue?: number
  ordersAmount?: number
  orders?: number
}

type RevenueMode = 'delivered' | 'all'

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
  /** Show CA line with « livrées / toutes » toggle (Commandes). */
  revenueToggle = false,
}: {
  series: unknown
  loading?: boolean
  error?: string | null
  onRetry?: () => void
  revenueToggle?: boolean
}) {
  const { t, locale } = useI18n()
  const [groupBy, setGroupBy] = useState<ChartGroupBy>('status')
  const [revenueMode, setRevenueMode] = useState<RevenueMode>('all')
  const series = (Array.isArray(raw) ? raw : []) as SeriesPoint[]
  const rangeDays = rangeDaysOf(series)

  const orderSeriesDefs: ChartSeriesDef[] = useMemo(
    () =>
      (['confirmed', 'delivered', 'pending', 'awaitingStock', 'cancelled'] as const).map((key) => ({
        key,
        label: t(
          key === 'confirmed'
            ? 'home.chart.confirmed'
            : key === 'delivered'
              ? 'home.chart.delivered'
              : key === 'pending'
                ? 'home.chart.pending'
                : key === 'awaitingStock'
                  ? 'home.chart.awaitingStock'
                  : 'home.chart.cancelled',
        ),
        color: chartStatusColor(ORDER_SERIES_STATUS[key]),
      })),
    [t],
  )

  const caKey = revenueMode === 'delivered' ? 'revenue' : 'ordersAmount'
  const revenueSeriesDefs: ChartSeriesDef[] = useMemo(
    () => [
      {
        key: caKey,
        label:
          revenueMode === 'delivered'
            ? t('analytics.chart.revenueDelivered')
            : t('analytics.chart.revenueAll'),
        color: 'var(--chart-green)',
      },
    ],
    [t, caKey, revenueMode],
  )

  const revenueData = useMemo(
    () =>
      series.map((d) => ({
        day: d.day,
        revenue: Number(d.revenue ?? 0),
        ordersAmount: Number(d.ordersAmount ?? 0),
      })),
    [series],
  )

  if (!loading && series.length === 0) {
    return (
      <p className="text-body-md text-content-secondary">{t('analyticsUi.empty.period')}</p>
    )
  }

  const byStatus = groupBy === 'status'
  const ordersFlat = series.map((d) => ({
    day: d.day,
    orders:
      Number(d.orders ?? 0) ||
      Number(d.confirmed ?? 0) +
        Number(d.pending ?? 0) +
        Number(d.awaitingStock ?? 0) +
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
        emptyMessage={t('analyticsUi.empty.period')}
        exportName="analytics-orders"
      >
        {({ hiddenKeys, plotWidth }) =>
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
              hiddenKeys={hiddenKeys} plotWidth={plotWidth}
              lightTooltip
            />
          )
        }
      </ChartCard>

      <ChartCard
        title={t('home.chart.revenueTitle')}
        series={revenueSeriesDefs}
        data={revenueData as unknown as Array<Record<string, unknown>>}
        money
        loading={loading}
        error={error}
        onRetry={onRetry}
        emptyMessage={t('analyticsUi.empty.period')}
        exportName="analytics-revenue"
        toolbar={
          revenueToggle ? (
            <AnalyticsSegmented
              value={revenueMode}
              onChange={setRevenueMode}
              aria-label={t('home.chart.revenueTitle')}
              options={[
                { id: 'all' as const, label: t('analytics.chart.revenueAll') },
                { id: 'delivered' as const, label: t('analytics.chart.revenueDelivered') },
              ]}
            />
          ) : undefined
        }
        subtitle={
          revenueToggle
            ? undefined
            : t('home.chart.revenueSubtitle')
        }
      >
        {({ hiddenKeys, plotWidth }) => (
          <ChartLine
            data={revenueData as unknown as Array<Record<string, unknown>>}
            series={revenueSeriesDefs}
            money
            locale={locale}
            rangeDays={rangeDays}
            hiddenKeys={hiddenKeys} plotWidth={plotWidth}
            lightTooltip
          />
        )}
      </ChartCard>
    </ChartGrid>
  )
}
