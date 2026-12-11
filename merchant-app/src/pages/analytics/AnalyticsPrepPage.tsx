import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Download, Package, Printer } from 'lucide-react'
import {
  Avatar,
  Badge,
  Button,
  EmptyState,
  FilterSelect,
  FilterSelectItem,
  LoadingCrossfade,
  toast,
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
import {
  formatBagsCount,
  formatCount,
  formatDurationHours,
  formatPct,
} from '@/lib/analytics-format-kpi'
import { ModalBody, ModalHeader } from '@/components/ui/dialog'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import { formatAppDateShort } from '@/lib/date-format'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { PAGE_SCROLL_PAD } from '@/lib/page-layout'
import { queryKeys } from '@/lib/query-keys'
import { useQueryScope } from '@/lib/use-query-scope'
import { useWmsWarehouse } from '@/lib/use-wms-warehouse'
import { cn } from '@/lib/utils'
import {
  fetchPrepAnalytics,
  type PrepAnalytics,
  type PrepFilters,
  type PrepPeriod,
} from '@/lib/wms-prep-analytics-api'
import {
  AnalyticsReportSkeleton,
  AnalyticsSection,
  KPI_GRID,
} from '@/pages/analytics/analytics-ui'
import { printHtmlDocument } from '@/print/run-print'

const PREP_PERIODS: PrepPeriod[] = [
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

function isPrepPeriod(v: string | null): v is PrepPeriod {
  return PREP_PERIODS.includes(v as PrepPeriod)
}

function usePrepFilters() {
  const [params, setParams] = useSearchParams()
  // Share `p` / `from` / `to` with the Analytique workspace header.
  const period = isPrepPeriod(params.get('p')) ? (params.get('p') as PrepPeriod) : '30d'
  const filters = useMemo<PrepFilters>(
    () => ({
      period,
      from: params.get('from') ?? undefined,
      to: params.get('to') ?? undefined,
      warehouseId: params.get('wh') || undefined,
      userId: params.get('user') || undefined,
      variantId: params.get('product') || undefined,
    }),
    [params, period],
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

function csvEscape(v: string | number | null | undefined) {
  const s = v == null ? '' : String(v)
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

function downloadPrepCsv(filename: string, data: PrepAnalytics) {
  const lines = [
    ['packer', 'handouts', 'taken', 'parcels', 'prepacked', 'returned', 'damaged', 'gap', 'charged', 'yieldPct', 'bagsPerHour'].join(','),
    ...data.packers.map((p) =>
      [
        csvEscape(p.name),
        p.handouts,
        p.taken,
        p.parcels,
        p.prepacked,
        p.returned,
        p.damaged,
        p.gap,
        p.chargedLost,
        p.yieldPct ?? '',
        p.bagsPerHour ?? '',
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

function prepSummaryHtml(t: (k: MessageKey, v?: Record<string, string | number>) => string, data: PrepAnalytics) {
  const k = data.kpis
  return `<!doctype html><html><head><meta charset="utf-8"><title>${t('analyticsPrep.print.title')}</title>
<style>body{font-family:system-ui,sans-serif;padding:24px;color:#111}h1{font-size:18px}table{border-collapse:collapse;width:100%;margin-top:16px}td,th{border:1px solid #ddd;padding:6px 8px;text-align:left;font-size:12px}th{background:#f5f5f5}</style></head><body>
<h1>${t('analyticsPrep.print.title')}</h1>
<p>${data.range.from}${data.range.to !== data.range.from ? ` → ${data.range.to}` : ''}</p>
<ul>
<li>${t('analyticsPrep.kpi.parcels')}: ${k.parcels.value ?? 0}</li>
<li>${t('analyticsPrep.kpi.taken')}: ${k.taken.value ?? 0}</li>
<li>${t('analyticsPrep.kpi.yield')}: ${k.yieldPct.value ?? '—'}%</li>
<li>${t('analyticsPrep.kpi.gap')}: ${k.gap.value ?? 0}</li>
<li>${t('analyticsPrep.kpi.damaged')}: ${k.damaged.value ?? 0}</li>
</ul>
<table><thead><tr><th>${t('analyticsPrep.packers.col.name')}</th><th>${t('analyticsPrep.packers.col.taken')}</th><th>${t('analyticsPrep.packers.col.packed')}</th><th>${t('analyticsPrep.packers.col.gap')}</th></tr></thead>
<tbody>${data.packers
    .map(
      (p) =>
        `<tr><td>${p.name}</td><td>${p.taken}</td><td>${p.parcels}/${p.prepacked}</td><td>${p.gap}</td></tr>`,
    )
    .join('')}</tbody></table>
</body></html>`
}

type SortKey = 'name' | 'handouts' | 'taken' | 'parcels' | 'returned' | 'damaged' | 'gap' | 'yieldPct' | 'bagsPerHour'

export function AnalyticsPrepPage() {
  const { token } = useAuth()
  const scope = useQueryScope()
  const { t, locale } = useI18n()
  const { warehouses } = useWmsWarehouse()
  const { filters, set, ready } = usePrepFilters()
  const [sort, setSort] = useState<{ key: SortKey; dir: 'asc' | 'desc' }>({ key: 'taken', dir: 'desc' })
  const [packerId, setPackerId] = useState<string | null>(null)

  const q = useQuery({
    queryKey: scope ? queryKeys.orders.wmsTeam(scope, 'prep', filters) : ['orders', 'wmsTeam', 'prep', 'off'],
    queryFn: () => fetchPrepAnalytics(token!, filters),
    enabled: Boolean(token && scope && ready),
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  })
  const data = q.data

  const packers = useMemo(() => {
    const rows = [...(data?.packers ?? [])]
    const dir = sort.dir === 'asc' ? 1 : -1
    rows.sort((a, b) => {
      const av = a[sort.key]
      const bv = b[sort.key]
      if (typeof av === 'string' && typeof bv === 'string') return av.localeCompare(bv) * dir
      return ((Number(av) || 0) - (Number(bv) || 0)) * dir
    })
    return rows
  }, [data?.packers, sort])

  const bagSeries: ChartSeriesDef[] = useMemo(
    () =>
      (data?.series.workerKeys ?? []).map((w) => ({
        key: w.key,
        label: w.name,
        color: chartColorForId(w.key),
      })),
    [data?.series.workerKeys],
  )

  const gapDamagedSeries: ChartSeriesDef[] = useMemo(
    () => [
      { key: 'gap', label: t('analyticsPrep.chart.gap'), color: 'var(--chart-status-return)' },
      { key: 'damaged', label: t('analyticsPrep.chart.damaged'), color: 'var(--chart-status-pending)' },
    ],
    [t],
  )
  const yieldOnlySeries: ChartSeriesDef[] = useMemo(
    () => [{ key: 'yieldPct', label: t('analyticsPrep.chart.yield'), color: 'var(--chart-status-delivered)' }],
    [t],
  )

  const k = data?.kpis
  const slim = data?.slim

  const metricCards = useMemo(() => {
    if (!data || !k) return []
    const yd = data.series.yieldDamage
    const spark = (
      valueKey: 'parcels' | 'taken' | 'gap' | 'damaged' | 'yieldPct',
      compareKey: 'parcelsCompare' | 'takenCompare' | 'gapCompare' | 'damagedCompare' | 'yieldPctCompare',
    ): MetricSparkPoint[] =>
      yd.map((p) => ({
        day: p.day,
        value: (p[valueKey] as number | null | undefined) ?? null,
        compare: (p[compareKey] as number | null | undefined) ?? null,
      }))
    return [
      {
        key: 'parcels',
        title: t('analyticsPrep.kpi.parcels'),
        display: formatBagsCount(k.parcels.value, locale, {
          one: t('analyticsPrep.bags.one'),
          other: t('analyticsPrep.bags.other'),
        }),
        delta: k.parcels.delta,
        deltaBase: k.parcels.value,
        series: spark('parcels', 'parcelsCompare'),
        sparkKind: 'bars' as const,
      },
      {
        key: 'taken',
        title: t('analyticsPrep.kpi.taken'),
        display: k.taken.value == null ? null : formatCount(k.taken.value),
        delta: k.taken.delta,
        deltaBase: k.taken.value,
        series: spark('taken', 'takenCompare'),
        sparkKind: 'bars' as const,
      },
      {
        key: 'yield',
        title: t('analyticsPrep.kpi.yield'),
        display: k.yieldPct.value == null ? null : formatPct(k.yieldPct.value),
        delta: k.yieldPct.delta,
        deltaBase: k.yieldPct.value,
        series: spark('yieldPct', 'yieldPctCompare'),
        sparkKind: 'ratio' as const,
      },
      {
        key: 'gap',
        title: t('analyticsPrep.kpi.gap'),
        display: k.gap.value == null ? null : formatCount(k.gap.value),
        delta: k.gap.delta,
        deltaBase: k.gap.value,
        deltaInvert: true,
        series: spark('gap', 'gapCompare'),
        sparkKind: 'bars' as const,
      },
      {
        key: 'damaged',
        title: t('analyticsPrep.kpi.damaged'),
        display: k.damaged.value == null ? null : formatCount(k.damaged.value),
        delta: k.damaged.delta,
        deltaBase: k.damaged.value,
        deltaInvert: true,
        series: spark('damaged', 'damagedCompare'),
        sparkKind: 'bars' as const,
      },
      {
        key: 'latency',
        title: t('analyticsPrep.kpi.latency'),
        display: formatDurationHours(k.avgConfirmToReadyHours.value),
        delta: k.avgConfirmToReadyHours.delta,
        deltaBase: k.avgConfirmToReadyHours.value,
        deltaInvert: true,
        series: [] as MetricSparkPoint[],
        sparkKind: 'ratio' as const,
      },
    ]
  }, [data, k, locale, t])

  const backlogSeries: ChartSeriesDef[] = useMemo(
    () => [{ key: 'backlog', label: t('analyticsPrep.chart.backlogSeries'), color: 'var(--chart-blue)' }],
    [t],
  )

  const selected = data?.packers.find((p) => p.userId === packerId) ?? null

  function toggleSort(key: SortKey) {
    setSort((prev) => (prev.key === key ? { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'desc' }))
  }

  async function printSummary() {
    if (!data) return
    const res = await printHtmlDocument(prepSummaryHtml(t, data), { toastMessage: null })
    if (!res.printed && !res.openedPreview && res.error) toast.error(t('analyticsPrep.print.failed'))
  }

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col gap-3 overflow-hidden">
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button variant="secondary" size="sm" disabled={!data} onClick={() => data && downloadPrepCsv(`prep-${data.range.from}.csv`, data)}>
          <Download className="size-4" />
          {t('analyticsPrep.export.csv')}
        </Button>
        <Button variant="secondary" size="sm" disabled={!data} onClick={() => void printSummary()}>
          <Printer className="size-4" />
          <span className="hidden sm:inline">{t('analyticsPrep.print')}</span>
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
        <FilterSelect
          className={FILTER_CLASS}
          value={filters.variantId ?? ''}
          aria-label={t('analyticsPrep.filter.product')}
          onValueChange={(v) => set({ product: v || null })}
        >
          <FilterSelectItem value="">{t('analyticsPrep.filter.allProducts')}</FilterSelectItem>
          {(data?.filters.products ?? []).map((p) => (
            <FilterSelectItem key={p.variantId} value={p.variantId}>
              {p.title}
            </FilterSelectItem>
          ))}
        </FilterSelect>
      </div>

      <div data-page-scroll="" className={cn('min-h-0 flex-1 overflow-y-auto overflow-x-hidden', PAGE_SCROLL_PAD)}>
        {q.isError && !data ? (
          <div role="alert" className="flex items-center gap-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-body-md text-red-900 dark:border-red-900/40 dark:bg-red-950/30 dark:text-red-200">
            {t('analyticsPrep.error')}
            <Button size="sm" variant="secondary" onClick={() => void q.refetch()}>
              {t('analyticsPrep.retry')}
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

              {slim ? (
                <p className="text-body-sm text-content-secondary">
                  {t('analyticsPrep.slim.toPack', {
                    bags: formatBagsCount(slim.toPack.bags, locale, {
                      one: t('analyticsPrep.bags.one'),
                      other: t('analyticsPrep.bags.other'),
                    }),
                  })}
                  {slim.toPack.oldestConfirmedAt
                    ? ` · ${t('analyticsPrep.slim.oldest', { date: formatAppDateShort(slim.toPack.oldestConfirmedAt) })}`
                    : ''}
                  {' · '}
                  {t('analyticsPrep.slim.overdue', { n: slim.overdueClosed + slim.overdueOpen })}
                </p>
              ) : null}

              <ChartGrid>
                <ChartCard title={t('analyticsPrep.chart.bagsByWorker')} series={bagSeries} data={data.series.bagsByWorker}>
                  {({ hiddenKeys }) => (
                    <ChartStackedBar data={data.series.bagsByWorker} series={bagSeries} locale={locale} hiddenKeys={hiddenKeys} />
                  )}
                </ChartCard>
                <ChartCard
                  title={t('analyticsPrep.chart.gapDamaged')}
                  series={gapDamagedSeries}
                  data={data.series.yieldDamage as unknown as Array<Record<string, unknown>>}
                >
                  {({ hiddenKeys }) => (
                    <ChartStackedBar
                      data={data.series.yieldDamage as unknown as Array<Record<string, unknown>>}
                      series={gapDamagedSeries}
                      locale={locale}
                      hiddenKeys={hiddenKeys}
                    />
                  )}
                </ChartCard>
                <ChartCard
                  title={t('analyticsPrep.chart.yieldOnly')}
                  series={yieldOnlySeries}
                  data={data.series.yieldDamage as unknown as Array<Record<string, unknown>>}
                >
                  {({ hiddenKeys, plotWidth }) => (
                    <ChartLine
                      data={data.series.yieldDamage as unknown as Array<Record<string, unknown>>}
                      series={yieldOnlySeries}
                      locale={locale}
                      hiddenKeys={hiddenKeys} plotWidth={plotWidth}
                      lightTooltip
                    />
                  )}
                </ChartCard>
                <ChartCard title={t('analyticsPrep.chart.backlog')} series={backlogSeries} data={data.series.backlog}>
                  {({ hiddenKeys, plotWidth }) => (
                    <ChartLine
                      data={data.series.backlog}
                      series={backlogSeries}
                      locale={locale}
                      hiddenKeys={hiddenKeys} plotWidth={plotWidth}
                      lightTooltip
                    />
                  )}
                </ChartCard>
              </ChartGrid>

              <AnalyticsSection title={t('analyticsPrep.packers.title')}>
                {packers.length === 0 ? (
                  <EmptyState icon={Package} title={t('analyticsPrep.packers.empty')} />
                ) : (
                  <div className="overflow-x-auto rounded-xl border border-surface-border">
                    <table className="w-full min-w-[960px] text-body-md">
                      <thead className="border-b border-neutral-200 bg-white/85 text-body-xs uppercase tracking-[0.04em] text-neutral-500 dark:border-white/[0.08] dark:bg-neutral-900/85">
                        <tr>
                          {(
                            [
                              ['name', 'analyticsPrep.packers.col.name'],
                              ['handouts', 'analyticsPrep.packers.col.handouts'],
                              ['taken', 'analyticsPrep.packers.col.taken'],
                              ['parcels', 'analyticsPrep.packers.col.packed'],
                              ['returned', 'analyticsPrep.packers.col.returned'],
                              ['damaged', 'analyticsPrep.packers.col.damaged'],
                              ['gap', 'analyticsPrep.packers.col.gap'],
                              ['yieldPct', 'analyticsPrep.packers.col.yield'],
                              ['bagsPerHour', 'analyticsPrep.packers.col.rate'],
                            ] as const
                          ).map(([key, label]) => (
                            <th key={key} className={cn('px-3 py-2', key === 'name' ? 'text-start' : 'text-end')}>
                              <button type="button" className="font-medium hover:underline" onClick={() => toggleSort(key)}>
                                {t(label)}
                              </button>
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {packers.map((p) => (
                          <tr
                            key={p.userId}
                            className="cursor-pointer border-t border-neutral-100 hover:bg-neutral-50 dark:border-white/[0.06] dark:hover:bg-white/[0.03]"
                            onClick={() => setPackerId(p.userId)}
                          >
                            <td className="px-3 py-2">
                              <span className="inline-flex items-center gap-2 font-medium">
                                <Avatar name={p.name} size="sm" />
                                {p.name}
                                {p.overdueClosed > 0 ? (
                                  <Badge variant="warning">{t('analyticsPrep.packers.overdueBadge')}</Badge>
                                ) : null}
                              </span>
                            </td>
                            <td className="px-3 py-2 text-end tabular-nums">{p.handouts}</td>
                            <td className="px-3 py-2 text-end tabular-nums">{p.taken}</td>
                            <td className="px-3 py-2 text-end tabular-nums">
                              {t('analyticsPrep.packers.col.packedFmt', {
                                parcels: formatBagsCount(p.parcels, locale, {
                                  one: t('analyticsPrep.bags.one'),
                                  other: t('analyticsPrep.bags.other'),
                                }),
                                u: p.prepacked,
                              })}
                            </td>
                            <td className="px-3 py-2 text-end tabular-nums">{p.returned}</td>
                            <td className={cn('px-3 py-2 text-end tabular-nums', p.damaged > 0 && 'text-red-600 dark:text-red-400')}>
                              {p.damaged}
                            </td>
                            <td className={cn('px-3 py-2 text-end tabular-nums', p.gap > 0 && 'font-semibold text-red-600 dark:text-red-400')}>
                              {p.gap}
                              {p.chargedLost > 0 ? (
                                <span className="ms-1 text-body-xs font-normal text-muted-foreground">
                                  {t('analyticsPrep.packers.col.charged', { n: p.chargedLost })}
                                </span>
                              ) : null}
                            </td>
                            <td className="px-3 py-2 text-end tabular-nums">{p.yieldPct != null ? `${p.yieldPct}` : '—'}</td>
                            <td className="px-3 py-2 text-end tabular-nums">{p.bagsPerHour ?? '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </AnalyticsSection>

              <AnalyticsSection title={t('analyticsPrep.products.title')}>
                <div className="overflow-x-auto rounded-xl border border-surface-border">
                  <table className="w-full text-body-md">
                    <thead className="border-b border-neutral-200 bg-white/85 text-body-xs uppercase tracking-[0.04em] text-neutral-500 dark:border-white/[0.08] dark:bg-neutral-900/85">
                      <tr>
                        <th className="px-3 py-2 text-start">{t('analyticsPrep.products.col.product')}</th>
                        <th className="px-3 py-2 text-end">{t('analyticsPrep.products.col.toPack')}</th>
                        <th className="px-3 py-2 text-end">{t('analyticsPrep.products.col.packed')}</th>
                        <th className="px-3 py-2 text-end">{t('analyticsPrep.products.col.damagedPct')}</th>
                        <th className="px-3 py-2 text-end">{t('analyticsPrep.products.col.gap')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.products.map((p) => (
                        <tr key={p.variantId} className="border-t border-neutral-100 dark:border-white/[0.06]">
                          <td className="px-3 py-2">
                            <div className="font-medium">{p.title}</div>
                            {p.format || p.sku ? (
                              <div className="text-body-xs text-muted-foreground">
                                {[p.format, p.sku].filter(Boolean).join(' · ')}
                              </div>
                            ) : null}
                          </td>
                          <td className="px-3 py-2 text-end tabular-nums">{p.toPack}</td>
                          <td className="px-3 py-2 text-end tabular-nums">{p.packed}</td>
                          <td className="px-3 py-2 text-end tabular-nums">{p.damagedPct}</td>
                          <td className={cn('px-3 py-2 text-end tabular-nums', p.gap > 0 && 'text-red-600 dark:text-red-400')}>{p.gap}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </AnalyticsSection>
            </div>
          ) : null}
        </LoadingCrossfade>
      </div>

      <Sheet open={Boolean(packerId)} onOpenChange={(open) => !open && setPackerId(null)}>
        <SheetContent
          side="right"
          showCloseButton={false}
          className="flex w-full flex-col gap-0 overflow-hidden p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-[560px]"
        >
          <ModalHeader
            title={
              <span className="inline-flex items-center gap-2">
                <Avatar name={selected?.name ?? '?'} size="sm" />
                {selected?.name}
              </span>
            }
            onClose={() => setPackerId(null)}
          />
          <ModalBody className="block gap-0 overflow-y-auto px-0 py-0">
            {selected ? (
              <>
                <section className="border-t border-surface-border px-5 py-4">
                  <h3 className="mb-2 text-heading-md">{t('analyticsPrep.drawer.handouts')}</h3>
                  <table className="w-full text-body-md">
                    <thead className="text-body-xs uppercase text-neutral-500">
                      <tr>
                        <th className="py-1 text-start">{t('analyticsPrep.drawer.col.date')}</th>
                        <th className="py-1 text-end">{t('analyticsPrep.drawer.col.taken')}</th>
                        <th className="py-1 text-end">{t('analyticsPrep.drawer.col.packed')}</th>
                        <th className="py-1 text-end">{t('analyticsPrep.drawer.col.gap')}</th>
                        <th className="py-1 text-start">{t('analyticsPrep.drawer.col.note')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selected.handoutsDetail.map((h) => (
                        <tr key={h.handoutId} className="border-t border-neutral-100 dark:border-white/[0.06]">
                          <td className="py-1.5">{h.date}</td>
                          <td className="py-1.5 text-end tabular-nums">{h.taken}</td>
                          <td className="py-1.5 text-end tabular-nums">
                            {h.parcels}/{h.prepacked}
                          </td>
                          <td className={cn('py-1.5 text-end tabular-nums', h.gap > 0 && 'text-red-600')}>{h.gap}</td>
                          <td className="py-1.5 text-body-sm text-muted-foreground">{h.closeNote ?? '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </section>
                <section className="border-t border-surface-border px-5 py-4">
                  <h3 className="mb-2 text-heading-md">{t('analyticsPrep.drawer.trend')}</h3>
                  <ChartCard
                    title={t('analyticsPrep.drawer.trend')}
                    series={[{ key: 'parcels', label: t('analyticsPrep.kpi.parcels'), color: 'var(--chart-blue)' }]}
                    data={selected.handoutsDetail
                      .slice()
                      .reverse()
                      .map((h) => ({ day: h.date, parcels: h.parcels }))}
                  >
                    {({ hiddenKeys, plotWidth }) => (
                      <ChartLine
                        data={selected.handoutsDetail
                          .slice()
                          .reverse()
                          .map((h) => ({ day: h.date, parcels: h.parcels }))}
                        series={[{ key: 'parcels', label: t('analyticsPrep.kpi.parcels'), color: 'var(--chart-blue)' }]}
                        locale={locale}
                        hiddenKeys={hiddenKeys} plotWidth={plotWidth}
                        height={180}
                        lightTooltip
                      />
                    )}
                  </ChartCard>
                </section>
              </>
            ) : null}
          </ModalBody>
        </SheetContent>
      </Sheet>
    </div>
  )
}
