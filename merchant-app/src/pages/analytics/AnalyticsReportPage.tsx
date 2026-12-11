import { useStoreScope } from '@/lib/use-store-scope'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useCallback, useMemo, useState, type ReactNode } from 'react'
import { useParams } from 'react-router-dom'
import {
  HelpCircle,
  Package,
  PhoneCall,
  Truck,
  CheckCircle2,
  XCircle,
  Clock,
  RotateCcw,
  ShoppingBag,
  type LucideIcon,
} from 'lucide-react'

import { useAuth } from '@/auth/auth-context'
import { getApiFetchBase } from '@/lib/api-base'
import {
  fetchUpsellOfferAnalytics,
  type UpsellOfferAnalytics,
} from '@/lib/upsell-points-api'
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
import { LoadingCrossfade, ORDER_STATUS_TONE } from '@afterlead/ui'
import {
  AnalyticsSegmented,
  ReportTable,
  type ReportColumn,
  useAnalyticsUrlFilters,
} from '@/components/analytics'
import { AnalyticsFilterBar } from '@/pages/analytics/AnalyticsFilterBar'
import {
  formatCount,
  formatDurationMs,
  formatMoneyTn,
  formatPct,
  formatPct2,
} from '@/pages/analytics/analytics-format'
import { AnalyticsSeriesCharts } from '@/components/charts/analytics-series-charts'
import { chartColorForId, chartStatusColor } from '@/components/charts'
import {
  AnalyticsKpi,
  AnalyticsReportSkeleton,
  AnalyticsSection,
  EmptyHint,
  FunnelChart,
  HorizontalBarList,
  KPI_GRID,
  RatioTabs,
  SortableTable,
} from '@/pages/analytics/analytics-ui'

const PATH_TO_ID: Record<string, AnalyticsReportId> = Object.fromEntries(
  ANALYTICS_REPORTS.map((r) => [r.path, r.id]),
) as Record<string, AnalyticsReportId>

const STATUS_BAR_COLOR: Record<string, string> = {
  green: 'var(--chart-status-delivered)',
  red: 'var(--chart-status-return)',
  amber: 'var(--chart-status-pending)',
  blue: 'var(--chart-status-inDelivery)',
  orange: 'var(--chart-orange)',
  violet: 'var(--chart-status-confirmed)',
  neutral: 'var(--chart-muted)',
}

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

function ProductsReport({
  data,
  onExport,
  t,
}: {
  data: Record<string, unknown>
  onExport: (t: string) => void
  t: TFn
}) {
  const revenue = kpiVal(data, 'revenue')
  const profit = kpiVal(data, 'profit')
  const units = kpiVal(data, 'units')
  const basket = kpiVal(data, 'avgBasket')
  const funnel = data.funnel as {
    created?: number
    confirmed?: number
    shipped?: number
    delivered?: number
    dropoffs?: { createdToConfirmed?: number | null; confirmedToShipped?: number | null; shippedToDelivered?: number | null }
  } | undefined

  return (
    <>
      <div className={KPI_GRID}>
        <AnalyticsKpi label={t('analytics.kpi.revenue')} value={revenue.value} delta={revenue.delta} kind="money" />
        <AnalyticsKpi label={t('analytics.kpi.profit')} value={profit.value} delta={profit.delta} kind="money" />
        <AnalyticsKpi label={t('analytics.kpi.units')} value={units.value} delta={units.delta} kind="count" />
        <AnalyticsKpi label={t('analytics.kpi.avgBasket')} value={basket.value} delta={basket.delta} kind="money" />
      </div>

      <AnalyticsSeriesCharts series={data.series} />

      <AnalyticsSection title={t('analytics.section.funnel')} tip={t('analytics.section.funnel.desc')}>
        <FunnelChart
          steps={[
            { label: t('analytics.funnel.created'), value: funnel?.created ?? 0 },
            {
              label: t('analytics.funnel.confirmed'),
              value: funnel?.confirmed ?? 0,
              dropOff: funnel?.dropoffs?.createdToConfirmed,
            },
            {
              label: t('analytics.funnel.shipped'),
              value: funnel?.shipped ?? 0,
              dropOff: funnel?.dropoffs?.confirmedToShipped,
            },
            {
              label: t('analytics.funnel.delivered'),
              value: funnel?.delivered ?? 0,
              dropOff: funnel?.dropoffs?.shippedToDelivered,
            },
          ]}
        />
      </AnalyticsSection>

      <AnalyticsSection
        title={t('analytics.section.profitability')}
        tip={t('analytics.section.profitability.desc')}
        onExport={() => onExport('profitability')}
      >
        <SortableTable
          columns={[
            { key: 'title', label: t('analytics.col.product'), format: 'text' },
            { key: 'units', label: t('analytics.col.units'), align: 'end', format: 'count' },
            { key: 'revenue', label: t('analytics.col.revenue'), align: 'end', format: 'money' },
            { key: 'profit', label: t('analytics.col.profit'), align: 'end', format: 'money' },
            { key: 'deliveryRate', label: t('analytics.col.deliveryRate'), align: 'end', format: 'pct' },
            { key: 'returnRate', label: t('analytics.col.returnRate'), align: 'end', format: 'pct' },
          ]}
          rows={asRows(data.profitability).map((r) => ({
            ...r,
            profit: r.profit ?? null,
          }))}
        />
      </AnalyticsSection>
    </>
  )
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
  const sell = data.sell as {
    count?: number
    upsell?: { count?: number; pct?: number | null; amount?: number }
    crossSell?: { count?: number; pct?: number | null; amount?: number }
    upgrade?: { count?: number; pct?: number | null; amount?: number }
    downSell?: { count?: number; pct?: number | null; amount?: number }
    addedRevenue?: number
    upsoldReturnRate?: number | null
  } | null
  const timing = data.timing as {
    avgHoursToFirstCall?: number | null
    avgHoursToConfirm?: number | null
  } | null
  const queueDepth = typeof data.queueDepth === 'number' ? data.queueDepth : null
  const hasAgentDetail = Boolean(data.agentId)

  return (
    <>
      <AnalyticsSection title={t('analytics.section.agents')} onExport={() => onExport('agents')}>
        <SortableTable
          columns={[
            { key: 'name', label: t('analytics.col.agent'), format: 'text' },
            { key: 'calls', label: t('analytics.col.calls'), align: 'end', format: 'count' },
            { key: 'confirmed', label: t('analytics.col.confirmed'), align: 'end', format: 'count' },
            { key: 'delivered', label: t('analytics.col.delivered'), align: 'end', format: 'count' },
            { key: 'deliveryRateOfConfirmed', label: t('analytics.col.deliveryRate'), align: 'end', format: 'pct' },
            { key: 'upsellAmount', label: t('analytics.sell.upsell'), align: 'end', format: 'money' },
            { key: 'crossSellAmount', label: t('analytics.sell.crossSell'), align: 'end', format: 'money' },
            { key: 'addedRevenue', label: t('analytics.sell.addedRevenue'), align: 'end', format: 'money' },
          ]}
          rows={asRows(data.agents).map((a) => ({
            ...a,
            name: a.name ?? a.userId,
          }))}
        />
      </AnalyticsSection>

      {!hasAgentDetail ? (
        <EmptyHint messages={[t('analytics.empty.selectAgent')]} />
      ) : (
        <>
          <div className={KPI_GRID}>
            <AnalyticsKpi
              label={t('analytics.timing.firstCall')}
              value={timing?.avgHoursToFirstCall ?? null}
              kind="duration"
            />
            <AnalyticsKpi
              label={t('analytics.timing.confirm')}
              value={timing?.avgHoursToConfirm ?? null}
              kind="duration"
            />
            <AnalyticsKpi label={t('analytics.kpi.queueDepthAgent')} value={queueDepth} kind="count" />
            <AnalyticsKpi label={t('analytics.sell.orders')} value={sell?.count ?? null} kind="count" />
          </div>

          <AnalyticsSection title={t('analytics.section.sellDelta')}>
            <div className={KPI_GRID}>
              <AnalyticsKpi
                label={t('analytics.sell.upsell')}
                value={sell?.upsell?.amount ?? null}
                kind="money"
                hint={
                  <span className="text-body-xs text-neutral-500">
                    {formatCount(sell?.upsell?.count ?? 0)} · {formatPct(sell?.upsell?.pct ?? null)}
                  </span>
                }
              />
              <AnalyticsKpi
                label={t('analytics.sell.crossSell')}
                value={sell?.crossSell?.amount ?? null}
                kind="money"
                hint={
                  <span className="text-body-xs text-neutral-500">
                    {formatCount(sell?.crossSell?.count ?? 0)} · {formatPct(sell?.crossSell?.pct ?? null)}
                  </span>
                }
              />
              <AnalyticsKpi
                label={t('analytics.sell.upgrade')}
                value={sell?.upgrade?.amount ?? null}
                kind="money"
                hint={
                  <span className="text-body-xs text-neutral-500">
                    {formatCount(sell?.upgrade?.count ?? 0)} · {formatPct(sell?.upgrade?.pct ?? null)}
                  </span>
                }
              />
              <AnalyticsKpi
                label={t('analytics.sell.downSell')}
                value={sell?.downSell?.amount ?? null}
                kind="money"
                invert
                hint={
                  <span className="text-body-xs text-neutral-500">
                    {formatCount(sell?.downSell?.count ?? 0)} · {formatPct(sell?.downSell?.pct ?? null)}
                  </span>
                }
              />
              <AnalyticsKpi
                label={t('analytics.sell.addedRevenue')}
                value={sell?.addedRevenue ?? null}
                kind="money"
              />
              <AnalyticsKpi
                label={t('analytics.sell.upsoldReturnRate')}
                value={sell?.upsoldReturnRate ?? null}
                kind="pct"
                invert
              />
            </div>
          </AnalyticsSection>

          <AnalyticsSection title={t('analytics.section.statuses')} onExport={() => onExport('statusBreakdown')}>
            <HorizontalBarList
              items={asRows(data.statusBreakdown).map((r) => {
                const status = String(r.status ?? '')
                const tone = ORDER_STATUS_TONE[status] ?? 'neutral'
                return {
                  ...r,
                  status,
                  label: status,
                  color: chartStatusColor(status) || STATUS_BAR_COLOR[tone],
                }
              })}
            />
          </AnalyticsSection>
        </>
      )}
    </>
  )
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
  return (
    <AnalyticsSection title={t('analytics.section.teams')} onExport={() => onExport('members')}>
      <SortableTable
        columns={[
          { key: 'name', label: t('analytics.col.agent'), format: 'text' },
          { key: 'calls', label: t('analytics.col.calls'), align: 'end', format: 'count' },
          { key: 'confirmed', label: t('analytics.col.confirmed'), align: 'end', format: 'count' },
          { key: 'delivered', label: t('analytics.col.delivered'), align: 'end', format: 'count' },
          { key: 'deliveryRateOfConfirmed', label: t('analytics.col.deliveryRate'), align: 'end', format: 'pct' },
        ]}
        rows={asRows(data.members).map((a) => ({ ...a, name: a.name ?? a.userId }))}
      />
    </AnalyticsSection>
  )
}

function Tip({ text }: { text: string }) {
  return (
    <span className="inline-flex text-neutral-400" title={text}>
      <HelpCircle className="size-3.5" aria-hidden />
      <span className="sr-only">{text}</span>
    </span>
  )
}

function CountIconCard({
  label,
  value,
  icon: Icon,
}: {
  label: string
  value: number
  icon: LucideIcon
}) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-surface-border bg-surface-2 shadow-card px-3 py-3">
      <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300">
        <Icon className="size-4" aria-hidden />
      </span>
      <div className="min-w-0">
        <p className="truncate text-label-sm text-neutral-500">{label}</p>
        <p className="text-chart-value tabular-nums tracking-tight text-neutral-900 dark:text-neutral-50">
          {formatCount(value)}
        </p>
      </div>
    </div>
  )
}

function ConfRateRing({
  label,
  tip,
  value,
  color,
  segments,
}: {
  label: string
  tip: string
  value: number | null
  color: string
  segments?: Array<{ pct: number; color: string }>
}) {
  const pct = value ?? 0
  const r = 36
  const c = 2 * Math.PI * r
  const segs = segments?.length
    ? segments
    : [{ pct: Math.min(100, Math.max(0, pct)), color }]
  let offset = 0
  return (
    <div className="flex flex-col items-center gap-1.5 text-center">
      <div className="relative size-[100px]">
        <svg viewBox="0 0 88 88" className="size-full -rotate-90">
          <circle cx="44" cy="44" r={r} fill="none" strokeWidth="9" className="stroke-neutral-200 dark:stroke-neutral-700" />
          {segs.map((s, i) => {
            const len = (Math.min(100, Math.max(0, s.pct)) / 100) * c
            const el = (
              <circle
                key={i}
                cx="44"
                cy="44"
                r={r}
                fill="none"
                strokeWidth="9"
                strokeLinecap="butt"
                stroke={s.color}
                strokeDasharray={`${len} ${c - len}`}
                strokeDashoffset={-offset}
              />
            )
            offset += len
            return el
          })}
        </svg>
        <span className="absolute inset-0 flex items-center justify-center text-heading-lg tabular-nums text-neutral-900 dark:text-neutral-50">
          {formatPct2(value)}
        </span>
      </div>
      <p className="flex items-center justify-center gap-1 text-[12.5px] font-medium text-neutral-800 dark:text-neutral-100">
        {label}
        <Tip text={tip} />
      </p>
    </div>
  )
}

function UpsellKpi({
  label,
  tip,
  children,
}: {
  label: string
  tip: string
  children: ReactNode
}) {
  return (
    <div className="rounded-xl border border-surface-border bg-surface-2 shadow-card px-3 py-3">
      <p className="mb-1 flex items-center gap-1 text-label-sm text-neutral-500">
        {label}
        <Tip text={tip} />
      </p>
      <div className="text-heading-lg tabular-nums tracking-tight text-neutral-900 dark:text-neutral-50">
        {children}
      </div>
    </div>
  )
}

function PacksOffersSection({ t }: { t: TFn }) {
  const { token } = useAuth()
  const [rows, setRows] = useState<UpsellOfferAnalytics | null>(null)
  useEffect(() => {
    if (!token) return
    let cancelled = false
    void fetchUpsellOfferAnalytics(token)
      .then((res) => {
        if (!cancelled) setRows(res)
      })
      .catch(() => {
        if (!cancelled) setRows(null)
      })
    return () => {
      cancelled = true
    }
  }, [token])
  if (!rows) return null
  const proposed = rows.events
    .filter((e) => e.outcome === 'PROPOSED')
    .reduce((s, e) => s + e._count._all, 0)
  const accepted = rows.events
    .filter((e) => e.outcome === 'ACCEPTED')
    .reduce((s, e) => s + e._count._all, 0)
  const acceptRate = proposed > 0 ? (accepted / proposed) * 100 : null
  return (
    <AnalyticsSection title={t('analytics.packs.section')}>
      <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
        <UpsellKpi label={t('analytics.packs.acceptRate')} tip={t('analytics.packs.acceptRate')}>
          {formatPct2(acceptRate)}
        </UpsellKpi>
        <UpsellKpi label={t('analytics.conf.upsell.offersProposed')} tip={t('analytics.conf.upsell.offersProposed.tip')}>
          {formatCount(proposed)}
        </UpsellKpi>
        <UpsellKpi label={t('analytics.conf.upsell.done')} tip={t('analytics.conf.upsell.done.tip')}>
          {formatCount(accepted)}
        </UpsellKpi>
      </div>
      {rows.packs.length ? (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-left text-body-md">
            <thead>
              <tr className="border-b border-neutral-100 text-body-xs uppercase tracking-wide text-neutral-400 dark:border-neutral-800">
                <th className="px-2 py-1.5 font-medium">{t('analytics.packs.col.pack')}</th>
                <th className="px-2 py-1.5 font-medium">{t('analytics.packs.col.price')}</th>
                <th className="px-2 py-1.5 font-medium">{t('analytics.packs.col.margin')}</th>
                <th className="px-2 py-1.5 font-medium">{t('analytics.packs.col.sold')}</th>
                <th className="px-2 py-1.5 font-medium">{t('analytics.packs.col.buildable')}</th>
                <th className="px-2 py-1.5 font-medium">{t('analytics.packs.col.prepack')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.packs.map((p) => (
                <tr key={p.id} className="border-b border-neutral-50 dark:border-neutral-900">
                  <td className="px-2 py-1.5 font-medium">{p.title}</td>
                  <td className="px-2 py-1.5 tabular-nums">{formatMoneyTn(p.price)}</td>
                  <td className="px-2 py-1.5 tabular-nums">{formatMoneyTn(p.margin)}</td>
                  <td className="px-2 py-1.5 tabular-nums">
                    {formatCount(p.soldQty ?? 0)}
                    {p.soldTnd ? ` · ${formatMoneyTn(p.soldTnd)}` : ''}
                  </td>
                  <td className="px-2 py-1.5 tabular-nums">{formatCount(p.buildable ?? 0)}</td>
                  <td className="px-2 py-1.5 tabular-nums">{formatCount(p.prepackFree)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <EmptyHint messages={[t('packs.empty')]} />
      )}
    </AnalyticsSection>
  )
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
  const [showAllReasons, setShowAllReasons] = useState(false)
  const counts = (data.counts ?? {}) as Record<string, number>
  const rates = (data.rates ?? {}) as Record<string, number | null>
  const upsell = (data.upsell ?? {}) as Record<string, number | null>
  const speed = (data.speed ?? {}) as {
    avgBeforeFirstCallMs?: number | null
    buckets?: Array<{ bucket: string; count: number; pct: number | null }>
  }
  const buckets = speed.buckets ?? asRows(data.speedBuckets)
  const cancelReasons = asRows(data.cancelReasons)
  const coverage = data.cancelReasonCoverage as number | null | undefined
  const lead = (data.leadToDelivered ?? {}) as {
    avgMs?: number | null
    stages?: Array<{ id: string; avgMs: number | null; pct: number | null }>
  }
  const costs = (data.costs ?? {}) as Record<string, number | null | boolean>
  const visibleReasons = showAllReasons ? cancelReasons : cancelReasons.slice(0, 3)

  const countCards: Array<{ key: string; label: MessageKey; icon: LucideIcon }> = [
    { key: 'prospects', label: 'analytics.conf.count.prospects', icon: ShoppingBag },
    { key: 'inProgress', label: 'analytics.conf.count.inProgress', icon: Clock },
    { key: 'cancelled', label: 'analytics.conf.count.cancelled', icon: XCircle },
    { key: 'confirmed', label: 'analytics.conf.count.confirmed', icon: CheckCircle2 },
    { key: 'shipped', label: 'analytics.conf.count.shipped', icon: Package },
    { key: 'outForDelivery', label: 'analytics.conf.count.outForDelivery', icon: Truck },
    { key: 'failedOrReturned', label: 'analytics.conf.count.failedOrReturned', icon: RotateCcw },
    { key: 'delivered', label: 'analytics.conf.count.delivered', icon: PhoneCall },
  ]

  const bucketLabel = (id: string): string => {
    const map: Record<string, MessageKey> = {
      lt15m: 'analytics.conf.speed.lt15m',
      lt60m: 'analytics.conf.speed.lt60m',
      lt3h: 'analytics.conf.speed.lt3h',
      gte3h: 'analytics.conf.speed.gte3h',
    }
    return map[id] ? t(map[id]) : id
  }

  const stageLabel = (id: string): string => {
    const map: Record<string, MessageKey> = {
      confirmation: 'analytics.conf.stage.confirmation',
      prep: 'analytics.conf.stage.prep',
      pickup: 'analytics.conf.stage.pickup',
      delivery: 'analytics.conf.stage.delivery',
    }
    return map[id] ? t(map[id]) : id
  }

  const stageColors = ['var(--chart-orange)', 'var(--chart-magenta)', 'var(--chart-blue)', 'var(--chart-blue-deep)']
  const donutColors = ['var(--chart-blue)', 'var(--chart-blue-deep)', 'var(--chart-indigo)', 'var(--chart-magenta)']
  const speedTotal = buckets.reduce((s, b) => s + Number(b.count ?? 0), 0)

  return (
    <>
      <AnalyticsSection title={t('analytics.conf.section.counts')} onExport={() => onExport('ratesExport')}>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {countCards.map((c) => (
            <CountIconCard
              key={c.key}
              label={t(c.label)}
              value={Number(counts[c.key] ?? 0)}
              icon={c.icon}
            />
          ))}
        </div>
      </AnalyticsSection>

      {(() => {
        const sources = asRows(data.confirmationSources) as Array<{
          id?: string
          prospects?: number
          confirmed?: number
          rate?: number | null
          avgDelayMs?: number | null
        }>
        if (!sources.length) return null
        return (
          <AnalyticsSection title={t('analytics.conf.section.sources')} onExport={() => onExport('ratesExport')}>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {sources.map((s) => {
                const label =
                  s.id === 'shipper'
                    ? t('analytics.conf.source.shipper')
                    : t('analytics.conf.source.afterLead')
                const delay =
                  s.avgDelayMs == null
                    ? '—'
                    : s.avgDelayMs < 60_000
                      ? `${Math.round(s.avgDelayMs / 1000)}s`
                      : `${Math.round(s.avgDelayMs / 60_000)} min`
                return (
                  <div
                    key={String(s.id)}
                    className="rounded-xl border border-neutral-200/80 p-3 dark:border-white/10"
                  >
                    <p className="text-label text-neutral-900 dark:text-neutral-100">{label}</p>
                    <div className="mt-2 grid grid-cols-3 gap-2 text-label-sm text-neutral-600 dark:text-neutral-300">
                      <div>
                        <p className="text-body-xs text-neutral-400">{t('analytics.conf.count.prospects')}</p>
                        <p className="font-medium tabular-nums">{formatCount(Number(s.prospects ?? 0))}</p>
                      </div>
                      <div>
                        <p className="text-body-xs text-neutral-400">{t('analytics.conf.source.rate')}</p>
                        <p className="font-medium tabular-nums">{formatPct2(s.rate ?? null)}</p>
                      </div>
                      <div>
                        <p className="text-body-xs text-neutral-400">{t('analytics.conf.source.delay')}</p>
                        <p className="font-medium tabular-nums">{delay}</p>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          </AnalyticsSection>
        )
      })()}

      <PacksOffersSection t={t} />

      <AnalyticsSection title={t('analytics.conf.section.upsell')} onExport={() => onExport('ratesExport')}>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <UpsellKpi label={t('analytics.conf.upsell.offersProposed')} tip={t('analytics.conf.upsell.offersProposed.tip')}>
            {formatCount(upsell.offersProposed as number)}
          </UpsellKpi>
          <UpsellKpi label={t('analytics.conf.upsell.done')} tip={t('analytics.conf.upsell.done.tip')}>
            {formatCount(upsell.upsellsDone as number)}
          </UpsellKpi>
          <UpsellKpi label={t('analytics.conf.upsell.rate')} tip={t('analytics.conf.upsell.rate.tip')}>
            {formatPct2(upsell.upsellRate)}
          </UpsellKpi>
          <UpsellKpi label={t('analytics.conf.upsell.basketLift')} tip={t('analytics.conf.upsell.basketLift.tip')}>
            {upsell.basketLift == null ? '—' : formatMoneyTn(Number(upsell.basketLift))}
          </UpsellKpi>
          <UpsellKpi label={t('analytics.conf.upsell.revenue')} tip={t('analytics.conf.upsell.revenue.tip')}>
            {formatMoneyTn(Number(upsell.upsellRevenue ?? 0))}
          </UpsellKpi>
          <UpsellKpi label={t('analytics.conf.upsell.caShare')} tip={t('analytics.conf.upsell.caShare.tip')}>
            {formatPct2(upsell.contributionToCa)}
          </UpsellKpi>
          <UpsellKpi label={t('analytics.conf.upsell.deliveryRate')} tip={t('analytics.conf.upsell.deliveryRate.tip')}>
            {formatPct2(upsell.upsellDeliveryRate)}
          </UpsellKpi>
          <UpsellKpi label={t('analytics.conf.upsell.roi')} tip={t('analytics.conf.upsell.roi.tip')}>
            {formatPct2(upsell.upsellRoi)}
          </UpsellKpi>
        </div>
      </AnalyticsSection>

      <AnalyticsSection title={t('analytics.conf.section.rates')} onExport={() => onExport('ratesExport')}>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
          <ConfRateRing
            label={t('analytics.conf.rate.confirmationGlobal')}
            tip={t('analytics.conf.rate.confirmationGlobal.tip')}
            value={rates.confirmationGlobal}
            color="#fc5a31"
            segments={[
              { pct: rates.confirmationGlobal ?? 0, color: '#10b981' },
              { pct: Math.max(0, 100 - (rates.confirmationGlobal ?? 0)), color: '#e5e5e5' },
            ]}
          />
          <ConfRateRing
            label={t('analytics.conf.rate.confirmationAbsolute')}
            tip={t('analytics.conf.rate.confirmationAbsolute.tip')}
            value={rates.confirmationAbsolute}
            color="#f97316"
          />
          <ConfRateRing
            label={t('analytics.conf.rate.deliveryGlobal')}
            tip={t('analytics.conf.rate.deliveryGlobal.tip')}
            value={rates.deliveryGlobal}
            color="#10b981"
          />
          <ConfRateRing
            label={t('analytics.conf.rate.deliveryAbsolute')}
            tip={t('analytics.conf.rate.deliveryAbsolute.tip')}
            value={rates.deliveryAbsolute}
            color="#059669"
          />
          <ConfRateRing
            label={t('analytics.conf.rate.conversionGlobal')}
            tip={t('analytics.conf.rate.conversionGlobal.tip')}
            value={rates.conversionGlobal}
            color="#2563eb"
          />
        </div>
      </AnalyticsSection>

      <AnalyticsSection title={t('analytics.conf.section.speed')} onExport={() => onExport('speedBuckets')}>
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="flex items-center gap-1 text-body-sm text-neutral-500">
              {t('analytics.conf.speed.avgFirst')}
              <Tip text={t('analytics.conf.speed.avgFirst.tip')} />
            </p>
            <p className="text-display-sm tabular-nums">
              {formatDurationMs(speed.avgBeforeFirstCallMs ?? null)}
            </p>
          </div>
          <div className="flex items-center gap-4">
            <div className="relative size-[110px]">
              <svg viewBox="0 0 88 88" className="size-full -rotate-90">
                <circle cx="44" cy="44" r={36} fill="none" strokeWidth="10" className="stroke-neutral-200 dark:stroke-neutral-700" />
                {(() => {
                  const circ = 2 * Math.PI * 36
                  let off = 0
                  return buckets.map((b, i) => {
                    const share = speedTotal ? (Number(b.count) / speedTotal) * 100 : 0
                    const len = (share / 100) * circ
                    const el = (
                      <circle
                        key={String(b.bucket)}
                        cx="44"
                        cy="44"
                        r={36}
                        fill="none"
                        strokeWidth="10"
                        stroke={donutColors[i % donutColors.length]}
                        strokeDasharray={`${len} ${circ - len}`}
                        strokeDashoffset={-off}
                      />
                    )
                    off += len
                    return el
                  })
                })()}
              </svg>
            </div>
            <ul className="space-y-1 text-body-sm">
              {buckets.map((b, i) => (
                <li key={String(b.bucket)} className="flex items-center gap-2">
                  <span
                    className="size-2.5 rounded-full"
                    style={{ background: donutColors[i % donutColors.length] }}
                  />
                  <span className="text-neutral-600 dark:text-neutral-300">{bucketLabel(String(b.bucket))}</span>
                  <span className="tabular-nums text-neutral-500">
                    {formatCount(Number(b.count))}
                    {b.pct != null ? ` · ${formatPct2(Number(b.pct))}` : ''}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </AnalyticsSection>

      <AnalyticsSection title={t('analytics.conf.cancelReasons')} onExport={() => onExport('cancelReasons')}>
        <p className="mb-2 text-body-sm text-neutral-500">
          {t('analytics.conf.cancelReasons.coverage')}: {formatPct2(coverage ?? null)}
        </p>
        <ul className="space-y-2">
          {visibleReasons.map((r) => (
            <li key={String(r.reason)} className="flex items-center justify-between gap-2 text-body-md">
              <span className="truncate font-medium">{String(r.reason)}</span>
              <span className="shrink-0 tabular-nums text-neutral-500">
                {formatCount(Number(r.count))}
                {r.pct != null ? ` · ${formatPct2(Number(r.pct))}` : ''}
              </span>
            </li>
          ))}
        </ul>
        {cancelReasons.length > 3 ? (
          <button
            type="button"
            className="mt-2 text-[12.5px] font-medium text-primary"
            onClick={() => setShowAllReasons((v) => !v)}
          >
            {showAllReasons ? '—' : t('analytics.conf.cancelReasons.seeMore')}
          </button>
        ) : null}
        <p className="mt-3 text-body-xs text-neutral-400">{t('analytics.conf.cancelReasons.aiLater')}</p>
      </AnalyticsSection>

      <AnalyticsSection title={t('analytics.conf.leadToDelivered')} onExport={() => onExport('ratesExport')}>
        <p className="mb-3 text-display-sm tabular-nums">{formatDurationMs(lead.avgMs ?? null)}</p>
        <div className="mb-2 flex h-4 w-full overflow-hidden rounded-full bg-neutral-100 dark:bg-neutral-800">
          {(lead.stages ?? []).map((s, i) => (
            <div
              key={s.id}
              style={{
                width: `${Math.max(0, Number(s.pct ?? 0))}%`,
                background: stageColors[i % stageColors.length],
              }}
              title={`${stageLabel(s.id)}: ${formatDurationMs(s.avgMs)}`}
            />
          ))}
        </div>
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {(lead.stages ?? []).map((s, i) => (
            <li key={s.id} className="text-[12.5px]">
              <span className="mr-1.5 inline-block size-2 rounded-full" style={{ background: stageColors[i % stageColors.length] }} />
              <span className="font-medium">{stageLabel(s.id)}</span>
              <span className="ms-1 tabular-nums text-neutral-500">
                {formatDurationMs(s.avgMs)} · {formatPct2(s.pct)}
              </span>
            </li>
          ))}
        </ul>
      </AnalyticsSection>

      <AnalyticsSection title={t('analytics.conf.costs')} onExport={() => onExport('ratesExport')}>
        <div className="mb-3 flex items-baseline gap-2">
          <p className="text-display-sm tabular-nums">
            {costs.avgPerDelivered == null ? '—' : formatMoneyTn(Number(costs.avgPerDelivered))}
          </p>
          {costs.estimated ? (
            <span className="rounded bg-amber-100 px-1.5 py-0.5 text-body-xs text-amber-800 dark:bg-amber-500/15 dark:text-amber-300">
              {t('analytics.conf.costs.estimated')}
            </span>
          ) : null}
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {(
            [
              ['delivery', 'analytics.conf.costs.delivery'],
              ['returns', 'analytics.conf.costs.returns'],
              ['confirmation', 'analytics.conf.costs.confirmation'],
              ['packing', 'analytics.conf.costs.packing'],
              ['other', 'analytics.conf.costs.other'],
            ] as const
          ).map(([key, label]) => (
            <div key={key} className="rounded-lg bg-neutral-50 px-3 py-2 dark:bg-neutral-800/50">
              <p className="text-body-xs text-neutral-500">{t(label)}</p>
              <p className="text-heading-lg tabular-nums">
                {costs[key] == null || typeof costs[key] === 'boolean'
                  ? '—'
                  : formatMoneyTn(Number(costs[key]))}
              </p>
            </div>
          ))}
        </div>
      </AnalyticsSection>
    </>
  )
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
  const heatmap = asRows(data.heatmap)
  const members = asRows(data.members)
  const nameOf = (id: string) => String(members.find((m) => m.id === id)?.name ?? id)
  const days = [...new Set(heatmap.map((h) => String(h.day)))].sort()
  const userIds = [...new Set(heatmap.map((h) => String(h.userId)))]
  const maxMin = Math.max(1, ...heatmap.map((h) => Number(h.minutes ?? 0)))

  return (
    <AnalyticsSection title={t('analytics.section.presenceHeatmap')} onExport={() => onExport('heatmap')}>
      {heatmap.length === 0 ? (
        <p className="py-8 text-center text-body-md text-neutral-500">{t('analytics.empty.presence')}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-body-xs">
            <thead>
              <tr>
                <th className="px-2 py-1 text-start font-medium text-neutral-500">{t('analytics.col.agent')}</th>
                {days.map((d) => (
                  <th key={d} className="px-1 py-1 font-medium text-neutral-400">
                    {d.slice(5)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {userIds.map((uid) => (
                <tr key={uid}>
                  <td className="truncate px-2 py-1 font-medium">{nameOf(uid)}</td>
                  {days.map((d) => {
                    const cell = heatmap.find((h) => h.userId === uid && h.day === d)
                    const m = Number(cell?.minutes ?? 0)
                    const opacity = m / maxMin
                    return (
                      <td key={d} className="px-0.5 py-0.5">
                        <div
                          className="size-5 rounded-sm"
                          style={{ background: `color-mix(in oklab, #fc5a31 ${Math.round(opacity * 100)}%, transparent)` }}
                          title={`${formatCount(m)} min`}
                        />
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </AnalyticsSection>
  )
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
  const govLabel = useGovernorateLabel()
  const withGovLabel = (row: Record<string, unknown>) =>
    typeof row.governorate === 'string' ? { ...row, governorate: govLabel(row.governorate) } : row
  const avgCost = kpiVal(data, 'avgCost')
  const costShare = kpiVal(data, 'costShareOfRevenue')
  const wasted = kpiVal(data, 'wastedCost')
  const total = kpiVal(data, 'totalSpend')
  const sameDay = kpiVal(data, 'sameDayShipRate')
  const blocked = kpiVal(data, 'blockedCount')

  return (
    <>
      <div className={KPI_GRID}>
        <AnalyticsKpi label={t('analytics.kpi.avgDeliveryCost')} value={avgCost.value} delta={avgCost.delta} kind="money" />
        <AnalyticsKpi label={t('analytics.kpi.costShare')} value={costShare.value} delta={costShare.delta} kind="pct" />
        <AnalyticsKpi label={t('analytics.kpi.wastedCost')} value={wasted.value} delta={wasted.delta} kind="money" invert />
        <AnalyticsKpi label={t('analytics.kpi.totalSpend')} value={total.value} delta={total.delta} kind="money" />
        <AnalyticsKpi label={t('analytics.kpi.sameDayShip')} value={sameDay.value} delta={sameDay.delta} kind="pct" />
        <AnalyticsKpi label={t('analytics.kpi.blocked')} value={blocked.value} delta={blocked.delta} kind="count" invert />
      </div>

      <AnalyticsSection title={t('analytics.section.carriers')} onExport={() => onExport('carriers')}>
        <SortableTable
          columns={[
            { key: 'carrier', label: t('analytics.col.carrier'), format: 'text' },
            { key: 'shipped', label: t('analytics.col.shipped'), align: 'end', format: 'count' },
            { key: 'delivered', label: t('analytics.col.delivered'), align: 'end', format: 'count' },
            { key: 'returned', label: t('analytics.col.returned'), align: 'end', format: 'count' },
            { key: 'deliveryRate', label: t('analytics.col.deliveryRate'), align: 'end', format: 'pct' },
          ]}
          rows={asRows(data.carriers).map((c) => ({
            ...c,
            carrier: c.carrier ?? c.name ?? '—',
          }))}
        />
      </AnalyticsSection>

      <AnalyticsSection title={t('analytics.section.zones')} onExport={() => onExport('zones')}>
        <SortableTable
          columns={[
            { key: 'governorate', label: t('analytics.col.governorate'), format: 'text' },
            { key: 'orders', label: t('analytics.col.orders'), align: 'end', format: 'count' },
            { key: 'deliveryRate', label: t('analytics.col.deliveryRate'), align: 'end', format: 'pct' },
            { key: 'returnRate', label: t('analytics.col.returnRate'), align: 'end', format: 'pct' },
            { key: 'revenue', label: t('analytics.col.revenue'), align: 'end', format: 'money' },
            { key: 'cost', label: t('analytics.col.cost'), align: 'end', format: 'money' },
            { key: 'profit', label: t('analytics.col.profit'), align: 'end', format: 'money' },
          ]}
          rows={asRows(data.zones).map(withGovLabel)}
        />
      </AnalyticsSection>

      <AnalyticsSection title={t('analytics.section.avoidZones')} onExport={() => onExport('avoidZones')}>
        <SortableTable
          columns={[
            { key: 'governorate', label: t('analytics.col.governorate'), format: 'text' },
            { key: 'deliveryRate', label: t('analytics.col.deliveryRate'), align: 'end', format: 'pct' },
            { key: 'returnRate', label: t('analytics.col.returnRate'), align: 'end', format: 'pct' },
          ]}
          rows={asRows(data.avoidZones).map(withGovLabel)}
        />
      </AnalyticsSection>

      <AnalyticsSection title={t('analytics.section.blocked')} onExport={() => onExport('blocked')}>
        <SortableTable
          columns={[
            { key: 'number', label: t('analytics.col.order'), format: 'text' },
            { key: 'status', label: t('analytics.col.status'), format: 'text' },
            { key: 'carrier', label: t('analytics.col.carrier'), format: 'text' },
            { key: 'error', label: t('analytics.col.error'), format: 'text' },
          ]}
          rows={asRows(data.blocked)}
        />
      </AnalyticsSection>
    </>
  )
}
