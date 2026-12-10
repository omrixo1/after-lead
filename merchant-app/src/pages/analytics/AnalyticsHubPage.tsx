import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'
import { LoadingCrossfade } from '@afterlead/ui'

import { useAuth } from '@/auth/auth-context'
import {
  AnalyticsChartCard,
  AnalyticsEmpty,
  AnalyticsPageHeader,
  MetricCard,
  ReportTable,
  useAnalyticsUrlFilters,
  type MetricSparkPoint,
  type ReportColumn,
} from '@/components/analytics'
import { ChartLine, type ChartSeriesDef } from '@/components/charts'
import { AnalyticsHubSkeleton } from '@/components/skeletons/page-skeletons'
import { fetchAnalyticsHub, type AnalyticsHub } from '@/lib/analytics-api'
import { useI18n } from '@/lib/i18n'
import { REPORT_PAGE_MAX_W } from '@/lib/page-layout'
import { queryKeys } from '@/lib/query-keys'
import { useMyAccess } from '@/lib/use-my-access'
import { useQueryScope } from '@/lib/use-query-scope'
import { cn } from '@/lib/utils'
import { formatCount, formatPct } from '@/pages/analytics/analytics-format'
import { formatMoneyTnCompact } from '@/pages/home/home-format'

type ProductRow = AnalyticsHub['topProducts'][number]
type AgentRow = AnalyticsHub['agents'][number]

function sparkFromSeries(
  series: AnalyticsHub['series'] | undefined,
  compare: AnalyticsHub['compareSeries'] | undefined,
  key: keyof AnalyticsHub['series'][number],
): MetricSparkPoint[] {
  if (!series?.length) return []
  return series.map((p, i) => ({
    day: p.day,
    value: typeof p[key] === 'number' ? (p[key] as number) : null,
    compare: compare?.[i] && typeof compare[i]![key] === 'number' ? (compare[i]![key] as number) : null,
  }))
}

function rateSpark(
  series: AnalyticsHub['series'] | undefined,
  compare: AnalyticsHub['compareSeries'] | undefined,
  numKey: 'confirmed' | 'delivered',
  denKey: 'orders' | 'confirmed',
): MetricSparkPoint[] {
  if (!series?.length) return []
  return series.map((p, i) => {
    const den = Number(p[denKey] ?? 0)
    const num = Number(p[numKey] ?? 0)
    const c = compare?.[i]
    const cDen = c ? Number(c[denKey] ?? 0) : 0
    const cNum = c ? Number(c[numKey] ?? 0) : 0
    return {
      day: p.day,
      value: den ? Math.round((num / den) * 1000) / 10 : null,
      compare: cDen ? Math.round((cNum / cDen) * 1000) / 10 : null,
    }
  })
}

/** Analytique › Vue d’ensemble — Shopify-style dashboard (not a menu). */
export function AnalyticsHubPage({ embedded = false }: { embedded?: boolean } = {}) {
  const { t } = useI18n()
  const { token } = useAuth()
  const scope = useQueryScope()
  const { loaded, can } = useMyAccess(token)
  const canReports = can('analytics.view')
  const { filters, setFilters } = useAnalyticsUrlFilters()

  const hubQ = useQuery({
    queryKey: scope
      ? [
          ...queryKeys.reports.hub(scope, 'analytics'),
          filters.preset,
          filters.from ?? '',
          filters.to ?? '',
          filters.compare,
          filters.boutiqueId ?? 'all',
        ]
      : ['reports', 'hub', 'disabled'],
    queryFn: () =>
      fetchAnalyticsHub(token!, {
        preset: filters.preset,
        from: filters.from,
        to: filters.to,
        dateBase: filters.dateBase,
        boutiqueId: filters.boutiqueId,
        compare: filters.compare,
      }),
    enabled: Boolean(token && scope && loaded && canReports),
    staleTime: 60_000,
    placeholderData: keepPreviousData,
  })

  const data = hubQ.data
  const loading = hubQ.isPending && !data
  const showCompare = filters.compare !== 'none'

  const metrics = useMemo(() => {
    if (!data) return []
    const k = data.kpis
    const rates = data.rates
    const calls = data.calls?.total ?? 0
    const agentN = data.agents?.length ?? 0
    const callsPerAgent = agentN ? Math.round((calls / agentN) * 10) / 10 : null
    const series = data.series
    const compareSeries = showCompare ? data.compareSeries : undefined

    return [
      {
        key: 'orders',
        title: t('analyticsOverview.metric.orders'),
        definition: t('analyticsOverview.metric.orders.def'),
        value: k.orders?.value ?? null,
        display: k.orders?.value == null ? null : formatCount(k.orders.value),
        delta: showCompare ? k.orders?.delta : null,
        series: sparkFromSeries(series, compareSeries, 'orders'),
        href: '/app/analytics?tab=commandes',
      },
      {
        key: 'confirmationRate',
        title: t('analyticsOverview.metric.confirmationRate'),
        definition: t('analyticsOverview.metric.confirmationRate.def'),
        value: rates.confirmation?.value,
        display: rates.confirmation?.value == null ? null : formatPct(rates.confirmation.value),
        delta: null,
        series: rateSpark(series, compareSeries, 'confirmed', 'orders'),
        href: '/app/analytics?tab=confirmations',
      },
      {
        key: 'revenue',
        title: t('analyticsOverview.metric.revenue'),
        definition: t('analyticsOverview.metric.revenue.def'),
        value: k.revenue?.value ?? null,
        display: k.revenue?.value == null ? null : formatMoneyTnCompact(k.revenue.value),
        delta: showCompare ? k.revenue?.delta : null,
        series: sparkFromSeries(series, compareSeries, 'revenue'),
        href: '/app/analytics?tab=livraison',
      },
      {
        key: 'deliveryRate',
        title: t('analyticsOverview.metric.deliveryRate'),
        definition: t('analyticsOverview.metric.deliveryRate.def'),
        value: rates.delivery?.value,
        display: rates.delivery?.value == null ? null : formatPct(rates.delivery.value),
        delta: null,
        series: rateSpark(series, compareSeries, 'delivered', 'confirmed'),
        href: '/app/analytics?tab=livraison',
      },
      {
        key: 'avgBasket',
        title: t('analyticsOverview.metric.avgBasket'),
        definition: t('analyticsOverview.metric.avgBasket.def'),
        value: k.avgBasket?.value ?? null,
        display: k.avgBasket?.value == null ? null : formatMoneyTnCompact(k.avgBasket.value),
        delta: showCompare ? k.avgBasket?.delta : null,
        series: [],
        href: '/app/analytics?tab=produits',
      },
      {
        key: 'confirmToShip',
        title: t('analyticsOverview.metric.confirmToShip'),
        definition: t('analyticsOverview.metric.confirmToShip.def'),
        value: data.confirmToShipHours,
        display:
          data.confirmToShipHours == null
            ? null
            : t('analyticsOverview.hours', { n: data.confirmToShipHours }),
        delta: null,
        series: [],
        href: '/app/analytics?tab=entrepot',
      },
      {
        key: 'parcels',
        title: t('analyticsOverview.metric.parcels'),
        definition: t('analyticsOverview.metric.parcels.def'),
        value: data.prep?.parcels ?? null,
        display: data.prep ? formatCount(data.prep.parcels) : null,
        delta: null,
        series: [],
        href: '/app/analytics?tab=preparation',
      },
      {
        key: 'prepGap',
        title: t('analyticsOverview.metric.prepGap'),
        definition: t('analyticsOverview.metric.prepGap.def'),
        value: data.prep?.gap ?? null,
        display: data.prep
          ? data.prep.gapPct != null
            ? `${formatCount(data.prep.gap)} (${formatPct(data.prep.gapPct)})`
            : formatCount(data.prep.gap)
          : null,
        delta: null,
        deltaInvert: true,
        series: [],
        href: '/app/analytics?tab=preparation',
      },
      {
        key: 'callsPerAgent',
        title: t('analyticsOverview.metric.callsPerAgent'),
        definition: t('analyticsOverview.metric.callsPerAgent.def'),
        value: callsPerAgent,
        display: callsPerAgent == null ? null : formatCount(callsPerAgent),
        delta: null,
        series: [],
        href: '/app/analytics?tab=agents',
      },
    ] as const
  }, [data, showCompare, t])

  const salesSeries: ChartSeriesDef[] = useMemo(
    () => [
      { key: 'orders', label: t('analyticsOverview.sales.orders'), color: 'var(--chart-blue)' },
      {
        key: 'revenue',
        label: t('analyticsOverview.sales.revenue'),
        color: 'var(--chart-green)',
      },
      ...(showCompare && data?.compareSeries?.length
        ? ([
            {
              key: 'ordersCompare',
              label: t('analyticsUi.compare.previous'),
              color: 'var(--chart-compare)',
              comparison: true,
            },
          ] as ChartSeriesDef[])
        : []),
    ],
    [t, showCompare, data?.compareSeries?.length],
  )

  const salesData = useMemo(() => {
    if (!data?.series?.length) return []
    return data.series.map((p, i) => ({
      day: p.day,
      orders: p.orders,
      revenue: p.revenue,
      ordersCompare: data.compareSeries?.[i]?.orders ?? null,
    }))
  }, [data])

  const productCols: Array<ReportColumn<ProductRow>> = useMemo(
    () => [
      {
        id: 'title',
        header: t('analyticsOverview.col.product'),
        cell: (r) => r.title || r.sku || '—',
        sortValue: (r) => r.title || r.sku || '',
      },
      {
        id: 'qty',
        header: t('analyticsOverview.col.qty'),
        align: 'end',
        cell: (r) => formatCount(r.qty),
        sortValue: (r) => r.qty,
      },
      {
        id: 'revenue',
        header: t('analyticsOverview.col.revenue'),
        align: 'end',
        primary: true,
        cell: (r) => formatMoneyTnCompact(r.revenue),
        sortValue: (r) => r.revenue,
      },
    ],
    [t],
  )

  const agentCols: Array<ReportColumn<AgentRow>> = useMemo(
    () => [
      {
        id: 'name',
        header: t('analyticsOverview.col.agent'),
        cell: (r) => r.name || '—',
        sortValue: (r) => r.name || '',
      },
      {
        id: 'calls',
        header: t('analyticsOverview.col.calls'),
        align: 'end',
        cell: (r) => formatCount(r.calls),
        sortValue: (r) => r.calls,
      },
      {
        id: 'confirmed',
        header: t('analyticsOverview.col.confirmed'),
        align: 'end',
        cell: (r) => formatCount(r.confirmed),
        sortValue: (r) => r.confirmed,
      },
      {
        id: 'rate',
        header: t('analyticsOverview.col.rate'),
        align: 'end',
        primary: true,
        cell: (r) => {
          const rate = r.calls ? Math.round((r.confirmed / r.calls) * 1000) / 10 : null
          return rate == null ? '—' : formatPct(rate)
        },
        sortValue: (r) => (r.calls ? r.confirmed / r.calls : null),
      },
    ],
    [t],
  )

  const exportCsv = () => {
    if (!data) return
    const lines = [
      ['metric', 'value'].join(','),
      ...metrics.map((m) => [JSON.stringify(m.title), JSON.stringify(m.display ?? '')].join(',')),
    ]
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `analytics-overview-${filters.preset}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const shops = data?.filtersData?.shops ?? []
  const empty = Boolean(
    data &&
      !(data.kpis?.orders?.value > 0) &&
      !(data.series?.some((p) => p.orders > 0 || p.revenue > 0)) &&
      !(data.topProducts?.length) &&
      !(data.agents?.length),
  )

  const body = (
    <div className={cn('mx-auto flex flex-col gap-4', REPORT_PAGE_MAX_W, !embedded && 'p-4 md:p-6')}>
      <AnalyticsPageHeader
        title={t('analyticsHub.title')}
        filters={filters}
        onChange={setFilters}
        shops={shops}
        onExport={data ? exportCsv : undefined}
        trailing={
          data?.timingMs != null ? (
            <span className="text-body-xs tabular-nums text-content-secondary">
              {t('analyticsUi.timing', { ms: data.timingMs })}
            </span>
          ) : null
        }
      />

      <LoadingCrossfade loading={loading || !loaded} skeleton={<AnalyticsHubSkeleton />}>
        {!canReports ? (
          <p className="text-body-md py-12 text-center text-content-secondary">{t('analyticsHub.empty')}</p>
        ) : hubQ.isError ? (
          <AnalyticsEmpty title={t('analyticsHub.empty')} hint={String((hubQ.error as Error)?.message ?? '')} />
        ) : empty ? (
          <AnalyticsEmpty />
        ) : (
          <div className="flex flex-col gap-4">
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {metrics.map((m) => (
                <MetricCard
                  key={m.key}
                  title={m.title}
                  definition={m.definition}
                  value={m.display}
                  delta={'delta' in m ? m.delta : null}
                  deltaInvert={'deltaInvert' in m ? Boolean(m.deltaInvert) : false}
                  series={[...m.series]}
                  href={m.href}
                  loading={false}
                />
              ))}
            </div>

            <AnalyticsChartCard
              title={t('analyticsOverview.salesTitle')}
              series={salesSeries}
              data={salesData}
              empty={!salesData.length}
              exportName="analytics-overview-sales"
              height={280}
            >
              {({ hiddenKeys }) => (
                <ChartLine data={salesData} series={salesSeries} hiddenKeys={hiddenKeys} height={280} />
              )}
            </AnalyticsChartCard>

            <div className="grid gap-3 lg:grid-cols-2">
              <div className="flex flex-col gap-2">
                <h2 className="text-label px-1 text-content">{t('analyticsOverview.topProducts')}</h2>
                <ReportTable
                  rows={(data?.topProducts ?? []).slice(0, 20)}
                  columns={productCols}
                  rowKey={(r) => `${r.sku ?? r.title}-${r.qty}`}
                  pageSize={10}
                  aria-label={t('analyticsOverview.topProducts')}
                />
              </div>
              <div className="flex flex-col gap-2">
                <h2 className="text-label px-1 text-content">{t('analyticsOverview.topAgents')}</h2>
                <ReportTable
                  rows={[...(data?.agents ?? [])]
                    .sort((a, b) => b.confirmed - a.confirmed)
                    .slice(0, 20)}
                  columns={agentCols}
                  rowKey={(r) => r.userId}
                  pageSize={10}
                  aria-label={t('analyticsOverview.topAgents')}
                />
              </div>
            </div>
          </div>
        )}
      </LoadingCrossfade>
    </div>
  )

  if (embedded) return body

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-auto">{body}</div>
    </div>
  )
}
