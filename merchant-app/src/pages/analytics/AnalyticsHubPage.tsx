import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { LoadingCrossfade } from '@afterlead/ui'

import { useAuth } from '@/auth/auth-context'
import {
  AnalyticsChartCard,
  AnalyticsEmpty,
  MetricCard,
  useAnalyticsUrlFilters,
  type AnalyticsUrlFilters,
  type MetricSparkPoint,
} from '@/components/analytics'
import { AnalyticsSegmented } from '@/components/analytics/AnalyticsSegmented'
import { ChartLine, type ChartSeriesDef } from '@/components/charts'
import { AnalyticsHubSkeleton } from '@/components/skeletons/page-skeletons'
import {
  IndexTable as DataTable,
  DataTableIdentity,
  DataTableMoney,
  LinkButton,
  type DataTableColumn,
} from '@afterlead/ui'
import { fetchAnalyticsHub, type AnalyticsHub } from '@/lib/analytics-api'
import {
  formatCount,
  formatDurationHours,
  formatMoneyKpi,
  formatPct,
} from '@/lib/analytics-format-kpi'
import { useI18n } from '@/lib/i18n'
import { CARD_AUTO_GRID, PAGE_SCROLL_PAD } from '@/lib/page-layout'
import { queryKeys } from '@/lib/query-keys'
import { useMyAccess } from '@/lib/use-my-access'
import { useQueryScope } from '@/lib/use-query-scope'
import { cn } from '@/lib/utils'

type ProductRow = AnalyticsHub['topProducts'][number]
type AgentRow = AnalyticsHub['agents'][number]
type SalesMode = 'orders' | 'revenue'

function alignSpark(
  days: string[],
  values: Map<string, number | null>,
  compareByIndex?: Array<number | null>,
): MetricSparkPoint[] {
  return days.map((day, i) => ({
    day,
    value: values.has(day) ? (values.get(day) ?? null) : 0,
    compare: compareByIndex?.[i] ?? null,
  }))
}

function mapSeries(
  points: Array<{ day: string; value: number | null }> | undefined,
): Map<string, number | null> {
  const m = new Map<string, number | null>()
  for (const p of points ?? []) m.set(p.day, p.value)
  return m
}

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
  numKey: 'confirmed' | 'confirmedForRate' | 'delivered',
  denKey: 'orders' | 'confirmed' | 'treated',
): MetricSparkPoint[] {
  if (!series?.length) return []
  return series.map((p, i) => {
    const den = Number(p[denKey] ?? 0)
    const num = Number((p as Record<string, unknown>)[numKey] ?? (numKey === 'confirmedForRate' ? p.confirmed : 0) ?? 0)
    const c = compare?.[i]
    const cDen = c ? Number(c[denKey] ?? 0) : 0
    const cNum = c ? Number((c as Record<string, unknown>)[numKey] ?? (numKey === 'confirmedForRate' ? c.confirmed : 0) ?? 0) : 0
    return {
      day: p.day,
      value: den ? Math.round((num / den) * 1000) / 10 : null,
      compare: cDen ? Math.round((cNum / cDen) * 1000) / 10 : null,
    }
  })
}

function basketSpark(
  series: AnalyticsHub['series'] | undefined,
  compare: AnalyticsHub['compareSeries'] | undefined,
): MetricSparkPoint[] {
  if (!series?.length) return []
  return series.map((p, i) => {
    const orders = Number(p.orders ?? 0)
    const amount = Number(p.ordersAmount ?? 0)
    const c = compare?.[i]
    const cOrders = c ? Number(c.orders ?? 0) : 0
    const cAmount = c ? Number(c.ordersAmount ?? 0) : 0
    // Same definition as KPI avgBasket (ordersAmount ÷ real orders). No denominator → gap.
    return {
      day: p.day,
      value: orders > 0 ? Math.round((amount / orders) * 1000) / 1000 : null,
      compare: cOrders > 0 ? Math.round((cAmount / cOrders) * 1000) / 1000 : null,
    }
  })
}

/** Analytique › Vue d’ensemble — Shopify-style dashboard (embedded under workspace chrome). */
export function AnalyticsHubPage({
  embedded: _embedded = false,
  filters: filtersProp,
  registerExport,
}: {
  embedded?: boolean
  filters?: AnalyticsUrlFilters
  registerExport?: (fn: (() => void) | null) => void
} = {}) {
  const { t } = useI18n()
  const { token } = useAuth()
  const scope = useQueryScope()
  const { loaded, can } = useMyAccess(token)
  const canReports = can('analytics.overview')
  const urlFilters = useAnalyticsUrlFilters()
  const filters = filtersProp ?? urlFilters.filters
  const [salesMode, setSalesMode] = useState<SalesMode>('orders')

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
    enabled: Boolean(token && scope && loaded && canReports && filters),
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
    const days = (series ?? []).map((p) => p.day)
    const metricSeries = data.metricSeries

    const parcelsSpark = days.length
      ? alignSpark(days, mapSeries(metricSeries?.parcels))
      : (metricSeries?.parcels ?? []).map((p) => ({ day: p.day, value: p.value, compare: null }))

    const gapSpark = days.length
      ? alignSpark(days, mapSeries(metricSeries?.gap))
      : (metricSeries?.gap ?? []).map((p) => ({ day: p.day, value: p.value, compare: null }))

    const confirmSpark = days.length
      ? alignSpark(days, mapSeries(metricSeries?.confirmToShipHours))
      : (metricSeries?.confirmToShipHours ?? []).map((p) => ({
          day: p.day,
          value: p.value,
          compare: null,
        }))

    const callsMap = mapSeries(metricSeries?.calls)
    const callsSpark = days.length
      ? days.map((day) => {
          const raw = callsMap.has(day) ? Number(callsMap.get(day) ?? 0) : 0
          return {
            day,
            value: agentN ? Math.round((raw / agentN) * 10) / 10 : raw,
            compare: null as number | null,
          }
        })
      : (metricSeries?.calls ?? []).map((p) => ({
          day: p.day,
          value: agentN && p.value != null ? Math.round((p.value / agentN) * 10) / 10 : p.value,
          compare: null as number | null,
        }))

    return [
      {
        key: 'orders',
        title: t('analyticsOverview.metric.orders'),
        definition: t('analyticsOverview.metric.orders.def'),
        value: k.orders?.value ?? null,
        display: k.orders?.value == null ? null : formatCount(k.orders.value),
        delta: showCompare ? k.orders?.delta : null,
        deltaPrevious: showCompare ? k.orders?.previous : null,
        series: sparkFromSeries(series, compareSeries, 'orders'),
        sparkKind: 'bars' as const,
        href: '/app/analytics?tab=commandes',
      },
      {
        key: 'confirmationRate',
        title: t('analyticsOverview.metric.confirmationRate'),
        definition: t('analyticsOverview.metric.confirmationRate.def'),
        value: rates.confirmation?.value,
        display: rates.confirmation?.value == null ? null : formatPct(rates.confirmation.value),
        delta: showCompare ? rates.confirmation?.delta ?? null : null,
        deltaPrevious: showCompare ? rates.confirmation?.previous ?? null : null,
        series: rateSpark(series, compareSeries, 'confirmedForRate', 'treated'),
        sparkKind: 'ratio' as const,
        href: '/app/analytics?tab=confirmations',
      },
      {
        key: 'revenue',
        title: t('analyticsOverview.metric.revenue'),
        definition: t('analyticsOverview.metric.revenue.def'),
        value: k.revenue?.value ?? null,
        display: k.revenue?.value == null ? null : formatMoneyKpi(k.revenue.value),
        delta: showCompare ? k.revenue?.delta : null,
        deltaPrevious: showCompare ? k.revenue?.previous : null,
        series: sparkFromSeries(series, compareSeries, 'revenue'),
        sparkKind: 'line' as const,
        href: '/app/analytics?tab=livraison',
      },
      {
        key: 'deliveryRate',
        title: t('analyticsOverview.metric.deliveryRate'),
        definition: t('analyticsOverview.metric.deliveryRate.def'),
        value: rates.delivery?.value,
        display: rates.delivery?.value == null ? null : formatPct(rates.delivery.value),
        delta: showCompare ? rates.delivery?.delta ?? null : null,
        deltaPrevious: showCompare ? rates.delivery?.previous ?? null : null,
        series: rateSpark(series, compareSeries, 'delivered', 'confirmed'),
        sparkKind: 'ratio' as const,
        href: '/app/analytics?tab=livraison',
      },
      {
        key: 'avgBasket',
        title: t('analyticsOverview.metric.avgBasket'),
        definition: t('analyticsOverview.metric.avgBasket.def'),
        value: k.avgBasket?.value ?? null,
        display: k.avgBasket?.value == null ? null : formatMoneyKpi(k.avgBasket.value),
        delta: showCompare ? k.avgBasket?.delta : null,
        deltaPrevious: showCompare ? k.avgBasket?.previous : null,
        series: basketSpark(series, compareSeries),
        sparkKind: 'line' as const,
        href: '/app/analytics?tab=produits',
      },
      {
        key: 'confirmToShip',
        title: t('analyticsOverview.metric.confirmToShip'),
        definition: t('analyticsOverview.metric.confirmToShip.def'),
        value: data.confirmToShipHours,
        display: formatDurationHours(data.confirmToShipHours),
        delta: null,
        deltaInvert: true,
        series: confirmSpark,
        sparkKind: 'ratio' as const,
        href: '/app/analytics?tab=entrepot',
      },
      {
        key: 'parcels',
        title: t('analyticsOverview.metric.parcels'),
        definition: t('analyticsOverview.metric.parcels.def'),
        value: data.prep?.parcels ?? null,
        display: data.prep ? formatCount(data.prep.parcels) : null,
        delta: null,
        series: parcelsSpark,
        sparkKind: 'bars' as const,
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
        series: gapSpark,
        sparkKind: 'bars' as const,
        href: '/app/analytics?tab=preparation',
      },
      {
        key: 'callsPerAgent',
        title: t('analyticsOverview.metric.callsPerAgent'),
        definition: t('analyticsOverview.metric.callsPerAgent.def'),
        value: callsPerAgent,
        display: callsPerAgent == null ? null : formatCount(callsPerAgent),
        delta: null,
        series: callsSpark,
        sparkKind: 'bars' as const,
        href: '/app/analytics?tab=agents',
      },
    ] as const
  }, [data, showCompare, t])

  const salesSeries: ChartSeriesDef[] = useMemo(() => {
    const primary: ChartSeriesDef =
      salesMode === 'orders'
        ? { key: 'orders', label: t('analyticsUi.sales.orders'), color: 'var(--chart-blue)' }
        : { key: 'revenue', label: t('analyticsUi.sales.revenue'), color: 'var(--chart-green)' }
    const compareKey = salesMode === 'orders' ? 'ordersCompare' : 'revenueCompare'
    return [
      primary,
      ...(showCompare && data?.compareSeries?.length
        ? ([
            {
              key: compareKey,
              label: t('analyticsUi.compare.previous'),
              color: 'var(--chart-compare)',
              comparison: true,
            },
          ] as ChartSeriesDef[])
        : []),
    ]
  }, [t, showCompare, data?.compareSeries?.length, salesMode])

  const salesData = useMemo(() => {
    if (!data?.series?.length) return []
    return data.series.map((p, i) => ({
      day: p.day,
      orders: p.orders,
      revenue: p.revenue,
      ordersCompare: data.compareSeries?.[i]?.orders ?? null,
      revenueCompare: data.compareSeries?.[i]?.revenue ?? null,
    }))
  }, [data])

  const productCols: Array<DataTableColumn<ProductRow>> = useMemo(
    () => [
      {
        id: 'title',
        header: t('analyticsOverview.col.product'),
        hasSubtitle: true,
        cell: (r) => {
          const primary = r.variantTitle?.trim() || r.title || '—'
          const product = (r.productTitle ?? '').trim()
          const sku = (r.sku ?? '').trim()
          const secondaryParts = [
            product && product.toLowerCase() !== primary.toLowerCase() ? product : null,
            sku || null,
          ].filter(Boolean)
          return (
            <DataTableIdentity
              name={primary}
              subtitle={secondaryParts.length ? secondaryParts.join(' · ') : undefined}
            />
          )
        },
        sortValue: (r) => r.variantTitle || r.title || r.sku || '',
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
        cell: (r) => <DataTableMoney amount={r.revenue} />,
        sortValue: (r) => r.revenue,
      },
    ],
    [t],
  )

  const agentCols: Array<DataTableColumn<AgentRow>> = useMemo(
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

  const topProducts = useMemo(() => (data?.topProducts ?? []).slice(0, 10), [data?.topProducts])
  const topAgents = useMemo(
    () =>
      [...(data?.agents ?? [])]
        .sort((a, b) => b.confirmed - a.confirmed)
        .slice(0, 10),
    [data?.agents],
  )
  const productRevenueTotal = useMemo(
    () => topProducts.reduce((s, r) => s + (r.revenue || 0), 0),
    [topProducts],
  )
  const agentConfirmedTotal = useMemo(
    () => topAgents.reduce((s, r) => s + (r.confirmed || 0), 0),
    [topAgents],
  )

  const exportCsv = useMemo(() => {
    return () => {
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
  }, [data, metrics, filters.preset])

  useEffect(() => {
    if (!registerExport) return
    registerExport(data ? exportCsv : null)
    return () => registerExport(null)
  }, [registerExport, data, exportCsv])

  const empty = Boolean(
    data &&
      !(data.kpis?.orders?.value > 0) &&
      !(data.series?.some((p) => p.orders > 0 || p.revenue > 0)) &&
      !(data.topProducts?.length) &&
      !(data.agents?.length),
  )

  const body = (
    <div className="flex flex-col gap-4">
      <LoadingCrossfade loading={loading} skeleton={<AnalyticsHubSkeleton />}>
        {!canReports ? (
          <p className="text-body-md py-12 text-center text-content-secondary">{t('analyticsHub.empty')}</p>
        ) : hubQ.isError ? (
          <AnalyticsEmpty title={t('analyticsHub.empty')} hint={String((hubQ.error as Error)?.message ?? '')} />
        ) : empty ? (
          <AnalyticsEmpty />
        ) : (
          <div className="flex flex-col gap-4">
            <div className={CARD_AUTO_GRID}>
              {metrics.map((m, i) => (
                <MetricCard
                  key={m.key}
                  title={m.title}
                  definition={m.definition}
                  value={m.display}
                  delta={'delta' in m ? m.delta : null}
                  deltaPrevious={'deltaPrevious' in m ? m.deltaPrevious : null}
                  deltaUnit={m.key === 'confirmationRate' || m.key === 'deliveryRate' ? 'pts' : 'pct'}
                  deltaCompare={showCompare}
                  deltaBase={typeof m.value === 'number' ? m.value : null}
                  deltaInvert={'deltaInvert' in m ? Boolean(m.deltaInvert) : false}
                  series={[...m.series]}
                  sparkKind={m.sparkKind}
                  staggerIndex={i}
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
              money={salesMode === 'revenue'}
              toolbar={
                <AnalyticsSegmented
                  value={salesMode}
                  onChange={setSalesMode}
                  aria-label={t('analyticsOverview.salesTitle')}
                  options={[
                    { id: 'orders' as const, label: t('analyticsUi.sales.orders') },
                    { id: 'revenue' as const, label: t('analyticsUi.sales.revenue') },
                  ]}
                />
              }
            >
              {({ hiddenKeys, plotWidth }) => (
                <ChartLine
                  data={salesData}
                  series={salesSeries}
                  hiddenKeys={hiddenKeys} plotWidth={plotWidth}
                  height={280}
                  money={salesMode === 'revenue'}
                  lightTooltip
                  rangeDays={salesData.length}
                />
              )}
            </AnalyticsChartCard>

            <div className="@container w-full min-w-0">
            <div className="grid grid-cols-1 items-stretch gap-4 @min-[1160px]:grid-cols-2 min-[1920px]:gap-5">
              <DataTable
                className="min-w-0"
                title={t('analyticsOverview.topProducts')}
                titleAction={
                  <LinkButton asChild className="text-body-sm font-medium text-content-secondary hover:text-content">
                    <Link to="/app/analytics?tab=produits">{t('dataTable.seeAll')}</Link>
                  </LinkButton>
                }
                variant="top"
                rows={topProducts}
                columns={productCols}
                rowKey={(r) => `${r.sku ?? r.title}-${r.qty}`}
                shareOf={(r) =>
                  productRevenueTotal > 0 ? (r.revenue || 0) / productRevenueTotal : 0
                }
                shortFillHint={
                  topProducts.length === 1 ? t('dataTable.shortFill.oneRow') : undefined
                }
                aria-label={t('analyticsOverview.topProducts')}
              />
              <DataTable
                className="min-w-0"
                title={t('analyticsOverview.topAgents')}
                titleAction={
                  <LinkButton asChild className="text-body-sm font-medium text-content-secondary hover:text-content">
                    <Link to="/app/analytics?tab=agents">{t('dataTable.seeAll')}</Link>
                  </LinkButton>
                }
                variant="top"
                rows={topAgents}
                columns={agentCols}
                rowKey={(r) => r.userId}
                shareOf={(r) =>
                  agentConfirmedTotal > 0 ? (r.confirmed || 0) / agentConfirmedTotal : 0
                }
                shortFillHint={
                  topAgents.length === 1 ? t('dataTable.shortFill.oneAgent') : undefined
                }
                aria-label={t('analyticsOverview.topAgents')}
              />
            </div>
            </div>
          </div>
        )}
      </LoadingCrossfade>
    </div>
  )

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden">
      <div data-page-scroll="" className={cn('min-h-0 flex-1 overflow-y-auto overflow-x-hidden', PAGE_SCROLL_PAD)}>
        {body}
      </div>
    </div>
  )
}
