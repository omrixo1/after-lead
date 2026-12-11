import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Download } from 'lucide-react'
import {
  Button,
  FilterSelect,
  FilterSelectItem,
  LoadingCrossfade,
} from '@afterlead/ui'

import { useAuth } from '@/auth/auth-context'
import { MetricCard, type MetricSparkPoint } from '@/components/analytics'
import {
  ChartCard,
  ChartGrid,
  ChartLine,
  ChartStackedBar,
  chartColorForId,
  type ChartSeriesDef,
} from '@/components/charts'
import { ReportTable, type ReportColumn } from '@/components/analytics'
import { formatCount } from '@/lib/analytics-format-kpi'
import { useI18n } from '@/lib/i18n'
import { PAGE_SCROLL_PAD } from '@/lib/page-layout'
import { queryKeys } from '@/lib/query-keys'
import { cn } from '@/lib/utils'
import { useQueryScope } from '@/lib/use-query-scope'
import { useWmsWarehouse } from '@/lib/use-wms-warehouse'
import {
  fetchFulfillmentAnalytics,
  type FulfillmentAnalytics,
  type FulfillmentFilters,
} from '@/lib/wms-fulfillment-analytics-api'
import type { PrepPeriod } from '@/lib/wms-prep-analytics-api'
import type { WmsTeamShift, WmsTeamWorker } from '@/lib/wms-team-api'
import { formatDuration } from '@/lib/wms-team-export'
import {
  AnalyticsReportSkeleton,
  AnalyticsSection,
  KPI_GRID,
} from '@/pages/analytics/analytics-ui'
import { WmsTeamWorkerDrawer } from '@/pages/wms/team/WmsTeamWorkerDrawer'

const PERIODS: PrepPeriod[] = [
  'today',
  'yesterday',
  '7d',
  '30d',
  '90d',
  'month',
  'lastMonth',
  'custom',
]
const FILTER_CLASS = 'h-7 min-w-[9rem] rounded-full border border-surface-border bg-surface-2 px-3 text-body-md'

function isPeriod(v: string | null): v is PrepPeriod {
  return PERIODS.includes(v as PrepPeriod)
}

function isShift(v: string | null): v is WmsTeamShift {
  return v === 'all' || v === 'morning' || v === 'afternoon'
}

function useEntrepotFilters() {
  const [params, setParams] = useSearchParams()
  const period = isPeriod(params.get('p')) ? (params.get('p') as PrepPeriod) : '30d'
  const shift = isShift(params.get('shift')) ? (params.get('shift') as WmsTeamShift) : 'all'
  const filters = useMemo<FulfillmentFilters>(
    () => ({
      period,
      from: params.get('from') ?? undefined,
      to: params.get('to') ?? undefined,
      shift,
      warehouseId: params.get('wh') || undefined,
      userId: params.get('user') || undefined,
    }),
    [params, period, shift],
  )
  const set = (patch: Record<string, string | null>) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        for (const [k, v] of Object.entries(patch)) {
          if (v) next.set(k, v)
          else next.delete(k)
        }
        return next
      },
      { replace: true },
    )
  const ready = period !== 'custom' || Boolean(filters.from && filters.to && filters.from <= filters.to)
  return { filters, set, ready }
}

function downloadCsv(filename: string, data: FulfillmentAnalytics) {
  const lines = [
    ['worker', 'picked', 'packed', 'damaged', 'missing', 'avgPickMs', 'avgPackMs', 'ordersPerHour'].join(','),
    ...data.workers.map((w) =>
      [
        JSON.stringify(w.name),
        w.ordersPicked,
        w.ordersPacked,
        w.damaged,
        w.missing,
        w.avgPickMs ?? '',
        w.avgPackMs ?? '',
        w.ordersPerHour ?? '',
      ].join(','),
    ),
  ]
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = filename
  a.click()
  URL.revokeObjectURL(a.href)
}

type WorkerRow = WmsTeamWorker & { gap: number }

export function AnalyticsEntrepotPage() {
  const { token } = useAuth()
  const scope = useQueryScope()
  const { t, locale } = useI18n()
  const { warehouses } = useWmsWarehouse()
  const { filters, set, ready } = useEntrepotFilters()
  const [workerId, setWorkerId] = useState<string | null>(null)

  const q = useQuery({
    queryKey: scope
      ? queryKeys.orders.wmsTeam(scope, 'fulfillment', filters)
      : ['orders', 'wmsTeam', 'fulfillment', 'off'],
    queryFn: () => fetchFulfillmentAnalytics(token!, filters),
    enabled: Boolean(token && scope && ready),
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  })
  const data = q.data
  const k = data?.kpis

  const volume = data?.series.volume ?? []
  const metricCards = useMemo(() => {
    if (!data || !k) return []
    const spark = (
      valueKey: 'ordersPicked' | 'ordersPacked' | 'damaged' | 'avgPickMs' | 'avgPackMs',
      compareKey:
        | 'ordersPickedCompare'
        | 'ordersPackedCompare'
        | 'avgPickMsCompare'
        | 'avgPackMsCompare'
        | null,
    ): MetricSparkPoint[] =>
      volume.map((p) => ({
        day: p.day,
        value: (p[valueKey] as number | null | undefined) ?? null,
        compare: compareKey ? ((p[compareKey] as number | null | undefined) ?? null) : null,
      }))
    const gapSpark: MetricSparkPoint[] = volume.map((p) => ({
      day: p.day,
      value: p.missing + p.damaged,
      compare: null,
    }))
    return [
      {
        key: 'picked',
        title: t('analyticsEntrepot.kpi.picked'),
        display: k.ordersPicked.value == null ? null : formatCount(k.ordersPicked.value),
        delta: k.ordersPicked.delta,
        deltaBase: k.ordersPicked.value,
        series: spark('ordersPicked', 'ordersPickedCompare'),
        sparkKind: 'bars' as const,
      },
      {
        key: 'packed',
        title: t('analyticsEntrepot.kpi.packed'),
        display: k.ordersPacked.value == null ? null : formatCount(k.ordersPacked.value),
        delta: k.ordersPacked.delta,
        deltaBase: k.ordersPacked.value,
        series: spark('ordersPacked', 'ordersPackedCompare'),
        sparkKind: 'bars' as const,
      },
      {
        key: 'gap',
        title: t('analyticsEntrepot.kpi.gap'),
        display: k.gap.value == null ? null : formatCount(k.gap.value),
        delta: k.gap.delta,
        deltaBase: k.gap.value,
        deltaInvert: true,
        series: gapSpark,
        sparkKind: 'bars' as const,
      },
      {
        key: 'issues',
        title: t('analyticsEntrepot.kpi.issues'),
        display: k.damaged.value == null ? null : formatCount(k.damaged.value),
        delta: k.damaged.delta,
        deltaBase: k.damaged.value,
        deltaInvert: true,
        series: spark('damaged', null),
        sparkKind: 'bars' as const,
      },
      {
        key: 'avgPick',
        title: t('analyticsEntrepot.kpi.avgPick'),
        display: formatDuration(t, k.avgPickMs.value),
        delta: k.avgPickMs.delta,
        deltaBase: k.avgPickMs.value,
        deltaInvert: true,
        series: spark('avgPickMs', 'avgPickMsCompare'),
        sparkKind: 'ratio' as const,
      },
      {
        key: 'avgPack',
        title: t('analyticsEntrepot.kpi.avgPack'),
        display: formatDuration(t, k.avgPackMs.value),
        delta: k.avgPackMs.delta,
        deltaBase: k.avgPackMs.value,
        deltaInvert: true,
        series: spark('avgPackMs', 'avgPackMsCompare'),
        sparkKind: 'ratio' as const,
      },
    ]
  }, [data, k, t, volume])

  const volumeDefs: ChartSeriesDef[] = useMemo(
    () => [
      { key: 'ordersPicked', label: t('analyticsEntrepot.chart.picked'), color: 'var(--chart-blue)' },
      { key: 'ordersPacked', label: t('analyticsEntrepot.chart.packed'), color: 'var(--chart-green)' },
    ],
    [t],
  )
  const workerDefs: ChartSeriesDef[] = useMemo(
    () =>
      (data?.series.workerKeys ?? []).map((w) => ({
        key: w.key,
        label: w.name,
        color: chartColorForId(w.key),
      })),
    [data?.series.workerKeys],
  )

  const rows: WorkerRow[] = useMemo(
    () =>
      (data?.workers ?? []).map((w) => ({
        ...w,
        gap: Math.max(0, w.ordersPicked - w.ordersPacked),
      })),
    [data?.workers],
  )

  const cols: Array<ReportColumn<WorkerRow>> = useMemo(
    () => [
      {
        id: 'name',
        header: t('wmsTeam.col.worker'),
        cell: (r) => r.name || '—',
        sortValue: (r) => r.name,
      },
      {
        id: 'picked',
        header: t('analyticsEntrepot.col.picked'),
        align: 'end',
        cell: (r) => formatCount(r.ordersPicked),
        sortValue: (r) => r.ordersPicked,
      },
      {
        id: 'packed',
        header: t('analyticsEntrepot.col.packed'),
        align: 'end',
        primary: true,
        cell: (r) => formatCount(r.ordersPacked),
        sortValue: (r) => r.ordersPacked,
      },
      {
        id: 'gap',
        header: t('analyticsEntrepot.col.gap'),
        align: 'end',
        cell: (r) => formatCount(r.gap),
        sortValue: (r) => r.gap,
      },
      {
        id: 'damaged',
        header: t('analyticsEntrepot.col.damaged'),
        align: 'end',
        cell: (r) => formatCount(r.damaged + r.missing),
        sortValue: (r) => r.damaged + r.missing,
      },
      {
        id: 'avgPick',
        header: t('analyticsEntrepot.col.avgPick'),
        align: 'end',
        cell: (r) => formatDuration(t, r.avgPickMs),
        sortValue: (r) => r.avgPickMs,
      },
      {
        id: 'avgPack',
        header: t('analyticsEntrepot.col.avgPack'),
        align: 'end',
        cell: (r) => formatDuration(t, r.avgPackMs),
        sortValue: (r) => r.avgPackMs,
      },
      {
        id: 'rate',
        header: t('analyticsEntrepot.col.rate'),
        align: 'end',
        cell: (r) => (r.ordersPerHour == null ? '—' : formatCount(r.ordersPerHour)),
        sortValue: (r) => r.ordersPerHour,
      },
    ],
    [t],
  )

  const selected = rows.find((w) => w.userId === workerId) ?? null
  const lateN = data?.slim.late.count ?? 0

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col gap-3 overflow-hidden">
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button
          variant="secondary"
          size="sm"
          disabled={!data}
          onClick={() => data && downloadCsv(`entrepot-${data.range.from}.csv`, data)}
        >
          <Download className="size-4" />
          {t('analyticsEntrepot.export.csv')}
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {warehouses.length > 1 ? (
          <FilterSelect
            className={FILTER_CLASS}
            value={filters.warehouseId ?? ''}
            aria-label={t('wmsTeam.filter.warehouse')}
            onValueChange={(v) => set({ wh: v || null })}
          >
            <FilterSelectItem value="">{t('wmsTeam.filter.allWarehouses')}</FilterSelectItem>
            {warehouses.map((w) => (
              <FilterSelectItem key={w.id} value={w.id}>
                {w.name}
              </FilterSelectItem>
            ))}
          </FilterSelect>
        ) : null}
        <FilterSelect
          className={FILTER_CLASS}
          value={filters.shift ?? 'all'}
          aria-label={t('analyticsEntrepot.filter.shift')}
          onValueChange={(v) => set({ shift: v === 'all' ? null : v })}
        >
          <FilterSelectItem value="all">{t('analyticsEntrepot.filter.shiftAll')}</FilterSelectItem>
          <FilterSelectItem value="morning">{t('analyticsEntrepot.filter.shiftMorning')}</FilterSelectItem>
          <FilterSelectItem value="afternoon">{t('analyticsEntrepot.filter.shiftAfternoon')}</FilterSelectItem>
        </FilterSelect>
        <FilterSelect
          className={FILTER_CLASS}
          value={filters.userId ?? ''}
          aria-label={t('wmsTeam.filter.worker')}
          onValueChange={(v) => set({ user: v || null })}
        >
          <FilterSelectItem value="">{t('wmsTeam.filter.allWorkers')}</FilterSelectItem>
          {(data?.filters.workers ?? []).map((w) => (
            <FilterSelectItem key={w.userId} value={w.userId}>
              {w.name}
            </FilterSelectItem>
          ))}
        </FilterSelect>
      </div>

      <div data-page-scroll="" className={cn('min-h-0 flex-1 overflow-y-auto overflow-x-hidden', PAGE_SCROLL_PAD)}>
        {q.isError && !data ? (
          <div
            role="alert"
            className="flex items-center gap-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-body-md text-red-900 dark:border-red-900/40 dark:bg-red-950/30 dark:text-red-200"
          >
            {t('analyticsEntrepot.error')}
            <Button size="sm" variant="secondary" onClick={() => void q.refetch()}>
              {t('analyticsEntrepot.retry')}
            </Button>
          </div>
        ) : null}

        <LoadingCrossfade loading={q.isPending && !data} skeleton={<AnalyticsReportSkeleton />}>
          {data && k ? (
            <div className="flex flex-col gap-4">
              <div className={KPI_GRID}>
                {metricCards.map((m, i) => (
                  <MetricCard
                    key={m.key}
                    title={m.title}
                    value={m.display}
                    delta={m.delta}
                    deltaBase={m.deltaBase}
                    deltaInvert={'deltaInvert' in m ? Boolean(m.deltaInvert) : false}
                    series={m.series}
                    sparkKind={m.sparkKind}
                    staggerIndex={i}
                  />
                ))}
              </div>

              {lateN > 0 ? (
                <p className="text-body-sm text-content-secondary">
                  {t('analyticsEntrepot.slim.late', { n: lateN })}
                </p>
              ) : null}

              <ChartGrid>
                <ChartCard
                  title={t('analyticsEntrepot.chart.volume')}
                  series={volumeDefs}
                  data={volume as unknown as Array<Record<string, unknown>>}
                  emptyMessage={t('analyticsEntrepot.empty')}
                  exportName="analytics-entrepot-volume"
                >
                  {({ hiddenKeys, plotWidth }) => (
                    <ChartLine
                      data={volume as unknown as Array<Record<string, unknown>>}
                      series={volumeDefs}
                      locale={locale}
                      rangeDays={volume.length}
                      hiddenKeys={hiddenKeys} plotWidth={plotWidth}
                      lightTooltip
                    />
                  )}
                </ChartCard>
                <ChartCard
                  title={t('analyticsEntrepot.chart.byWorker')}
                  series={workerDefs}
                  data={data.series.packedByWorker}
                  emptyMessage={t('analyticsEntrepot.empty')}
                  exportName="analytics-entrepot-by-worker"
                >
                  {({ hiddenKeys }) => (
                    <ChartStackedBar
                      data={data.series.packedByWorker}
                      series={workerDefs}
                      locale={locale}
                      rangeDays={data.series.packedByWorker.length}
                      hiddenKeys={hiddenKeys}
                    />
                  )}
                </ChartCard>
              </ChartGrid>

              <AnalyticsSection
                title={t('analyticsEntrepot.workers')}
                onExport={() => data && downloadCsv(`entrepot-${data.range.from}.csv`, data)}
              >
                <ReportTable
                  rows={rows}
                  columns={cols}
                  rowKey={(r) => r.userId}
                  emptyTitle={t('analyticsEntrepot.empty')}
                  aria-label={t('analyticsEntrepot.workers')}
                  onRowClick={(r) => setWorkerId(r.userId)}
                />
              </AnalyticsSection>
            </div>
          ) : null}
        </LoadingCrossfade>
      </div>

      <WmsTeamWorkerDrawer
        userId={selected?.userId ?? null}
        name={selected?.name ?? ''}
        onClose={() => setWorkerId(null)}
        filters={{
          period:
            filters.period === 'custom'
              ? 'custom'
              : filters.period === 'yesterday'
                ? 'yesterday'
                : filters.period === '7d'
                  ? '7d'
                  : 'today',
          from: filters.from,
          to: filters.to,
          shift: filters.shift ?? 'all',
          warehouseId: filters.warehouseId,
        }}
        summary={
          selected
            ? {
                itemsPicked: selected.itemsPicked,
                notFound: selected.notFound,
                ordersFromParcels: selected.ordersFromParcels,
                ordersPackedNormal: selected.ordersPackedNormal,
                handoutReturned: selected.handoutReturned,
                handoutDamaged: selected.handoutDamaged,
                handoutMissing: selected.handoutMissing,
                avgPickMs: selected.avgPickMs,
                avgPackMs: selected.avgPackMs,
                idleMs: selected.idleMs,
              }
            : null
        }
      />
    </div>
  )
}
