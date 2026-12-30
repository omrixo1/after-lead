import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { surface } from '@afterlead/ui'

import { ReportTable, type ReportColumn } from '@/components/analytics'
import { MetricCard } from '@/components/analytics/MetricCard'
import { ChartCard, ChartGrid, ChartLine } from '@/components/charts'
import { rateSpark } from '@/lib/analytics-spark'
import { outcomeStyle } from '@/lib/call-outcome-groups'
import { confirmationOutcomeLabel } from '@/lib/confirmation-api'
import type { DashboardSeriesPoint } from '@/lib/dashboard-api'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import {
  formatCount,
  formatDurationMs,
  formatMoneyTn,
  formatPct,
  formatPct2,
} from '@/pages/analytics/analytics-format'
import {
  AnalyticsKpi,
  AnalyticsSection,
  HorizontalBarList,
  KPI_GRID,
} from '@/pages/analytics/analytics-ui'

type TFn = (key: MessageKey, vars?: Record<string, string | number>) => string

function asRows(v: unknown): Array<Record<string, unknown>> {
  return Array.isArray(v) ? (v as Array<Record<string, unknown>>) : []
}

function kpiVal(
  data: Record<string, unknown>,
  key: string,
): { value: number | null; delta: number | null } {
  const raw = (data.kpis as Record<string, { value?: number | null; delta?: number | null }> | undefined)?.[
    key
  ]
  if (!raw) return { value: null, delta: null }
  if (typeof raw === 'object' && 'value' in raw) {
    return { value: raw.value ?? null, delta: raw.delta ?? null }
  }
  return { value: null, delta: null }
}

const FUNNEL: Array<{
  key: string
  labelKey: MessageKey
  tipKey: MessageKey
  href: string
  color: string
}> = [
  {
    key: 'prospects',
    labelKey: 'analytics.conf.count.prospects',
    tipKey: 'analytics.conf.count.prospects.tip',
    href: '/app/orders',
    color: 'var(--chart-blue)',
  },
  {
    key: 'inProgress',
    labelKey: 'analytics.conf.count.inProgress',
    tipKey: 'analytics.conf.count.inProgress.tip',
    href: '/app/orders?status=pending',
    color: 'var(--chart-orange)',
  },
  {
    key: 'cancelled',
    labelKey: 'analytics.conf.count.cancelled',
    tipKey: 'analytics.conf.count.cancelled.tip',
    href: '/app/orders?status=cancelled',
    color: 'var(--chart-muted)',
  },
  {
    key: 'confirmed',
    labelKey: 'analytics.conf.count.confirmed',
    tipKey: 'analytics.conf.count.confirmed.tip',
    href: '/app/orders?status=confirmed',
    color: 'var(--chart-status-confirmed)',
  },
  {
    key: 'shipped',
    labelKey: 'analytics.conf.count.shipped',
    tipKey: 'analytics.conf.count.shipped.tip',
    href: '/app/orders?status=shipped',
    color: 'var(--chart-blue-deep)',
  },
  {
    key: 'outForDelivery',
    labelKey: 'analytics.conf.count.outForDelivery',
    tipKey: 'analytics.conf.count.outForDelivery.tip',
    href: '/app/orders?status=outForDelivery',
    color: 'var(--chart-status-inDelivery)',
  },
  {
    key: 'failedOrReturned',
    labelKey: 'analytics.conf.count.failedOrReturned',
    tipKey: 'analytics.conf.count.failedOrReturned.tip',
    href: '/app/orders?status=deliveryFailed',
    color: 'var(--chart-status-return)',
  },
  {
    key: 'delivered',
    labelKey: 'analytics.conf.count.delivered',
    tipKey: 'analytics.conf.count.delivered.tip',
    href: '/app/orders?status=delivered',
    color: 'var(--chart-status-delivered)',
  },
]

const COST_KEYS = ['delivery', 'confirmation', 'packing', 'other'] as const
type CostKey = (typeof COST_KEYS)[number]

type ConfAgentRow = {
  userId: string
  name: string
  leads: number
  confirmed: number
  absoluteRate: number | null
  firstCallMs: number | null
  upsellsDone: number
  deliveryRateOfConfirmed: number | null
}

/**
 * Analytique → Confirmations — COD reference layout (funnel, rates, speed, upsell,
 * motifs, lead→delivered, cost/order, agents).
 */
export function ConfirmationsReportView({
  data,
  onExport,
  t,
  canSeeCosts = true,
}: {
  data: Record<string, unknown>
  onExport: (table: string) => void
  t: TFn
  canSeeCosts?: boolean
}) {
  const { locale } = useI18n()
  const [costOn, setCostOn] = useState<Record<CostKey, boolean>>({
    delivery: true,
    confirmation: true,
    packing: true,
    other: true,
  })
  const [showAllReasons, setShowAllReasons] = useState(false)

  const series = (Array.isArray(data.series) ? data.series : []) as Array<
    DashboardSeriesPoint & {
      confirmationRate?: number | null
      deliveryRate?: number | null
      conversionRate?: number | null
      firstCallHours?: number | null
    }
  >
  const compareSeries = (Array.isArray(data.compareSeries) ? data.compareSeries : undefined) as
    | DashboardSeriesPoint[]
    | undefined
  const rangeDays = series.length

  const rates = (data.rates as Record<string, number | null> | undefined) ?? {}
  const composition =
    (data.rateComposition as Record<string, Record<string, number>> | undefined) ?? {}
  const upsell = (data.upsell as Record<string, number | null> | undefined) ?? {}
  const speed = (data.speed as {
    avgBeforeFirstCallMs?: number | null
    medianBeforeFirstCallMs?: number | null
    buckets?: Array<{ bucket: string; count: number; pct: number | null }>
  }) ?? {}
  const cancelReasons = asRows(data.cancelReasons)
  const outcomeBreakdown = asRows(data.outcomeBreakdown)
  const coverage =
    data.cancelReasonCoverage != null ? Number(data.cancelReasonCoverage) : null
  const lead = (data.leadToDelivered as {
    avgMs?: number | null
    stages?: Array<{ id: string; avgMs: number | null; pct: number | null }>
  }) ?? {}
  const costs = (data.costs as {
    avgPerDelivered?: number | null
    delivery?: number | null
    confirmation?: number | null
    packing?: number | null
    other?: number | null
    estimated?: boolean
    availability?: Record<string, string>
  }) ?? {}

  const agents: ConfAgentRow[] = useMemo(
    () =>
      asRows(data.agents).map((a) => ({
        userId: String(a.userId ?? a.id ?? a.name ?? ''),
        name: String(a.name ?? '—'),
        leads: Number(a.leads ?? a.calls ?? 0),
        confirmed: Number(a.confirmed ?? 0),
        absoluteRate: a.absoluteRate != null ? Number(a.absoluteRate) : null,
        firstCallMs: a.firstCallMs != null ? Number(a.firstCallMs) : null,
        upsellsDone: Number(a.upsellsDone ?? 0),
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
        id: 'leads',
        header: t('analytics.conf.col.leadsHandled'),
        align: 'end',
        cell: (r) => formatCount(r.leads),
        sortValue: (r) => r.leads,
      },
      {
        id: 'confirmed',
        header: t('analytics.col.confirmed'),
        align: 'end',
        cell: (r) => formatCount(r.confirmed),
        sortValue: (r) => r.confirmed,
      },
      {
        id: 'absoluteRate',
        header: t('analytics.conf.rate.confirmationAbsolute'),
        align: 'end',
        primary: true,
        cell: (r) => (r.absoluteRate == null ? '—' : formatPct2(r.absoluteRate)),
        sortValue: (r) => r.absoluteRate,
      },
      {
        id: 'firstCall',
        header: t('analytics.conf.speed.avgFirst'),
        align: 'end',
        cell: (r) => formatDurationMs(r.firstCallMs),
        sortValue: (r) => r.firstCallMs,
      },
      {
        id: 'upsell',
        header: t('analytics.conf.upsell.done'),
        align: 'end',
        cell: (r) => formatCount(r.upsellsDone),
        sortValue: (r) => r.upsellsDone,
      },
      {
        id: 'delivery',
        header: t('analytics.col.deliveryRate'),
        align: 'end',
        cell: (r) =>
          r.deliveryRateOfConfirmed == null ? '—' : formatPct2(r.deliveryRateOfConfirmed),
        sortValue: (r) => r.deliveryRateOfConfirmed,
      },
    ],
    [t],
  )

  const costParts = COST_KEYS.map((k) => ({
    key: k,
    label: t(`analytics.conf.costs.${k}` as MessageKey),
    value: costOn[k] ? Number(costs[k] ?? 0) : 0,
    raw: costs[k] ?? null,
    color:
      k === 'delivery'
        ? 'var(--chart-blue)'
        : k === 'confirmation'
          ? 'var(--chart-orange)'
          : k === 'packing'
            ? 'var(--chart-indigo)'
            : 'var(--chart-muted)',
    availability: costs.availability?.[k] ?? 'missing',
  }))
  const costTotal = costParts.reduce((s, p) => s + p.value, 0)

  const reasonRows = showAllReasons ? cancelReasons : cancelReasons.slice(0, 5)
  const outcomeRows = outcomeBreakdown.slice(0, showAllReasons ? undefined : 8)
  const stages = lead.stages ?? []

  const reasonLabel = (raw: string) => {
    const labeled = confirmationOutcomeLabel(raw, t)
    if (labeled && labeled !== raw.replace(/_/g, ' ')) return labeled
    return raw
  }

  const rateCards: Array<{
    key: string
    labelKey: MessageKey
    tipKey: MessageKey
    value: number | null
    spark: ReturnType<typeof rateSpark>
    composition: Array<{ key: string; color: string; value: number }>
  }> = [
    {
      key: 'confirmationGlobal',
      labelKey: 'analytics.conf.rate.confirmationGlobal',
      tipKey: 'analytics.conf.rate.confirmationGlobal.tip',
      value: rates.confirmationGlobal ?? kpiVal(data, 'confirmationGlobal').value,
      spark: rateSpark(series, compareSeries, 'confirmedForRate', 'treated'),
      composition: Object.entries(composition.confirmationGlobal ?? {}).map(([k, v]) => ({
        key: k,
        value: Number(v),
        color:
          k === 'confirmed'
            ? 'var(--chart-status-confirmed)'
            : k === 'cancelled'
              ? 'var(--chart-muted)'
              : k === 'inProgress'
                ? 'var(--chart-orange)'
                : k === 'unreachable'
                  ? 'var(--chart-yellow)'
                  : 'var(--chart-indigo)',
      })),
    },
    {
      key: 'confirmationAbsolute',
      labelKey: 'analytics.conf.rate.confirmationAbsolute',
      tipKey: 'analytics.conf.rate.confirmationAbsolute.tip',
      value: rates.confirmationAbsolute ?? null,
      spark: rateSpark(series, compareSeries, 'confirmed', 'orders'),
      composition: Object.entries(composition.confirmationAbsolute ?? {}).map(([k, v]) => ({
        key: k,
        value: Number(v),
        color:
          k === 'confirmed'
            ? 'var(--chart-status-confirmed)'
            : k === 'cancelled'
              ? 'var(--chart-muted)'
              : 'var(--chart-orange)',
      })),
    },
    {
      key: 'deliveryGlobal',
      labelKey: 'analytics.conf.rate.deliveryGlobal',
      tipKey: 'analytics.conf.rate.deliveryGlobal.tip',
      value: rates.deliveryGlobal ?? null,
      spark: rateSpark(series, compareSeries, 'delivered', 'confirmed'),
      composition: Object.entries(composition.deliveryGlobal ?? {}).map(([k, v]) => ({
        key: k,
        value: Number(v),
        color: k === 'delivered' ? 'var(--chart-status-delivered)' : 'var(--chart-blue-deep)',
      })),
    },
    {
      key: 'deliveryAbsolute',
      labelKey: 'analytics.conf.rate.deliveryAbsolute',
      tipKey: 'analytics.conf.rate.deliveryAbsolute.tip',
      value: rates.deliveryAbsolute ?? null,
      spark: rateSpark(series, compareSeries, 'delivered', 'confirmed'),
      composition: Object.entries(composition.deliveryAbsolute ?? {}).map(([k, v]) => ({
        key: k,
        value: Number(v),
        color: k === 'delivered' ? 'var(--chart-status-delivered)' : 'var(--chart-status-return)',
      })),
    },
    {
      key: 'conversionGlobal',
      labelKey: 'analytics.conf.rate.conversionGlobal',
      tipKey: 'analytics.conf.rate.conversionGlobal.tip',
      value: rates.conversionGlobal ?? null,
      spark: rateSpark(series, compareSeries, 'delivered', 'orders'),
      composition: Object.entries(composition.conversionGlobal ?? {}).map(([k, v]) => ({
        key: k,
        value: Number(v),
        color: k === 'delivered' ? 'var(--chart-status-delivered)' : 'var(--chart-muted)',
      })),
    },
  ]

  const upsellTiles: Array<{
    labelKey: MessageKey
    tipKey: MessageKey
    value: string
  }> = [
    {
      labelKey: 'analytics.conf.upsell.offersProposed',
      tipKey: 'analytics.conf.upsell.offersProposed.tip',
      value: upsell.offersProposed == null ? '—' : formatCount(Number(upsell.offersProposed)),
    },
    {
      labelKey: 'analytics.conf.upsell.done',
      tipKey: 'analytics.conf.upsell.done.tip',
      value: upsell.upsellsDone == null ? '—' : formatCount(Number(upsell.upsellsDone)),
    },
    {
      labelKey: 'analytics.conf.upsell.rate',
      tipKey: 'analytics.conf.upsell.rate.tip',
      value: upsell.upsellRate == null ? '—' : formatPct2(Number(upsell.upsellRate)),
    },
    {
      labelKey: 'analytics.conf.upsell.basketLift',
      tipKey: 'analytics.conf.upsell.basketLift.tip',
      value: upsell.basketLift == null ? '—' : formatPct2(Number(upsell.basketLift)),
    },
    {
      labelKey: 'analytics.conf.upsell.revenue',
      tipKey: 'analytics.conf.upsell.revenue.tip',
      value: upsell.upsellRevenue == null ? '—' : formatMoneyTn(Number(upsell.upsellRevenue)),
    },
    {
      labelKey: 'analytics.conf.upsell.caShare',
      tipKey: 'analytics.conf.upsell.caShare.tip',
      value: upsell.contributionToCa == null ? '—' : formatPct2(Number(upsell.contributionToCa)),
    },
    {
      labelKey: 'analytics.conf.upsell.deliveryRate',
      tipKey: 'analytics.conf.upsell.deliveryRate.tip',
      value: upsell.upsellDeliveryRate == null ? '—' : formatPct2(Number(upsell.upsellDeliveryRate)),
    },
    {
      labelKey: 'analytics.conf.upsell.roi',
      tipKey: 'analytics.conf.upsell.roi.tip',
      value:
        upsell.upsellRoi == null
          ? '—'
          : `${new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(Number(upsell.upsellRoi))} ×`,
    },
  ]

  const speedBucketData = (speed.buckets ?? []).map((b) => ({
    bucket: b.bucket,
    [b.bucket]: b.pct ?? 0,
    count: b.count,
    pct: b.pct,
  }))
  // Single-row stacked horizontal bar: one category, four series.
  const speedBarRow = [
    {
      day: 'speed',
      lt15m: speed.buckets?.find((b) => b.bucket === 'lt15m')?.pct ?? 0,
      lt60m: speed.buckets?.find((b) => b.bucket === 'lt60m')?.pct ?? 0,
      lt3h: speed.buckets?.find((b) => b.bucket === 'lt3h')?.pct ?? 0,
      gte3h: speed.buckets?.find((b) => b.bucket === 'gte3h')?.pct ?? 0,
    },
  ]
  const speedSeries = [
    { key: 'lt15m', label: t('analytics.conf.speed.lt15m'), color: 'var(--chart-status-delivered)' },
    { key: 'lt60m', label: t('analytics.conf.speed.lt60m'), color: 'var(--chart-blue)' },
    { key: 'lt3h', label: t('analytics.conf.speed.lt3h'), color: 'var(--chart-orange)' },
    { key: 'gte3h', label: t('analytics.conf.speed.gte3h'), color: 'var(--chart-muted)' },
  ]

  const firstCallSpark = series.map((p) => ({
    day: p.day,
    value: p.firstCallHours ?? null,
    compare: null,
  }))

  return (
    <>
      {/* 1. Funnel strip — 2×4 compact tiles */}
      <section className={cn(surface.card, 'overflow-hidden p-3')}>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {FUNNEL.map((f) => {
            const k = kpiVal(data, f.key)
            const chip =
              k.delta == null
                ? k.value
                  ? t('home.delta.new')
                  : '—'
                : `${k.delta > 0 ? '↑' : '↓'} ${Math.abs(Math.round(k.delta))} %`
            const chipTone =
              k.delta == null
                ? 'bg-surface-secondary text-content-secondary'
                : k.delta >= 0
                  ? 'bg-[color-mix(in_srgb,var(--chart-delta-up)_12%,transparent)] text-[color:var(--chart-delta-up)]'
                  : 'bg-[color-mix(in_srgb,var(--chart-delta-down)_12%,transparent)] text-[color:var(--chart-delta-down)]'
            return (
              <Link
                key={f.key}
                to={f.href}
                title={t(f.tipKey)}
                className="flex flex-col gap-1 rounded-xl border border-surface-border bg-surface-1 px-3 py-2.5 transition-colors hover:bg-black/[0.03] dark:hover:bg-white/[0.04]"
              >
                <span className="text-label text-content">{t(f.labelKey)}</span>
                <span className="text-kpi-value leading-6 text-content">
                  {k.value == null ? '—' : formatCount(k.value)}
                </span>
                <span
                  className={cn(
                    'inline-flex w-fit rounded-full px-2 py-0.5 text-body-xs font-medium tabular-nums',
                    chipTone,
                  )}
                >
                  {chip}
                </span>
              </Link>
            )
          })}
        </div>
      </section>

      {/* 2. Rates — section title + MetricCards directly (no nested card chrome). */}
      <section className="flex flex-col gap-3">
        <h2 className="text-body-md tracking-tight text-neutral-900 dark:text-neutral-50">
          {t('analytics.conf.section.rates')}
        </h2>
        <div className={KPI_GRID}>
          {rateCards.map((r, i) => (
            <AnalyticsKpi
              key={r.key}
              label={t(r.labelKey)}
              definition={t(r.tipKey)}
              value={r.value}
              kind="pct2"
              displayOverride={r.value == null ? '—' : formatPct2(r.value)}
              series={r.spark}
              composition={r.composition}
              staggerIndex={i}
            />
          ))}
        </div>
      </section>

      {/* 3. Speed — section title + cards directly (no nested section card). */}
      <section className="flex flex-col gap-3">
        <h2 className="text-body-md tracking-tight text-neutral-900 dark:text-neutral-50">
          {t('analytics.conf.section.speed')}
        </h2>
        <div className="grid gap-3 lg:grid-cols-2">
          <MetricCard
            title={t('analytics.conf.speed.delayTitle')}
            definition={t('analytics.conf.speed.avgFirst.tip')}
            value={
              speed.avgBeforeFirstCallMs == null
                ? '—'
                : `${formatDurationMs(speed.avgBeforeFirstCallMs)} · med ${formatDurationMs(speed.medianBeforeFirstCallMs ?? null)}`
            }
            series={firstCallSpark}
            sparkKind="ratio"
            rolling={false}
          />
          <div className={cn(surface.card, 'flex flex-col gap-3 p-4')}>
            <h3 className="text-body-md text-content">{t('analytics.conf.speed.buckets')}</h3>
            {speedBucketData.every((b) => !b.count) ? (
              <p className="text-body-sm text-content-secondary">{t('analyticsUi.empty.period')}</p>
            ) : (
              <>
                <div className="flex h-8 w-full overflow-hidden rounded-lg bg-surface-secondary">
                  {speedSeries.map((s) => {
                    const pct = Number(speedBarRow[0]?.[s.key as 'lt15m'] ?? 0)
                    if (pct <= 0) return null
                    return (
                      <span
                        key={s.key}
                        className="flex h-full items-center justify-center text-body-xs font-medium text-white"
                        style={{ width: `${pct}%`, background: s.color }}
                        title={`${s.label}: ${formatPct2(pct)}`}
                      >
                        {pct >= 12 ? formatPct(pct) : ''}
                      </span>
                    )
                  })}
                </div>
                <ul className="flex flex-wrap gap-3 text-details text-content-secondary">
                  {speedSeries.map((s) => {
                    const row = speed.buckets?.find((b) => b.bucket === s.key)
                    return (
                      <li key={s.key} className="inline-flex items-center gap-1.5">
                        <span className="size-2 rounded-full" style={{ background: s.color }} />
                        {s.label}
                        <span className="tabular-nums text-content">
                          {row?.pct == null ? '—' : formatPct2(row.pct)}
                        </span>
                      </li>
                    )
                  })}
                </ul>
              </>
            )}
          </div>
        </div>
      </section>

      {/* 4. Upsell — section title + MetricCards directly (no nested section card). */}
      <section className="flex flex-col gap-3">
        <h2 className="text-body-md tracking-tight text-neutral-900 dark:text-neutral-50">
          {t('analytics.conf.section.upsell')}
        </h2>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {upsellTiles.map((u) => (
            <MetricCard
              key={u.labelKey}
              title={t(u.labelKey)}
              definition={t(u.tipKey)}
              value={u.value}
              series={[]}
              rolling={false}
              className="h-[110px]"
            />
          ))}
        </div>
      </section>

      {/* 5. Outcome breakdown (motifs) */}
      <AnalyticsSection title={t('analytics.conf.outcomeBreakdown')}>
        <div className="space-y-3 p-3 pt-0">
          {outcomeRows.length === 0 ? (
            <p className="text-body-sm text-content-secondary">{t('analytics.conf.outcomeBreakdown.empty')}</p>
          ) : (
            <HorizontalBarList
              items={outcomeRows.map((r) => {
                const outcome = String(r.outcome ?? '')
                return {
                  label: reasonLabel(outcome || '—'),
                  count: Number(r.count ?? 0),
                  pct: r.pct != null ? Number(r.pct) : null,
                  color: outcomeStyle(outcome).cssVar,
                }
              })}
              valueKey="count"
            />
          )}
        </div>
      </AnalyticsSection>

      {/* 6. Cancel reasons */}
      <AnalyticsSection
        title={t('analytics.conf.cancelReasons')}
        tip={
          coverage != null
            ? t('analytics.conf.cancelReasons.coverageLabel', { pct: formatPct2(coverage) })
            : t('analytics.conf.cancelReasons.aiLater')
        }
      >
        <div className="space-y-3 p-3 pt-0">
          <HorizontalBarList
            items={reasonRows.map((r) => ({
              label: reasonLabel(String(r.reason ?? '—')),
              count: Number(r.count ?? 0),
              pct: r.pct != null ? Number(r.pct) : null,
              color: 'var(--chart-orange)',
            }))}
            valueKey="count"
          />
          {cancelReasons.length > 5 ? (
            <button
              type="button"
              className="text-label text-[color:var(--chart-link)]"
              onClick={() => setShowAllReasons((v) => !v)}
            >
              {showAllReasons
                ? t('analytics.conf.cancelReasons.seeLess')
                : t('analytics.conf.cancelReasons.seeMore')}
            </button>
          ) : null}
        </div>
      </AnalyticsSection>

      {/* 7. Lead → delivered */}
      <AnalyticsSection title={t('analytics.conf.leadToDelivered')}>
        <div className="flex flex-col gap-3 p-3 pt-0">
          <p className="text-kpi-value text-content">
            {formatDurationMs(lead.avgMs ?? null)}
          </p>
          <div className="flex h-3 w-full overflow-hidden rounded-full bg-surface-secondary">
            {stages.map((s) => (
              <span
                key={s.id}
                className="h-full"
                style={{
                  width: `${Math.max(0, s.pct ?? 0)}%`,
                  background:
                    s.id === 'confirmation'
                      ? 'var(--chart-status-confirmed)'
                      : s.id === 'prep'
                        ? 'var(--chart-indigo)'
                        : s.id === 'pickup'
                          ? 'var(--chart-orange)'
                          : 'var(--chart-status-delivered)',
                }}
                title={`${t(`analytics.conf.stage.${s.id}` as MessageKey)}: ${formatDurationMs(s.avgMs)}`}
              />
            ))}
          </div>
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {(['confirmation', 'prep', 'pickup', 'delivery'] as const).map((id) => {
              const s = stages.find((x) => x.id === id)
              return (
                <li key={id} className="rounded-lg border border-surface-border px-3 py-2">
                  <p className="text-label text-content-secondary">
                    {t(`analytics.conf.stage.${id}` as MessageKey)}
                  </p>
                  <p className="text-body-md font-medium tabular-nums text-content">
                    {formatDurationMs(s?.avgMs ?? null)}
                  </p>
                </li>
              )
            })}
          </ul>
        </div>
      </AnalyticsSection>

      {/* 7. Cost per delivered */}
      {canSeeCosts ? (
      <AnalyticsSection
        title={t('analytics.conf.costs')}
        tip={t('analytics.conf.costs.tip')}
      >
        <div className="grid gap-4 p-3 pt-0 lg:grid-cols-2">
          <div>
            <p className="text-label text-content-secondary">{t('analytics.conf.costs.avg')}</p>
            <p className="text-kpi-value text-content">
              {costTotal > 0 ? formatMoneyTn(costTotal) : '—'}
              {costs.estimated ? (
                <span className="ms-2 text-details text-content-secondary">
                  ({t('analytics.conf.costs.estimated')})
                </span>
              ) : null}
            </p>
            <div className="mt-3 flex h-3 w-full overflow-hidden rounded-full bg-surface-secondary">
              {costParts
                .filter((p) => p.value > 0)
                .map((p) => (
                  <span
                    key={p.key}
                    className="h-full"
                    style={{
                      width: `${(p.value / (costTotal || 1)) * 100}%`,
                      background: p.color,
                    }}
                  />
                ))}
            </div>
          </div>
          <ul className="space-y-2">
            {costParts.map((p) => (
              <li key={p.key} className="flex items-center justify-between gap-2 text-body-sm">
                <label className="flex min-w-0 items-center gap-2">
                  <input
                    type="checkbox"
                    className="size-3.5 accent-[var(--primary,#fc5a31)]"
                    checked={costOn[p.key]}
                    onChange={(e) =>
                      setCostOn((prev) => ({ ...prev, [p.key]: e.target.checked }))
                    }
                  />
                  <span className="truncate">{p.label}</span>
                  <span className="shrink-0 text-details text-content-secondary">
                    {p.availability === 'ready'
                      ? t('analytics.conf.costs.avail.ready')
                      : p.availability === 'partial'
                        ? t('analytics.conf.costs.avail.partial')
                        : t('analytics.conf.costs.avail.missing')}
                  </span>
                </label>
                <span className="shrink-0 tabular-nums">
                  {p.raw == null ? '—' : formatMoneyTn(Number(p.raw))}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </AnalyticsSection>
      ) : null}

      {/* Daily rate charts */}
      <ChartGrid>
        <ChartCard
          title={t('analytics.conf.chart.rateTitle')}
          series={[
            {
              key: 'confirmationRate',
              label: t('analytics.conf.rate.confirmationGlobal'),
              color: 'var(--chart-blue)',
            },
          ]}
          data={series as unknown as Array<Record<string, unknown>>}
          emptyMessage={t('analyticsUi.empty.period')}
          exportName="analytics-conf-rate"
        >
          {({ hiddenKeys, plotWidth }) => (
            <ChartLine
              data={series.map((p) => ({
                day: p.day,
                confirmationRate: p.confirmationRate ?? null,
              }))}
              series={[
                {
                  key: 'confirmationRate',
                  label: t('analytics.conf.rate.confirmationGlobal'),
                  color: 'var(--chart-blue)',
                },
              ]}
              locale={locale}
              rangeDays={rangeDays}
              hiddenKeys={hiddenKeys} plotWidth={plotWidth}
              lightTooltip
            />
          )}
        </ChartCard>
        <ChartCard
          title={t('analytics.conf.chart.firstCallTitle')}
          series={[
            {
              key: 'firstCallHours',
              label: t('analytics.conf.speed.avgFirst'),
              color: 'var(--chart-orange)',
            },
          ]}
          data={series.map((p) => ({ day: p.day, firstCallHours: p.firstCallHours ?? null }))}
          emptyMessage={t('analyticsUi.empty.period')}
          exportName="analytics-conf-first-call"
        >
          {({ hiddenKeys, plotWidth }) => (
            <ChartLine
              data={series.map((p) => ({ day: p.day, firstCallHours: p.firstCallHours ?? null }))}
              series={[
                {
                  key: 'firstCallHours',
                  label: t('analytics.conf.speed.avgFirst'),
                  color: 'var(--chart-orange)',
                },
              ]}
              locale={locale}
              rangeDays={rangeDays}
              hiddenKeys={hiddenKeys} plotWidth={plotWidth}
              lightTooltip
            />
          )}
        </ChartCard>
      </ChartGrid>

      {/* 8. Agents */}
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
        />
      </AnalyticsSection>
    </>
  )
}
