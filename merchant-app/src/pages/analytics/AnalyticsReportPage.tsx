import { useStoreScope } from '@/lib/use-store-scope'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useCallback, useMemo, useState } from 'react'
import { useParams } from 'react-router-dom'

import { useAuth } from '@/auth/auth-context'
import { getApiFetchBase } from '@/lib/api-base'
import {
  ANALYTICS_REPORTS,
  analyticsExportUrl,
  fetchAnalyticsReport,
  type AnalyticsFilters,
  type AnalyticsReportId,
} from '@/lib/analytics-api'
import { formatMoneyTable } from '@/lib/analytics-format-kpi'
import { rateSpark, returnRateSpark, sparkFromSeries } from '@/lib/analytics-spark'
import { isApiMessageCode, type ApiText, type AppLocale } from '@afterlead/shared'
import { apiTextLabel } from '@/lib/api-text'
import type { DashboardSeriesPoint } from '@/lib/dashboard-api'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { useGovernorateLabel } from '@/lib/governorate-labels'
import { queryKeys } from '@/lib/query-keys'
import { useQueryScope } from '@/lib/use-query-scope'
import { LoadingCrossfade } from '@afterlead/ui'
import {
  AnalyticsSegmented,
  ReportTable,
  type ReportColumn,
  useAnalyticsUrlFilters,
} from '@/components/analytics'
import {
  ChartCard,
  ChartGrid,
  ChartLine,
  ChartStackedBar,
  chartColorForId,
  chartStatusColor,
  ORDER_SERIES_STATUS,
} from '@/components/charts'
import { AnalyticsFilterBar } from '@/pages/analytics/AnalyticsFilterBar'
import {
  formatCount,
  formatPct,
} from '@/pages/analytics/analytics-format'
import { AnalyticsSeriesCharts } from '@/components/charts/analytics-series-charts'
import {
  AnalyticsKpi,
  AnalyticsReportSkeleton,
  AnalyticsSection,
  EmptyHint,
  KPI_GRID,
} from '@/pages/analytics/analytics-ui'

const PATH_TO_ID: Record<string, AnalyticsReportId> = Object.fromEntries(
  ANALYTICS_REPORTS.map((r) => [r.path, r.id]),
) as Record<string, AnalyticsReportId>

function asRows(v: unknown): Array<Record<string, unknown>> {
  return Array.isArray(v) ? (v as Array<Record<string, unknown>>) : []
}

function kpiVal(data: Record<string, unknown>, key: string): { value: number | null; delta: number | null } {
  const raw = (data.kpis as Record<string, { value?: number | null; delta?: number | null }> | undefined)?.[key]
  if (!raw) return { value: null, delta: null }
  if (typeof raw === 'object' && 'value' in raw) {
    return { value: raw.value ?? null, delta: raw.delta ?? null }
  }
  return { value: null, delta: null }
}

export function AnalyticsReportPage({ reportPath: reportPathProp }: { reportPath?: string } = {}) {
  const { locale, t } = useI18n()
  const { token } = useAuth()
  const { reportPath: reportPathParam } = useParams()
  const reportPath = reportPathProp ?? reportPathParam
  const reportId = PATH_TO_ID[reportPath ?? ''] ?? 'orders'

  const { filters: urlFilters } = useAnalyticsUrlFilters()
  const [localFilters, setLocalFilters] = useState<
    Pick<
      AnalyticsFilters,
      'memberIds' | 'connectionId' | 'provider' | 'agentId' | 'productId' | 'excludeDupFake' | 'dateBase'
    >
  >({
    dateBase: 'created',
    memberIds: [],
    connectionId: null,
    provider: null,
    agentId: null,
    productId: null,
    excludeDupFake: false,
  })
  const filters = useMemo<AnalyticsFilters>(
    () => ({
      ...localFilters,
      preset: urlFilters.preset,
      from: urlFilters.from,
      to: urlFilters.to,
      dateBase: urlFilters.dateBase !== 'created' ? urlFilters.dateBase : localFilters.dateBase,
      boutiqueId: urlFilters.boutiqueId,
    }),
    [localFilters, urlFilters],
  )
  const setFilters = useCallback(
    (next: AnalyticsFilters) => {
      setLocalFilters({
        dateBase: next.dateBase,
        memberIds: next.memberIds,
        connectionId: next.connectionId,
        provider: next.provider,
        agentId: next.agentId,
        productId: next.productId,
        excludeDupFake: next.excludeDupFake,
      })
    },
    [],
  )

  const scope = useQueryScope()
  const { boutiqueId: storeId } = useStoreScope()
  const requestFilters = useMemo(() => {
    const boutiqueId = filters.boutiqueId ?? storeId
    const withStore = { ...filters, boutiqueId }
    if (reportId !== 'agents') return withStore
    const agentId = filters.agentId ?? filters.memberIds[0] ?? null
    return { ...withStore, agentId }
  }, [filters, reportId, storeId])

  const filterKey = useMemo(
    () => ({
      preset: requestFilters.preset,
      from: requestFilters.from ?? '',
      to: requestFilters.to ?? '',
      dateBase: requestFilters.dateBase,
      boutiqueId: requestFilters.boutiqueId ?? 'all',
      members: requestFilters.memberIds.join(','),
      connectionId: requestFilters.connectionId ?? '',
      provider: requestFilters.provider ?? '',
      agentId: requestFilters.agentId ?? '',
      productId: requestFilters.productId ?? '',
      excludeDupFake: Boolean(requestFilters.excludeDupFake),
    }),
    [requestFilters],
  )

  const reportQ = useQuery({
    queryKey: scope
      ? queryKeys.reports.report(scope, reportId, filterKey)
      : ['reports', 'report', 'disabled'],
    queryFn: () => fetchAnalyticsReport(token!, reportId, requestFilters),
    enabled: Boolean(token && scope),
    staleTime: 60_000,
    placeholderData: keepPreviousData,
  })

  const data = (reportQ.data as Record<string, unknown> | undefined) ?? null
  const loading = reportQ.isPending && !data
  const error = reportQ.isError
    ? reportQ.error instanceof Error
      ? reportQ.error.message
      : String(reportQ.error)
    : null

  const filtersData = data?.filtersData as
    | {
        members?: Array<{ id: string; name: string }>
        shops?: Array<{ id: string; name: string; provider: string }>
        channels?: string[]
        products?: Array<{ id: string; name: string }>
      }
    | undefined

  const exportTable = useMemo(() => {
    if (reportId === 'products') return 'profitability'
    if (reportId === 'teams') return 'members'
    if (reportId === 'delivery') return 'zones'
    if (reportId === 'agents') return 'agents'
    if (reportId === 'confirmations') return 'ratesExport'
    if (reportId === 'presence') return 'heatmap'
    return 'statusBreakdown'
  }, [reportId])

  async function downloadCsv(table = exportTable) {
    if (!token) return
    const path = analyticsExportUrl(reportId, table, requestFilters)
    const res = await fetch(`${getApiFetchBase()}${path}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
    const csv = await res.text()
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `analytics-${reportId}-${table}.csv`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <AnalyticsFilterBar
        filters={filters}
        onChange={setFilters}
        filtersData={filtersData}
        restricted={Boolean(data?.restricted)}
        loading={loading || reportQ.isFetching}
        onRefresh={() => void reportQ.refetch()}
        showConfirmationsExtras={reportId === 'confirmations'}
        showProductFilter={reportId === 'products'}
        hidePeriod
        hideShop
      />

      <div className="min-h-0 flex-1 overflow-auto">
        <div className="flex flex-col gap-4">
          {error ? <p className="text-sm text-red-600">{error}</p> : null}
          <LoadingCrossfade loading={loading && !data} skeleton={<AnalyticsReportSkeleton />}>
            {data ? (
              <div className="flex flex-col gap-4">
                <EmptyHint messages={emptyHintTexts(data, locale, t)} />
                <ReportBody reportId={reportId} data={data} onExport={(table) => void downloadCsv(table)} />
              </div>
            ) : null}
          </LoadingCrossfade>
        </div>
      </div>
    </div>
  )
}

function ReportBody({
  reportId,
  data,
  onExport,
}: {
  reportId: AnalyticsReportId
  data: Record<string, unknown>
  onExport: (table: string) => void
}) {
  const { t } = useI18n()

  if (reportId === 'orders') return <OrdersReport data={data} onExport={onExport} t={t} />
  if (reportId === 'products') return <ProductsReport data={data} onExport={onExport} t={t} />
  if (reportId === 'agents') return <AgentsReport data={data} onExport={onExport} t={t} />
  if (reportId === 'teams') return <TeamsReport data={data} onExport={onExport} t={t} />
  if (reportId === 'confirmations') return <ConfirmationsReport data={data} onExport={onExport} t={t} />
  if (reportId === 'presence') return <PresenceReport data={data} onExport={onExport} t={t} />
  return <DeliveryReport data={data} onExport={onExport} t={t} />
}

type TFn = (key: MessageKey, vars?: Record<string, string | number>) => string

/** Empty-state hints from `emptyHintCodes`; older API responses only carry the raw `emptyHints`. */
function emptyHintTexts(data: Record<string, unknown>, locale: AppLocale, t: TFn): string[] {
  const codes = Array.isArray(data.emptyHintCodes) ? (data.emptyHintCodes as ApiText[]) : null
  if (codes) return codes.filter((c) => isApiMessageCode(c.code)).map((c) => apiTextLabel(c, locale, t))
  return Array.isArray(data.emptyHints) ? (data.emptyHints as string[]) : []
}

type OrdersBreakdownSeg = 'channel' | 'boutique' | 'governorate'

type OrdersBreakdownRow = {
  id: string
  name: string
  count: number
  amount: number
  pct: number | null
  deliveryRate: number | null
  returnRate: number | null
}

function OrdersReport({
  data,
  onExport,
  t,
}: {
  data: Record<string, unknown>
  onExport: (t: string) => void
  t: TFn
}) {
  const govLabel = useGovernorateLabel()
  const [seg, setSeg] = useState<OrdersBreakdownSeg>('channel')
  const orders = kpiVal(data, 'orders')
  const amount = kpiVal(data, 'ordersAmount')
  const toCollect = kpiVal(data, 'toCollect')
  const delivery = kpiVal(data, 'deliveryRate')
  const returns = kpiVal(data, 'returnRate')
  const confirmation = kpiVal(data, 'confirmationRate')
  const series = (Array.isArray(data.series) ? data.series : []) as DashboardSeriesPoint[]
  const compareSeries = (Array.isArray(data.compareSeries) ? data.compareSeries : undefined) as
    | DashboardSeriesPoint[]
    | undefined

  const rows: OrdersBreakdownRow[] = useMemo(() => {
    if (seg === 'channel') {
      return asRows(data.byChannel).map((c, i) => ({
        id: String(c.channel ?? c.name ?? i),
        name: String(c.channel ?? c.name ?? '—'),
        count: Number(c.count ?? 0),
        amount: Number(c.amount ?? 0),
        pct: c.pct != null ? Number(c.pct) : null,
        deliveryRate: c.deliveryRate != null ? Number(c.deliveryRate) : null,
        returnRate: c.returnRate != null ? Number(c.returnRate) : null,
      }))
    }
    if (seg === 'boutique') {
      return asRows(data.byBoutique).map((b, i) => ({
        id: String(b.boutiqueId ?? b.name ?? i),
        name: String(b.name ?? '—'),
        count: Number(b.count ?? 0),
        amount: Number(b.amount ?? 0),
        pct: b.pct != null ? Number(b.pct) : null,
        deliveryRate: b.deliveryRate != null ? Number(b.deliveryRate) : null,
        returnRate: b.returnRate != null ? Number(b.returnRate) : null,
      }))
    }
    return asRows(data.byGovernorate).map((g, i) => {
      const raw = String(g.name ?? g.governorate ?? '—')
      return {
        id: raw || String(i),
        name: govLabel(raw),
        count: Number(g.count ?? 0),
        amount: Number(g.amount ?? 0),
        pct: g.pct != null ? Number(g.pct) : null,
        deliveryRate: g.deliveryRate != null ? Number(g.deliveryRate) : null,
        returnRate: g.returnRate != null ? Number(g.returnRate) : null,
      }
    })
  }, [data.byChannel, data.byBoutique, data.byGovernorate, govLabel, seg])

  const cols: Array<ReportColumn<OrdersBreakdownRow>> = useMemo(
    () => [
      {
        id: 'name',
        header:
          seg === 'channel'
            ? t('analytics.col.channel')
            : seg === 'boutique'
              ? t('analyticsUi.segment.boutique')
              : t('analytics.col.governorate'),
        cell: (r) => r.name || '—',
        sortValue: (r) => r.name,
      },
      {
        id: 'count',
        header: t('analytics.col.orders'),
        align: 'end',
        cell: (r) => formatCount(r.count),
        sortValue: (r) => r.count,
      },
      {
        id: 'amount',
        header: t('analytics.col.amount'),
        align: 'end',
        primary: true,
        cell: (r) => formatMoneyTable(r.amount),
        sortValue: (r) => r.amount,
      },
      {
        id: 'deliveryRate',
        header: t('analytics.col.deliveryRate'),
        align: 'end',
        cell: (r) => (r.deliveryRate == null ? '—' : formatPct(r.deliveryRate)),
        sortValue: (r) => r.deliveryRate,
      },
      {
        id: 'returnRate',
        header: t('analytics.col.returnRate'),
        align: 'end',
        cell: (r) => (r.returnRate == null ? '—' : formatPct(r.returnRate)),
        sortValue: (r) => r.returnRate,
      },
    ],
    [seg, t],
  )

  const exportKey =
    seg === 'channel' ? 'byChannel' : seg === 'boutique' ? 'byBoutique' : 'byGovernorate'

  return (
    <>
      <div className={KPI_GRID}>
        <AnalyticsKpi
          label={t('analytics.kpi.orders')}
          value={orders.value}
          delta={orders.delta}
          kind="count"
          series={sparkFromSeries(series, compareSeries, 'orders')}
          staggerIndex={0}
        />
        <AnalyticsKpi
          label={t('analytics.kpi.ordersAmount')}
          value={amount.value}
          delta={amount.delta}
          kind="money"
          series={sparkFromSeries(series, compareSeries, 'ordersAmount')}
          staggerIndex={1}
        />
        <AnalyticsKpi
          label={t('home.kpi.toCollect')}
          value={toCollect.value}
          delta={toCollect.delta}
          kind="money"
          series={sparkFromSeries(series, compareSeries, 'toCollect')}
          staggerIndex={2}
        />
        <AnalyticsKpi
          label={t('analytics.kpi.confirmationRate')}
          value={confirmation.value}
          delta={confirmation.delta}
          kind="pct"
          series={rateSpark(series, compareSeries, 'confirmed', 'orders')}
          staggerIndex={3}
        />
        <AnalyticsKpi
          label={t('analytics.kpi.deliveryRate')}
          value={delivery.value}
          delta={delivery.delta}
          kind="pct"
          series={rateSpark(series, compareSeries, 'delivered', 'confirmed')}
          staggerIndex={4}
        />
        <AnalyticsKpi
          label={t('analytics.kpi.returnRate')}
          value={returns.value}
          delta={returns.delta}
          kind="pct"
          invert
          series={returnRateSpark(series, compareSeries)}
          staggerIndex={5}
        />
      </div>

      <AnalyticsSeriesCharts series={series} revenueToggle />

      <AnalyticsSection
        title={t('analyticsUi.orders.breakdown')}
        tip={t('analytics.section.channels.desc')}
        onExport={() => onExport(exportKey)}
        actions={
          <AnalyticsSegmented
            value={seg}
            onChange={setSeg}
            aria-label={t('analyticsUi.orders.breakdown')}
            options={[
              { id: 'channel' as const, label: t('analyticsUi.segment.channel') },
              { id: 'boutique' as const, label: t('analyticsUi.segment.boutique') },
              { id: 'governorate' as const, label: t('analyticsUi.segment.governorate') },
            ]}
          />
        }
      >
        <ReportTable
          rows={rows}
          columns={cols}
          rowKey={(r) => r.id}
          pageSize={20}
          emptyTitle={t('analyticsUi.empty.period')}
          aria-label={t('analyticsUi.orders.breakdown')}
          drawerTitle={(r) => r.name}
          drawerFields={[
            { label: t('analytics.col.orders'), value: (r) => formatCount(r.count) },
            { label: t('analytics.col.amount'), value: (r) => formatMoneyTable(r.amount) },
            {
              label: t('analytics.col.deliveryRate'),
              value: (r) => (r.deliveryRate == null ? '—' : formatPct(r.deliveryRate)),
            },
            {
              label: t('analytics.col.returnRate'),
              value: (r) => (r.returnRate == null ? '—' : formatPct(r.returnRate)),
            },
            {
              label: '%',
              value: (r) => (r.pct == null ? '—' : formatPct(r.pct)),
            },
          ]}
        />
      </AnalyticsSection>
    </>
  )
}

type ProductRow = {
  id: string
  variantTitle: string
  productTitle: string
  units: number
  revenue: number
  profit: number | null
  margin: number | null
  returnRate: number | null
  deliveryRate: number | null
}

function ProductsReport({
  data,
  onExport,
  t,
}: {
  data: Record<string, unknown>
  onExport: (t: string) => void
  t: TFn
}) {
  const { locale } = useI18n()
  const revenue = kpiVal(data, 'revenue')
  const profit = kpiVal(data, 'profit')
  const margin = kpiVal(data, 'margin')
  const units = kpiVal(data, 'units')
  const returns = kpiVal(data, 'returnRate')
  const basket = kpiVal(data, 'avgBasket')
  const series = (Array.isArray(data.series) ? data.series : []) as DashboardSeriesPoint[]
  const compareSeries = (Array.isArray(data.compareSeries) ? data.compareSeries : undefined) as
    | DashboardSeriesPoint[]
    | undefined
  const productDaily = (data.productDaily as {
    series?: Array<Record<string, unknown>>
    keys?: Array<{ id: string; name: string }>
  } | undefined) ?? { series: [], keys: [] }
  const dailySeries = productDaily.series ?? []
  const dailyKeys = productDaily.keys ?? []

  const rows: ProductRow[] = useMemo(
    () =>
      asRows(data.profitability).map((r, i) => ({
        id: String(r.variantId ?? r.title ?? i),
        variantTitle: String(r.variantTitle ?? r.name ?? '—'),
        productTitle: String(r.productTitle ?? r.title ?? '—'),
        units: Number(r.units ?? 0),
        revenue: Number(r.revenue ?? 0),
        profit: r.profit != null ? Number(r.profit) : null,
        margin: r.margin != null ? Number(r.margin) : null,
        returnRate: r.returnRate != null ? Number(r.returnRate) : null,
        deliveryRate: r.deliveryRate != null ? Number(r.deliveryRate) : null,
      })),
    [data.profitability],
  )

  const cols: Array<ReportColumn<ProductRow>> = useMemo(
    () => [
      {
        id: 'variant',
        header: t('analytics.products.col.variant'),
        cell: (r) => r.variantTitle,
        sortValue: (r) => r.variantTitle,
      },
      {
        id: 'product',
        header: t('analytics.products.col.product'),
        cell: (r) => r.productTitle,
        sortValue: (r) => r.productTitle,
      },
      {
        id: 'units',
        header: t('analytics.col.units'),
        align: 'end',
        cell: (r) => formatCount(r.units),
        sortValue: (r) => r.units,
      },
      {
        id: 'revenue',
        header: t('analytics.col.revenue'),
        align: 'end',
        primary: true,
        cell: (r) => formatMoneyTable(r.revenue),
        sortValue: (r) => r.revenue,
      },
      {
        id: 'margin',
        header: t('analytics.products.kpi.margin'),
        align: 'end',
        cell: (r) => (r.margin == null ? '—' : formatPct(r.margin)),
        sortValue: (r) => r.margin,
      },
      {
        id: 'returnRate',
        header: t('analytics.col.returnRate'),
        align: 'end',
        cell: (r) => (r.returnRate == null ? '—' : formatPct(r.returnRate)),
        sortValue: (r) => r.returnRate,
      },
    ],
    [t],
  )

  const revDefs = useMemo(
    () =>
      dailyKeys.map((k) => ({
        key: `rev_${k.id}`,
        label: k.name,
        color: chartColorForId(k.id),
      })),
    [dailyKeys],
  )
  const unitDefs = useMemo(
    () =>
      dailyKeys.map((k) => ({
        key: `u_${k.id}`,
        label: k.name,
        color: chartColorForId(k.id),
      })),
    [dailyKeys],
  )

  return (
    <>
      <div className={KPI_GRID}>
        <AnalyticsKpi
          label={t('analytics.kpi.revenue')}
          value={revenue.value}
          delta={revenue.delta}
          kind="money"
          series={sparkFromSeries(series, compareSeries, 'ordersAmount')}
          staggerIndex={0}
        />
        <AnalyticsKpi
          label={t('analytics.kpi.units')}
          value={units.value}
          delta={units.delta}
          kind="count"
          series={sparkFromSeries(series, compareSeries, 'orders')}
          staggerIndex={1}
        />
        <AnalyticsKpi
          label={t('analytics.products.kpi.margin')}
          value={margin.value}
          delta={margin.delta}
          kind="pct"
          staggerIndex={2}
        />
        <AnalyticsKpi
          label={t('analytics.products.kpi.profit')}
          value={profit.value}
          delta={profit.delta}
          kind="money"
          staggerIndex={3}
        />
        <AnalyticsKpi
          label={t('analytics.kpi.returnRate')}
          value={returns.value}
          delta={returns.delta}
          kind="pct"
          invert
          series={returns.value == null ? undefined : returnRateSpark(series, compareSeries)}
          staggerIndex={4}
        />
        <AnalyticsKpi
          label={t('analytics.kpi.avgBasket')}
          value={basket.value}
          delta={basket.delta}
          kind="money"
          series={sparkFromSeries(series, compareSeries, 'ordersAmount')}
          staggerIndex={5}
        />
      </div>

      <ChartGrid>
        <ChartCard
          title={t('analytics.products.chart.revenue')}
          series={revDefs}
          data={dailySeries}
          money
          emptyMessage={t('analyticsUi.empty.period')}
          exportName="analytics-products-revenue"
        >
          {({ hiddenKeys }) => (
            <ChartLine
              data={dailySeries}
              series={revDefs}
              locale={locale}
              rangeDays={dailySeries.length}
              money
              hiddenKeys={hiddenKeys}
              lightTooltip
            />
          )}
        </ChartCard>
        <ChartCard
          title={t('analytics.products.chart.units')}
          series={unitDefs}
          data={dailySeries}
          emptyMessage={t('analyticsUi.empty.period')}
          exportName="analytics-products-units"
        >
          {({ hiddenKeys }) => (
            <ChartLine
              data={dailySeries}
              series={unitDefs}
              locale={locale}
              rangeDays={dailySeries.length}
              hiddenKeys={hiddenKeys}
              lightTooltip
            />
          )}
        </ChartCard>
      </ChartGrid>

      <AnalyticsSection
        title={t('analytics.products.variants')}
        tip={t('analytics.section.profitability.desc')}
        onExport={() => onExport('profitability')}
      >
        <ReportTable
          rows={rows}
          columns={cols}
          rowKey={(r) => r.id}
          emptyTitle={t('analyticsUi.empty.period')}
          aria-label={t('analytics.products.variants')}
          drawerTitle={(r) => r.variantTitle}
          drawerFields={[
            { label: t('analytics.products.col.product'), value: (r) => r.productTitle },
            { label: t('analytics.col.units'), value: (r) => formatCount(r.units) },
            { label: t('analytics.col.revenue'), value: (r) => formatMoneyTable(r.revenue) },
            {
              label: t('analytics.col.profit'),
              value: (r) => (r.profit == null ? '—' : formatMoneyTable(r.profit)),
            },
            {
              label: t('analytics.products.kpi.margin'),
              value: (r) => (r.margin == null ? '—' : formatPct(r.margin)),
            },
            {
              label: t('analytics.col.deliveryRate'),
              value: (r) => (r.deliveryRate == null ? '—' : formatPct(r.deliveryRate)),
            },
            {
              label: t('analytics.col.returnRate'),
              value: (r) => (r.returnRate == null ? '—' : formatPct(r.returnRate)),
            },
          ]}
        />
      </AnalyticsSection>
    </>
  )
}

type AgentRow = {
  userId: string
  name: string
  calls: number
  confirmed: number
  confirmationRate: number | null
  delivered: number
  deliveryRateOfConfirmed: number | null
  upsellAmount: number
  addedRevenue: number
  score: number
}

function AgentsReport({
  data,
  onExport,
  t,
}: {
  data: Record<string, unknown>
  onExport: (t: string) => void
  t: TFn
}) {
  const { locale } = useI18n()
  const [metric, setMetric] = useState<'calls' | 'confirmed'>('calls')
  const calls = kpiVal(data, 'calls')
  const confirmed = kpiVal(data, 'confirmed')
  const confirmation = kpiVal(data, 'confirmationRate')
  const delivered = kpiVal(data, 'delivered')
  const agentsN = kpiVal(data, 'agents')
  const queueDepth = kpiVal(data, 'queueDepth')
  const series = (Array.isArray(data.series) ? data.series : []) as DashboardSeriesPoint[]
  const compareSeries = (Array.isArray(data.compareSeries) ? data.compareSeries : undefined) as
    | DashboardSeriesPoint[]
    | undefined
  const topAgents = asRows(data.topAgents) as Array<{ id: string; name: string }>
  const agentDaily = (data.agentDaily as { series?: Array<Record<string, unknown>> } | undefined)
    ?.series ?? []

  const agents: AgentRow[] = useMemo(
    () =>
      asRows(data.agents).map((a) => ({
        userId: String(a.userId ?? ''),
        name: String(a.name ?? '—'),
        calls: Number(a.calls ?? 0),
        confirmed: Number(a.confirmed ?? 0),
        confirmationRate: a.confirmationRate != null ? Number(a.confirmationRate) : null,
        delivered: Number(a.delivered ?? 0),
        deliveryRateOfConfirmed:
          a.deliveryRateOfConfirmed != null ? Number(a.deliveryRateOfConfirmed) : null,
        upsellAmount: Number(a.upsellAmount ?? 0),
        addedRevenue: Number(a.addedRevenue ?? 0),
        score: Number(a.score ?? 0),
      })),
    [data.agents],
  )

  const agentCols: Array<ReportColumn<AgentRow>> = useMemo(
    () => [
      {
        id: 'name',
        header: t('analytics.col.agent'),
        cell: (r) => r.name,
        sortValue: (r) => r.name,
      },
      {
        id: 'calls',
        header: t('analytics.col.calls'),
        align: 'end',
        cell: (r) => formatCount(r.calls),
        sortValue: (r) => r.calls,
      },
      {
        id: 'confirmed',
        header: t('analytics.col.confirmed'),
        align: 'end',
        cell: (r) => formatCount(r.confirmed),
        sortValue: (r) => r.confirmed,
      },
      {
        id: 'confirmationRate',
        header: t('analytics.kpi.confirmationRate'),
        align: 'end',
        primary: true,
        cell: (r) => (r.confirmationRate == null ? '—' : formatPct(r.confirmationRate)),
        sortValue: (r) => r.confirmationRate,
      },
      {
        id: 'delivered',
        header: t('analytics.col.delivered'),
        align: 'end',
        cell: (r) => formatCount(r.delivered),
        sortValue: (r) => r.delivered,
      },
      {
        id: 'score',
        header: t('analyticsUi.col.score'),
        align: 'end',
        cell: (r) => formatCount(r.score),
        sortValue: (r) => r.score,
      },
    ],
    [t],
  )

  const lineDefs = useMemo(
    () =>
      topAgents.map((a) => ({
        key: `${metric}_${a.id}`,
        label: a.name || String(a.id),
        color: chartColorForId(String(a.id || a.name)),
      })),
    [topAgents, metric],
  )

  return (
    <>
      <div className={KPI_GRID}>
        <AnalyticsKpi
          label={t('analytics.col.calls')}
          value={calls.value}
          delta={calls.delta}
          kind="count"
          series={sparkFromSeries(series, compareSeries, 'orders')}
          staggerIndex={0}
        />
        <AnalyticsKpi
          label={t('analytics.col.confirmed')}
          value={confirmed.value}
          delta={confirmed.delta}
          kind="count"
          series={sparkFromSeries(series, compareSeries, 'confirmed')}
          staggerIndex={1}
        />
        <AnalyticsKpi
          label={t('analytics.kpi.confirmationRate')}
          value={confirmation.value}
          delta={confirmation.delta}
          kind="pct"
          series={rateSpark(series, compareSeries, 'confirmed', 'orders')}
          staggerIndex={2}
        />
        <AnalyticsKpi
          label={t('analytics.col.delivered')}
          value={delivered.value}
          delta={delivered.delta}
          kind="count"
          series={sparkFromSeries(series, compareSeries, 'delivered')}
          staggerIndex={3}
        />
        <AnalyticsKpi
          label={t('analyticsUi.agents.count')}
          value={agentsN.value}
          delta={agentsN.delta}
          kind="count"
          staggerIndex={4}
        />
        <AnalyticsKpi
          label={t('analytics.kpi.queueDepthAgent')}
          value={queueDepth.value}
          delta={queueDepth.delta}
          kind="count"
          invert
          staggerIndex={5}
        />
      </div>

      <ChartCard
        title={t('analytics.agents.chartTitle')}
        series={lineDefs}
        data={agentDaily}
        emptyMessage={t('analyticsUi.empty.period')}
        exportName="analytics-agents-daily"
        toolbar={
          <AnalyticsSegmented
            value={metric}
            onChange={setMetric}
            aria-label={t('analytics.agents.chartTitle')}
            options={[
              { id: 'calls' as const, label: t('analytics.col.calls') },
              { id: 'confirmed' as const, label: t('analytics.col.confirmed') },
            ]}
          />
        }
      >
        {({ hiddenKeys }) => (
          <ChartLine
            data={agentDaily}
            series={lineDefs}
            locale={locale}
            rangeDays={agentDaily.length}
            hiddenKeys={hiddenKeys}
            lightTooltip
          />
        )}
      </ChartCard>

      <AnalyticsSection title={t('analytics.section.agents')} onExport={() => onExport('agents')}>
        <ReportTable
          rows={agents}
          columns={agentCols}
          rowKey={(r) => r.userId}
          emptyTitle={t('analyticsUi.empty.period')}
          aria-label={t('analytics.section.agents')}
          drawerTitle={(r) => r.name}
          drawerFields={[
            { label: t('analytics.col.calls'), value: (r) => formatCount(r.calls) },
            { label: t('analytics.col.confirmed'), value: (r) => formatCount(r.confirmed) },
            {
              label: t('analytics.kpi.confirmationRate'),
              value: (r) => (r.confirmationRate == null ? '—' : formatPct(r.confirmationRate)),
            },
            { label: t('analytics.col.delivered'), value: (r) => formatCount(r.delivered) },
            {
              label: t('analytics.col.deliveryRate'),
              value: (r) =>
                r.deliveryRateOfConfirmed == null ? '—' : formatPct(r.deliveryRateOfConfirmed),
            },
            { label: t('analytics.sell.upsell'), value: (r) => formatMoneyTable(r.upsellAmount) },
            { label: t('analytics.sell.addedRevenue'), value: (r) => formatMoneyTable(r.addedRevenue) },
            { label: t('analyticsUi.col.score'), value: (r) => formatCount(r.score) },
          ]}
        />
      </AnalyticsSection>
    </>
  )
}

type TeamMemberRow = {
  userId: string
  name: string
  calls: number
  confirmed: number
  confirmationRate: number | null
  delivered: number
  upsellAmount: number
  deliveryRateOfConfirmed: number | null
}

function TeamsReport({
  data,
  onExport,
  t,
}: {
  data: Record<string, unknown>
  onExport: (t: string) => void
  t: TFn
}) {
  const { locale } = useI18n()
  const [barMetric, setBarMetric] = useState<'confirmationRate' | 'calls' | 'upsell'>('confirmationRate')
  const membersKpi = kpiVal(data, 'members')
  const calls = kpiVal(data, 'calls')
  const confirmed = kpiVal(data, 'confirmed')
  const confirmation = kpiVal(data, 'confirmationRate')
  const upsell = kpiVal(data, 'upsell')
  const delivered = kpiVal(data, 'delivered')
  const series = (Array.isArray(data.series) ? data.series : []) as DashboardSeriesPoint[]
  const compareSeries = (Array.isArray(data.compareSeries) ? data.compareSeries : undefined) as
    | DashboardSeriesPoint[]
    | undefined

  const members: TeamMemberRow[] = useMemo(
    () =>
      asRows(data.members).map((a) => ({
        userId: String(a.userId ?? a.name ?? ''),
        name: String(a.name ?? '—'),
        calls: Number(a.calls ?? 0),
        confirmed: Number(a.confirmed ?? 0),
        confirmationRate: a.confirmationRate != null ? Number(a.confirmationRate) : null,
        delivered: Number(a.delivered ?? 0),
        upsellAmount: Number(a.upsellAmount ?? a.upsell ?? 0),
        deliveryRateOfConfirmed:
          a.deliveryRateOfConfirmed != null ? Number(a.deliveryRateOfConfirmed) : null,
      })),
    [data.members],
  )

  const barData = useMemo(
    () =>
      members.map((m) => ({
        name: m.name,
        confirmationRate: m.confirmationRate ?? 0,
        calls: m.calls,
        upsell: m.upsellAmount,
      })),
    [members],
  )

  const barDefs = useMemo(() => {
    const map = {
      confirmationRate: {
        key: 'confirmationRate',
        label: t('analytics.kpi.confirmationRate'),
        color: 'var(--chart-blue)',
      },
      calls: { key: 'calls', label: t('analytics.col.calls'), color: 'var(--chart-indigo)' },
      upsell: { key: 'upsell', label: t('analytics.sell.upsell'), color: 'var(--chart-green)' },
    } as const
    return [map[barMetric]]
  }, [barMetric, t])

  const cols: Array<ReportColumn<TeamMemberRow>> = useMemo(
    () => [
      {
        id: 'name',
        header: t('analytics.col.agent'),
        cell: (r) => r.name,
        sortValue: (r) => r.name,
      },
      {
        id: 'calls',
        header: t('analytics.col.calls'),
        align: 'end',
        cell: (r) => formatCount(r.calls),
        sortValue: (r) => r.calls,
      },
      {
        id: 'confirmed',
        header: t('analytics.col.confirmed'),
        align: 'end',
        cell: (r) => formatCount(r.confirmed),
        sortValue: (r) => r.confirmed,
      },
      {
        id: 'confirmationRate',
        header: t('analytics.kpi.confirmationRate'),
        align: 'end',
        primary: true,
        cell: (r) => (r.confirmationRate == null ? '—' : formatPct(r.confirmationRate)),
        sortValue: (r) => r.confirmationRate,
      },
      {
        id: 'upsell',
        header: t('analytics.sell.upsell'),
        align: 'end',
        cell: (r) => formatMoneyTable(r.upsellAmount),
        sortValue: (r) => r.upsellAmount,
      },
      {
        id: 'delivered',
        header: t('analytics.col.delivered'),
        align: 'end',
        cell: (r) => formatCount(r.delivered),
        sortValue: (r) => r.delivered,
      },
    ],
    [t],
  )

  return (
    <>
      <div className={KPI_GRID}>
        <AnalyticsKpi
          label={t('analyticsUi.agents.count')}
          value={membersKpi.value}
          delta={membersKpi.delta}
          kind="count"
          staggerIndex={0}
        />
        <AnalyticsKpi
          label={t('analytics.col.calls')}
          value={calls.value}
          delta={calls.delta}
          kind="count"
          series={sparkFromSeries(series, compareSeries, 'orders')}
          staggerIndex={1}
        />
        <AnalyticsKpi
          label={t('analytics.col.confirmed')}
          value={confirmed.value}
          delta={confirmed.delta}
          kind="count"
          series={sparkFromSeries(series, compareSeries, 'confirmed')}
          staggerIndex={2}
        />
        <AnalyticsKpi
          label={t('analytics.kpi.confirmationRate')}
          value={confirmation.value}
          delta={confirmation.delta}
          kind="pct"
          series={rateSpark(series, compareSeries, 'confirmed', 'orders')}
          staggerIndex={3}
        />
        <AnalyticsKpi
          label={t('analytics.sell.upsell')}
          value={upsell.value}
          delta={upsell.delta}
          kind="money"
          staggerIndex={4}
        />
        <AnalyticsKpi
          label={t('analytics.col.delivered')}
          value={delivered.value}
          delta={delivered.delta}
          kind="count"
          series={sparkFromSeries(series, compareSeries, 'delivered')}
          staggerIndex={5}
        />
      </div>

      <ChartCard
        title={t('analytics.teams.chartTitle')}
        series={barDefs}
        data={barData}
        money={barMetric === 'upsell'}
        emptyMessage={t('analyticsUi.empty.period')}
        exportName="analytics-teams-bars"
        toolbar={
          <AnalyticsSegmented
            value={barMetric}
            onChange={setBarMetric}
            aria-label={t('analytics.teams.chartTitle')}
            options={[
              { id: 'confirmationRate' as const, label: t('analytics.kpi.confirmationRate') },
              { id: 'calls' as const, label: t('analytics.col.calls') },
              { id: 'upsell' as const, label: t('analytics.sell.upsell') },
            ]}
          />
        }
      >
        {({ hiddenKeys }) => (
          <ChartStackedBar
            data={barData}
            xKey="name"
            series={barDefs}
            locale={locale}
            rangeDays={barData.length}
            hiddenKeys={hiddenKeys}
            money={barMetric === 'upsell'}
            grouped
          />
        )}
      </ChartCard>

      <AnalyticsSection title={t('analytics.section.teams')} onExport={() => onExport('members')}>
        <ReportTable
          rows={members}
          columns={cols}
          rowKey={(r) => r.userId}
          emptyTitle={t('analyticsUi.empty.period')}
          aria-label={t('analytics.section.teams')}
          drawerTitle={(r) => r.name}
          drawerFields={[
            { label: t('analytics.col.calls'), value: (r) => formatCount(r.calls) },
            { label: t('analytics.col.confirmed'), value: (r) => formatCount(r.confirmed) },
            {
              label: t('analytics.kpi.confirmationRate'),
              value: (r) => (r.confirmationRate == null ? '—' : formatPct(r.confirmationRate)),
            },
            { label: t('analytics.sell.upsell'), value: (r) => formatMoneyTable(r.upsellAmount) },
            { label: t('analytics.col.delivered'), value: (r) => formatCount(r.delivered) },
            {
              label: t('analytics.col.deliveryRate'),
              value: (r) =>
                r.deliveryRateOfConfirmed == null ? '—' : formatPct(r.deliveryRateOfConfirmed),
            },
          ]}
        />
      </AnalyticsSection>
    </>
  )
}

type ConfAgentRow = {
  userId: string
  name: string
  calls: number
  confirmed: number
  confirmationRate: number | null
  cancelled: number
  unreachable: number
  delivered: number
  score: number
  recall: number
  deliveryRateOfConfirmed: number | null
}

function ConfirmationsReport({
  data,
  onExport,
  t,
}: {
  data: Record<string, unknown>
  onExport: (t: string) => void
  t: TFn
}) {
  const { locale } = useI18n()
  const prospects = kpiVal(data, 'prospects')
  const confirmation = kpiVal(data, 'confirmationRate')
  const confirmed = kpiVal(data, 'confirmed')
  const delivery = kpiVal(data, 'deliveryRate')
  const firstCall = kpiVal(data, 'firstCallHours')
  const conversion = kpiVal(data, 'conversionRate')
  const series = (Array.isArray(data.series) ? data.series : []) as DashboardSeriesPoint[] &
    Array<{ confirmationRate?: number | null; firstCallHours?: number | null }>
  const compareSeries = (Array.isArray(data.compareSeries) ? data.compareSeries : undefined) as
    | DashboardSeriesPoint[]
    | undefined

  const agents: ConfAgentRow[] = useMemo(
    () =>
      asRows(data.agents).map((a) => ({
        userId: String(a.userId ?? a.id ?? a.name ?? ''),
        name: String(a.name ?? '—'),
        calls: Number(a.calls ?? 0),
        confirmed: Number(a.confirmed ?? 0),
        confirmationRate: a.confirmationRate != null ? Number(a.confirmationRate) : null,
        cancelled: Number(a.cancelled ?? 0),
        unreachable: Number(a.unreachable ?? 0),
        delivered: Number(a.delivered ?? 0),
        score: Number(a.score ?? 0),
        recall: Number(a.recall ?? 0),
        deliveryRateOfConfirmed:
          a.deliveryRateOfConfirmed != null ? Number(a.deliveryRateOfConfirmed) : null,
      })),
    [data.agents],
  )

  const agentCols: Array<ReportColumn<ConfAgentRow>> = useMemo(
    () => [
      {
        id: 'name',
        header: t('analytics.col.agent'),
        cell: (r) => r.name || '—',
        sortValue: (r) => r.name,
      },
      {
        id: 'calls',
        header: t('analytics.col.calls'),
        align: 'end',
        cell: (r) => formatCount(r.calls),
        sortValue: (r) => r.calls,
      },
      {
        id: 'confirmed',
        header: t('analytics.col.confirmed'),
        align: 'end',
        cell: (r) => formatCount(r.confirmed),
        sortValue: (r) => r.confirmed,
      },
      {
        id: 'confirmationRate',
        header: t('analytics.kpi.confirmationRate'),
        align: 'end',
        primary: true,
        cell: (r) => (r.confirmationRate == null ? '—' : formatPct(r.confirmationRate)),
        sortValue: (r) => r.confirmationRate,
      },
      {
        id: 'delivered',
        header: t('analytics.col.delivered'),
        align: 'end',
        cell: (r) => formatCount(r.delivered),
        sortValue: (r) => r.delivered,
      },
      {
        id: 'score',
        header: t('analyticsUi.col.score'),
        align: 'end',
        cell: (r) => formatCount(r.score),
        sortValue: (r) => r.score,
      },
    ],
    [t],
  )

  const rangeDays = series.length
  const rateSeriesDefs = useMemo(
    () => [
      {
        key: 'confirmationRate',
        label: t('analytics.kpi.confirmationRate'),
        color: 'var(--chart-blue)',
      },
    ],
    [t],
  )
  const outcomeDefs = useMemo(
    () =>
      (['confirmed', 'cancelled', 'pending', 'delivered'] as const).map((key) => ({
        key,
        label: t(
          key === 'confirmed'
            ? 'home.chart.confirmed'
            : key === 'delivered'
              ? 'home.chart.delivered'
              : key === 'pending'
                ? 'home.chart.pending'
                : 'home.chart.cancelled',
        ),
        color: chartStatusColor(ORDER_SERIES_STATUS[key]),
      })),
    [t],
  )
  const delayDefs = useMemo(
    () => [
      {
        key: 'firstCallHours',
        label: t('analytics.conf.kpi.firstCall'),
        color: 'var(--chart-orange)',
      },
    ],
    [t],
  )

  const rateData = useMemo(
    () =>
      series.map((p) => ({
        day: p.day,
        confirmationRate:
          (p as { confirmationRate?: number | null }).confirmationRate ??
          (Number(p.orders ?? 0)
            ? Math.round((Number(p.confirmed ?? 0) / Number(p.orders)) * 1000) / 10
            : null),
      })),
    [series],
  )
  const delayData = useMemo(
    () =>
      series.map((p) => ({
        day: p.day,
        firstCallHours: (p as { firstCallHours?: number | null }).firstCallHours ?? null,
      })),
    [series],
  )

  return (
    <>
      <div className={KPI_GRID}>
        <AnalyticsKpi
          label={t('analytics.conf.count.prospects')}
          value={prospects.value}
          delta={prospects.delta}
          kind="count"
          series={sparkFromSeries(series, compareSeries, 'orders')}
          staggerIndex={0}
        />
        <AnalyticsKpi
          label={t('analytics.kpi.confirmationRate')}
          value={confirmation.value}
          delta={confirmation.delta}
          kind="pct"
          series={rateSpark(series, compareSeries, 'confirmed', 'orders')}
          staggerIndex={1}
        />
        <AnalyticsKpi
          label={t('analytics.col.confirmed')}
          value={confirmed.value}
          delta={confirmed.delta}
          kind="count"
          series={sparkFromSeries(series, compareSeries, 'confirmed')}
          staggerIndex={2}
        />
        <AnalyticsKpi
          label={t('analytics.kpi.deliveryRate')}
          value={delivery.value}
          delta={delivery.delta}
          kind="pct"
          series={rateSpark(series, compareSeries, 'delivered', 'confirmed')}
          staggerIndex={3}
        />
        <AnalyticsKpi
          label={t('analytics.conf.kpi.firstCall')}
          value={firstCall.value}
          delta={firstCall.delta}
          kind="duration"
          invert
          series={series.map((p) => ({
            day: p.day,
            value: (p as { firstCallHours?: number | null }).firstCallHours ?? null,
            compare: null,
          }))}
          staggerIndex={4}
        />
        <AnalyticsKpi
          label={t('analytics.conf.kpi.conversion')}
          value={conversion.value}
          delta={conversion.delta}
          kind="pct"
          series={rateSpark(series, compareSeries, 'delivered', 'orders')}
          staggerIndex={5}
        />
      </div>

      <ChartGrid>
        <ChartCard
          title={t('analytics.conf.chart.rateTitle')}
          series={rateSeriesDefs}
          data={rateData as unknown as Array<Record<string, unknown>>}
          emptyMessage={t('analyticsUi.empty.period')}
          exportName="analytics-conf-rate"
        >
          {({ hiddenKeys }) => (
            <ChartLine
              data={rateData as unknown as Array<Record<string, unknown>>}
              series={rateSeriesDefs}
              locale={locale}
              rangeDays={rangeDays}
              hiddenKeys={hiddenKeys}
              lightTooltip
            />
          )}
        </ChartCard>
        <ChartCard
          title={t('analytics.conf.chart.outcomesTitle')}
          series={outcomeDefs}
          data={series as unknown as Array<Record<string, unknown>>}
          emptyMessage={t('analyticsUi.empty.period')}
          exportName="analytics-conf-outcomes"
        >
          {({ hiddenKeys }) => (
            <ChartStackedBar
              data={series as unknown as Array<Record<string, unknown>>}
              series={outcomeDefs}
              locale={locale}
              rangeDays={rangeDays}
              hiddenKeys={hiddenKeys}
            />
          )}
        </ChartCard>
      </ChartGrid>

      <ChartCard
        title={t('analytics.conf.chart.firstCallTitle')}
        series={delayDefs}
        data={delayData as unknown as Array<Record<string, unknown>>}
        emptyMessage={t('analyticsUi.empty.period')}
        exportName="analytics-conf-first-call"
      >
        {({ hiddenKeys }) => (
          <ChartLine
            data={delayData as unknown as Array<Record<string, unknown>>}
            series={delayDefs}
            locale={locale}
            rangeDays={rangeDays}
            hiddenKeys={hiddenKeys}
            lightTooltip
          />
        )}
      </ChartCard>

      <AnalyticsSection
        title={t('analytics.section.agents')}
        onExport={() => onExport('agents')}
      >
        <ReportTable
          rows={agents}
          columns={agentCols}
          rowKey={(r) => r.userId}
          pageSize={20}
          emptyTitle={t('analyticsUi.empty.period')}
          aria-label={t('analytics.section.agents')}
          drawerTitle={(r) => r.name}
          drawerFields={[
            { label: t('analytics.col.calls'), value: (r) => formatCount(r.calls) },
            { label: t('analytics.col.confirmed'), value: (r) => formatCount(r.confirmed) },
            {
              label: t('analytics.kpi.confirmationRate'),
              value: (r) => (r.confirmationRate == null ? '—' : formatPct(r.confirmationRate)),
            },
            { label: t('analytics.conf.count.cancelled'), value: (r) => formatCount(r.cancelled) },
            { label: t('analytics.conf.col.unreachable'), value: (r) => formatCount(r.unreachable) },
            { label: t('analytics.conf.col.recall'), value: (r) => formatCount(r.recall) },
            { label: t('analytics.col.delivered'), value: (r) => formatCount(r.delivered) },
            {
              label: t('analytics.col.deliveryRate'),
              value: (r) =>
                r.deliveryRateOfConfirmed == null ? '—' : formatPct(r.deliveryRateOfConfirmed),
            },
            { label: t('analyticsUi.col.score'), value: (r) => formatCount(r.score) },
          ]}
        />
      </AnalyticsSection>
    </>
  )
}

type PresenceMemberRow = {
  id: string
  name: string
  status: string
  onlineMinutes: number
  pauseMinutes: number
  daysActive: number
  avgDailyMinutes: number
  lastSeen: string | null
}

function PresenceReport({
  data,
  onExport,
  t,
}: {
  data: Record<string, unknown>
  onExport: (t: string) => void
  t: TFn
}) {
  const weekdays = [0, 1, 2, 3, 4, 5, 6].map((i) =>
    t(`analytics.presence.wd.${i}` as MessageKey),
  )
  const onlineNow = kpiVal(data, 'onlineNow')
  const activeAgents = kpiVal(data, 'activeAgents')
  const totalOnline = kpiVal(data, 'totalOnlineMinutes')
  const avgOnline = kpiVal(data, 'avgOnlineMinutes')
  const pauseShare = kpiVal(data, 'pauseShare')
  const peakHour = kpiVal(data, 'peakHour')
  const series = (Array.isArray(data.series) ? data.series : []) as Array<{
    day: string
    onlineMinutes?: number
    activeAgents?: number
  }>
  const heatmap = asRows(data.heatmap) as Array<{ weekday: number; hour: number; minutes: number }>
  const online = asRows(data.online) as Array<{
    userId: string
    name: string
    status: string
    since: string
  }>
  const heatMap = useMemo(() => {
    const m = new Map<string, number>()
    for (const c of heatmap) m.set(`${c.weekday}|${c.hour}`, Number(c.minutes ?? 0))
    return m
  }, [heatmap])
  const maxMin = Math.max(1, ...heatmap.map((h) => Number(h.minutes ?? 0)), 1)

  const members: PresenceMemberRow[] = useMemo(
    () =>
      asRows(data.members).map((m) => ({
        id: String(m.id ?? ''),
        name: String(m.name ?? '—'),
        status: String(m.status ?? 'OFFLINE'),
        onlineMinutes: Number(m.onlineMinutes ?? 0),
        pauseMinutes: Number(m.pauseMinutes ?? 0),
        daysActive: Number(m.daysActive ?? 0),
        avgDailyMinutes: Number(m.avgDailyMinutes ?? 0),
        lastSeen: m.lastSeen != null ? String(m.lastSeen) : null,
      })),
    [data.members],
  )

  const cols: Array<ReportColumn<PresenceMemberRow>> = useMemo(
    () => [
      {
        id: 'name',
        header: t('analytics.col.agent'),
        cell: (r) => r.name,
        sortValue: (r) => r.name,
      },
      {
        id: 'status',
        header: t('analytics.presence.col.status'),
        cell: (r) => r.status,
        sortValue: (r) => r.status,
      },
      {
        id: 'onlineMinutes',
        header: t('analytics.presence.col.online'),
        align: 'end',
        primary: true,
        cell: (r) => formatCount(r.onlineMinutes),
        sortValue: (r) => r.onlineMinutes,
      },
      {
        id: 'pauseMinutes',
        header: t('analytics.presence.col.pause'),
        align: 'end',
        cell: (r) => formatCount(r.pauseMinutes),
        sortValue: (r) => r.pauseMinutes,
      },
      {
        id: 'daysActive',
        header: t('analytics.presence.col.days'),
        align: 'end',
        cell: (r) => formatCount(r.daysActive),
        sortValue: (r) => r.daysActive,
      },
      {
        id: 'avgDaily',
        header: t('analytics.presence.col.avgDaily'),
        align: 'end',
        cell: (r) => formatCount(r.avgDailyMinutes),
        sortValue: (r) => r.avgDailyMinutes,
      },
    ],
    [t],
  )

  const onlineSpark = series.map((p) => ({
    day: p.day,
    value: p.onlineMinutes ?? null,
    compare: null as number | null,
  }))
  const agentsSpark = series.map((p) => ({
    day: p.day,
    value: p.activeAgents ?? null,
    compare: null as number | null,
  }))

  return (
    <>
      <div className={KPI_GRID}>
        <AnalyticsKpi
          label={t('analytics.presence.kpi.onlineNow')}
          value={onlineNow.value}
          delta={onlineNow.delta}
          kind="count"
          staggerIndex={0}
        />
        <AnalyticsKpi
          label={t('analytics.presence.kpi.active')}
          value={activeAgents.value}
          delta={activeAgents.delta}
          kind="count"
          series={agentsSpark}
          staggerIndex={1}
        />
        <AnalyticsKpi
          label={t('analytics.presence.kpi.totalOnline')}
          value={totalOnline.value}
          delta={totalOnline.delta}
          kind="count"
          series={onlineSpark}
          staggerIndex={2}
        />
        <AnalyticsKpi
          label={t('analytics.presence.kpi.avgOnline')}
          value={avgOnline.value}
          delta={avgOnline.delta}
          kind="count"
          staggerIndex={3}
        />
        <AnalyticsKpi
          label={t('analytics.presence.kpi.pauseShare')}
          value={pauseShare.value}
          delta={pauseShare.delta}
          kind="pct"
          invert
          staggerIndex={4}
        />
        <AnalyticsKpi
          label={t('analytics.presence.kpi.peakHour')}
          value={peakHour.value}
          delta={peakHour.delta}
          kind="count"
          staggerIndex={5}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_280px]">
        <AnalyticsSection
          title={t('analytics.section.presenceHeatmap')}
          tip={t('analytics.presence.heatmap.tip')}
          onExport={() => onExport('heatmap')}
        >
          {heatmap.length === 0 ? (
            <p className="text-body-md text-content-secondary">{t('analyticsUi.empty.period')}</p>
          ) : (
            <div className="overflow-x-auto">
              <div
                className="inline-grid gap-0.5"
                style={{ gridTemplateColumns: `40px repeat(24, minmax(24px, 1fr))` }}
              >
                <div />
                {Array.from({ length: 24 }, (_, h) => (
                  <div
                    key={`h${h}`}
                    className="flex h-6 min-w-6 items-center justify-center text-details text-content-secondary"
                  >
                    {h % 3 === 0 ? h : ''}
                  </div>
                ))}
                {weekdays.map((label, wd) => (
                  <div key={label} className="contents">
                    <div className="flex h-6 items-center text-details text-content-secondary">{label}</div>
                    {Array.from({ length: 24 }, (_, hour) => {
                      const minutes = heatMap.get(`${wd}|${hour}`) ?? 0
                      const opacity = minutes / maxMin
                      return (
                        <div
                          key={`${wd}-${hour}`}
                          className="min-h-6 min-w-6 rounded-sm"
                          style={{
                            background:
                              minutes > 0
                                ? `color-mix(in oklab, var(--chart-blue) ${Math.max(12, Math.round(opacity * 100))}%, transparent)`
                                : 'var(--surface-secondary)',
                          }}
                          title={`${label} ${hour}h — ${formatCount(minutes)} min`}
                        />
                      )
                    })}
                  </div>
                ))}
              </div>
            </div>
          )}
        </AnalyticsSection>

        <AnalyticsSection title={t('analytics.presence.onlineNow')}>
          {online.length === 0 ? (
            <p className="text-body-md text-content-secondary">{t('analyticsUi.empty.period')}</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {online.map((o) => (
                <li
                  key={o.userId}
                  className="flex items-center justify-between gap-2 rounded-lg border border-surface-border px-3 py-2"
                >
                  <span className="truncate text-body-md text-content">{o.name}</span>
                  <span className="shrink-0 text-details text-content-secondary">{o.status}</span>
                </li>
              ))}
            </ul>
          )}
        </AnalyticsSection>
      </div>

      <AnalyticsSection title={t('analytics.presence.members')} onExport={() => onExport('members')}>
        <ReportTable
          rows={members}
          columns={cols}
          rowKey={(r) => r.id}
          emptyTitle={t('analyticsUi.empty.period')}
          aria-label={t('analytics.presence.members')}
          drawerTitle={(r) => r.name}
          drawerFields={[
            { label: t('analytics.presence.col.status'), value: (r) => r.status },
            { label: t('analytics.presence.col.online'), value: (r) => formatCount(r.onlineMinutes) },
            { label: t('analytics.presence.col.pause'), value: (r) => formatCount(r.pauseMinutes) },
            { label: t('analytics.presence.col.days'), value: (r) => formatCount(r.daysActive) },
            { label: t('analytics.presence.col.avgDaily'), value: (r) => formatCount(r.avgDailyMinutes) },
            {
              label: t('analytics.presence.col.lastSeen'),
              value: (r) => (r.lastSeen ? r.lastSeen.slice(0, 16).replace('T', ' ') : '—'),
            },
          ]}
        />
      </AnalyticsSection>
    </>
  )
}

type DeliverySeg = 'carrier' | 'zone'
type DeliveryRow = {
  id: string
  name: string
  shipped: number
  delivered: number
  returned: number
  deliveryRate: number | null
  returnRate: number | null
  revenue: number | null
  cost: number | null
}

function DeliveryReport({
  data,
  onExport,
  t,
}: {
  data: Record<string, unknown>
  onExport: (t: string) => void
  t: TFn
}) {
  const { locale } = useI18n()
  const govLabel = useGovernorateLabel()
  const [seg, setSeg] = useState<DeliverySeg>('carrier')
  const delivered = kpiVal(data, 'delivered')
  const delivery = kpiVal(data, 'deliveryRate')
  const returns = kpiVal(data, 'returnRate')
  const avgCost = kpiVal(data, 'avgCost')
  const sameDay = kpiVal(data, 'sameDayShipRate')
  const blocked = kpiVal(data, 'blockedCount')
  const series = (Array.isArray(data.series) ? data.series : []) as Array<
    DashboardSeriesPoint & { deliveryRate?: number | null; returnRate?: number | null }
  >
  const compareSeries = (Array.isArray(data.compareSeries) ? data.compareSeries : undefined) as
    | DashboardSeriesPoint[]
    | undefined

  const rows: DeliveryRow[] = useMemo(() => {
    if (seg === 'carrier') {
      return asRows(data.carriers).map((c, i) => ({
        id: String(c.carrier ?? c.name ?? i),
        name: String(c.name ?? c.carrier ?? '—'),
        shipped: Number(c.shipped ?? c.handed ?? 0),
        delivered: Number(c.delivered ?? 0),
        returned: Number(c.returned ?? 0),
        deliveryRate: c.deliveryRate != null ? Number(c.deliveryRate) : null,
        returnRate: c.returnRate != null ? Number(c.returnRate) : null,
        revenue: null,
        cost: null,
      }))
    }
    return asRows(data.zones).map((z, i) => {
      const raw = String(z.governorate ?? z.name ?? '—')
      const shipped = Number(z.orders ?? z.count ?? 0)
      const deliveredN = Number(z.delivered ?? 0)
      const returnedN = Number(z.returned ?? 0)
      return {
        id: raw || String(i),
        name: govLabel(raw),
        shipped,
        delivered: deliveredN,
        returned: returnedN,
        deliveryRate: z.deliveryRate != null ? Number(z.deliveryRate) : null,
        returnRate: z.returnRate != null ? Number(z.returnRate) : null,
        revenue: z.revenue != null ? Number(z.revenue) : null,
        cost: z.cost != null ? Number(z.cost) : null,
      }
    })
  }, [data.carriers, data.zones, govLabel, seg])

  const cols: Array<ReportColumn<DeliveryRow>> = useMemo(
    () => [
      {
        id: 'name',
        header: seg === 'carrier' ? t('analytics.col.carrier') : t('analytics.col.governorate'),
        cell: (r) => r.name,
        sortValue: (r) => r.name,
      },
      {
        id: 'shipped',
        header: seg === 'carrier' ? t('analytics.col.shipped') : t('analytics.col.orders'),
        align: 'end',
        cell: (r) => formatCount(r.shipped),
        sortValue: (r) => r.shipped,
      },
      {
        id: 'delivered',
        header: t('analytics.col.delivered'),
        align: 'end',
        cell: (r) => formatCount(r.delivered),
        sortValue: (r) => r.delivered,
      },
      {
        id: 'deliveryRate',
        header: t('analytics.col.deliveryRate'),
        align: 'end',
        primary: true,
        cell: (r) => (r.deliveryRate == null ? '—' : formatPct(r.deliveryRate)),
        sortValue: (r) => r.deliveryRate,
      },
      {
        id: 'returnRate',
        header: t('analytics.col.returnRate'),
        align: 'end',
        cell: (r) => (r.returnRate == null ? '—' : formatPct(r.returnRate)),
        sortValue: (r) => r.returnRate,
      },
      {
        id: 'cost',
        header: t('analytics.col.cost'),
        align: 'end',
        cell: (r) => (r.cost == null ? '—' : formatMoneyTable(r.cost)),
        sortValue: (r) => r.cost,
      },
    ],
    [seg, t],
  )

  const rateDefs = useMemo(
    () => [
      { key: 'deliveryRate', label: t('analytics.col.deliveryRate'), color: 'var(--chart-green)' },
      { key: 'returnRate', label: t('analytics.col.returnRate'), color: 'var(--chart-status-return)' },
    ],
    [t],
  )
  const volumeDefs = useMemo(
    () => [
      { key: 'delivered', label: t('analytics.col.delivered'), color: 'var(--chart-green)' },
      { key: 'returned', label: t('analytics.col.returned'), color: 'var(--chart-status-return)' },
    ],
    [t],
  )
  const rateData = useMemo(
    () =>
      series.map((p) => ({
        day: p.day,
        deliveryRate: p.deliveryRate ?? null,
        returnRate: p.returnRate ?? null,
      })),
    [series],
  )
  const volumeData = useMemo(
    () =>
      series.map((p) => ({
        day: p.day,
        delivered: Number(p.delivered ?? 0),
        returned: Number(p.returned ?? 0),
      })),
    [series],
  )

  return (
    <>
      <div className={KPI_GRID}>
        <AnalyticsKpi
          label={t('analytics.col.delivered')}
          value={delivered.value}
          delta={delivered.delta}
          kind="count"
          series={sparkFromSeries(series, compareSeries, 'delivered')}
          staggerIndex={0}
        />
        <AnalyticsKpi
          label={t('analytics.kpi.deliveryRate')}
          value={delivery.value}
          delta={delivery.delta}
          kind="pct"
          series={rateSpark(series, compareSeries, 'delivered', 'confirmed')}
          staggerIndex={1}
        />
        <AnalyticsKpi
          label={t('analytics.kpi.returnRate')}
          value={returns.value}
          delta={returns.delta}
          kind="pct"
          invert
          series={returnRateSpark(series, compareSeries)}
          staggerIndex={2}
        />
        <AnalyticsKpi
          label={t('analytics.kpi.avgDeliveryCost')}
          value={avgCost.value}
          delta={avgCost.delta}
          kind="money"
          staggerIndex={3}
        />
        <AnalyticsKpi
          label={t('analytics.kpi.sameDayShip')}
          value={sameDay.value}
          delta={sameDay.delta}
          kind="pct"
          staggerIndex={4}
        />
        <AnalyticsKpi
          label={t('analytics.kpi.blocked')}
          value={blocked.value}
          delta={blocked.delta}
          kind="count"
          invert
          staggerIndex={5}
        />
      </div>

      <ChartGrid>
        <ChartCard
          title={t('analytics.delivery.chart.rates')}
          series={rateDefs}
          data={rateData as unknown as Array<Record<string, unknown>>}
          emptyMessage={t('analyticsUi.empty.period')}
          exportName="analytics-delivery-rates"
        >
          {({ hiddenKeys }) => (
            <ChartLine
              data={rateData as unknown as Array<Record<string, unknown>>}
              series={rateDefs}
              locale={locale}
              rangeDays={rateData.length}
              hiddenKeys={hiddenKeys}
              lightTooltip
            />
          )}
        </ChartCard>
        <ChartCard
          title={t('analytics.delivery.chart.volume')}
          series={volumeDefs}
          data={volumeData as unknown as Array<Record<string, unknown>>}
          emptyMessage={t('analyticsUi.empty.period')}
          exportName="analytics-delivery-volume"
        >
          {({ hiddenKeys }) => (
            <ChartStackedBar
              data={volumeData as unknown as Array<Record<string, unknown>>}
              series={volumeDefs}
              locale={locale}
              rangeDays={volumeData.length}
              hiddenKeys={hiddenKeys}
            />
          )}
        </ChartCard>
      </ChartGrid>

      <AnalyticsSection
        title={t('analytics.delivery.breakdown')}
        onExport={() => onExport(seg === 'carrier' ? 'carriers' : 'zones')}
        actions={
          <AnalyticsSegmented
            value={seg}
            onChange={setSeg}
            aria-label={t('analytics.delivery.breakdown')}
            options={[
              { id: 'carrier' as const, label: t('analytics.col.carrier') },
              { id: 'zone' as const, label: t('analytics.col.governorate') },
            ]}
          />
        }
      >
        <ReportTable
          rows={rows}
          columns={cols}
          rowKey={(r) => r.id}
          emptyTitle={t('analyticsUi.empty.period')}
          aria-label={t('analytics.delivery.breakdown')}
          drawerTitle={(r) => r.name}
          drawerFields={[
            { label: t('analytics.col.shipped'), value: (r) => formatCount(r.shipped) },
            { label: t('analytics.col.delivered'), value: (r) => formatCount(r.delivered) },
            { label: t('analytics.col.returned'), value: (r) => formatCount(r.returned) },
            {
              label: t('analytics.col.deliveryRate'),
              value: (r) => (r.deliveryRate == null ? '—' : formatPct(r.deliveryRate)),
            },
            {
              label: t('analytics.col.returnRate'),
              value: (r) => (r.returnRate == null ? '—' : formatPct(r.returnRate)),
            },
            {
              label: t('analytics.col.revenue'),
              value: (r) => (r.revenue == null ? '—' : formatMoneyTable(r.revenue)),
            },
            {
              label: t('analytics.col.cost'),
              value: (r) => (r.cost == null ? '—' : formatMoneyTable(r.cost)),
            },
          ]}
        />
      </AnalyticsSection>
    </>
  )
}
