import { useEffect, useMemo, useRef, useState, type ComponentType } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  Banknote,
  CheckCircle2,
  CircleDollarSign,
  Coins,
  Package,
  PackageX,
  Percent,
  PieChart,
  RotateCcw,
  ShoppingCart,
  Target,
  TrendingDown,
  TrendingUp,
  Truck,
  UserPlus,
  Users,
  Wallet,
  XCircle,
} from 'lucide-react'

import { getAnalyticsSummary, type AnalyticsSummaryMetrics } from '@/lib/analytics-api'
import { formatMoney, type DisplayCurrency } from '@/lib/format-money'
import { cn } from '@/lib/utils'

import { KPI_ROW_THEMES, KPI_CARD_HOVER_SHELL, type KpiRowTheme } from '@/components/analytics/analytics-dashboard-shared'
import {
  KpiMetricSparklineArea,
  KpiMetricSparklineSkeleton,
} from '@/components/analytics/kpi-metric-sparkline-area'

function formatPct(rate: number): string {
  return `${(rate * 100).toFixed(1)} %`
}

function formatRoas(v: number): string {
  if (!v) return '—'
  return `×${v.toFixed(2)}`
}

function formatMoneySpreadsheet(value: number, currency: DisplayCurrency): string {
  return formatMoney(value, currency)
}

function formatCountSpreadsheet(value: number): string {
  return Math.round(value).toLocaleString('fr-FR')
}

function formatYmd(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function toIsoRange(fromYmd: string, toYmd: string) {
  const from = new Date(fromYmd + 'T00:00:00')
  const to = new Date(toYmd + 'T23:59:59.999')
  return {
    fromIso: Number.isNaN(from.getTime()) ? undefined : from.toISOString(),
    toIso: Number.isNaN(to.getTime()) ? undefined : to.toISOString(),
  }
}

function useCountUp(value: number, durationMs = 800, enabled = true) {
  const [display, setDisplay] = useState(enabled ? 0 : value)
  const prev = useRef(value)

  useEffect(() => {
    if (!enabled) {
      setDisplay(value)
      return
    }
    const from = prev.current
    const to = value
    prev.current = value
    if (from === to) {
      setDisplay(to)
      return
    }
    const start = performance.now()
    let raf = 0
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / durationMs)
      const eased = 1 - (1 - t) ** 3
      setDisplay(from + (to - from) * eased)
      if (t < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [value, durationMs, enabled])

  return display
}

type MetricKey =
  | 'totalLeads'
  | 'leadsValue'
  | 'costPerLead'
  | 'cac'
  | 'confirmedLeads'
  | 'confirmationRate'
  | 'cancelledOrders'
  | 'cancellationRate'
  | 'deliveredOrders'
  | 'deliveryRate'
  | 'returnedOrders'
  | 'returnRate'
  | 'deliveredRevenue'
  | 'confirmedRevenue'
  | 'fcrPct'
  | 'roas'
  | 'aov'
  | 'unitsSold'
  | 'cogs'
  | 'grossMarginPct'
  | 'contributionMarginPct'

type MetricNoticeTone = 'excellent' | 'good' | 'average' | 'poor' | 'critical'

type MetricNotice = { label: string; tone: MetricNoticeTone }

type SpreadsheetMetric = {
  metricKey: MetricKey
  title: string
  subtitle: string
  value: number
  format: (n: number) => string
}

const METRIC_ICONS: Record<MetricKey, ComponentType<{ className?: string }>> = {
  totalLeads: Users,
  leadsValue: CircleDollarSign,
  costPerLead: Coins,
  cac: UserPlus,
  confirmedLeads: CheckCircle2,
  confirmationRate: Percent,
  cancelledOrders: XCircle,
  cancellationRate: XCircle,
  deliveredOrders: Truck,
  deliveryRate: Percent,
  returnedOrders: PackageX,
  returnRate: RotateCcw,
  deliveredRevenue: TrendingUp,
  confirmedRevenue: Banknote,
  fcrPct: Target,
  roas: Target,
  aov: ShoppingCart,
  unitsSold: Package,
  cogs: Wallet,
  grossMarginPct: PieChart,
  contributionMarginPct: PieChart,
}

function metricHigherIsBetter(metricKey: MetricKey): boolean {
  return !['cancellationRate', 'returnRate', 'cac', 'costPerLead', 'cogs'].includes(metricKey)
}

function computeTrendDelta(
  trend: number[],
  higherIsBetter: boolean,
): { rawPct: number; isPositive: boolean; hasData: boolean } {
  if (trend.length < 2) return { rawPct: 0, isPositive: true, hasData: false }
  const mid = Math.floor(trend.length / 2)
  const first =
    trend.slice(0, mid).reduce((a, b) => a + b, 0) / Math.max(1, mid)
  const last =
    trend.slice(mid).reduce((a, b) => a + b, 0) / Math.max(1, trend.length - mid)
  if (first === 0 && last === 0) return { rawPct: 0, isPositive: true, hasData: false }
  const rawPct = first > 0 ? ((last - first) / first) * 100 : last > 0 ? 100 : 0
  const isPositive = higherIsBetter ? rawPct >= 0 : rawPct <= 0
  return { rawPct, isPositive, hasData: true }
}

function metricInsight(
  metricKey: MetricKey,
  value: number,
  summary: AnalyticsSummaryMetrics,
  notice: MetricNotice,
): string | null {
  if (notice.label === '—' || notice.label.startsWith('Stable')) return null
  switch (metricKey) {
    case 'roas':
      return summary.cogsReliable && summary.beRoas != null && summary.beRoas > 0
        ? `${formatRoas(value)} · objectif ${formatRoas(summary.beRoas)}`
        : null
    case 'grossMarginPct':
      return summary.cogsReliable ? `${formatPct(value)} marge · ${notice.label}` : null
    case 'fcrPct':
      return `${formatPct(value)} collecté · ${notice.label}`
    case 'confirmationRate':
    case 'deliveryRate':
      return `${formatPct(value)} · ${notice.label}`
    default:
      return notice.tone === 'excellent' || notice.tone === 'good' ? notice.label : null
  }
}

function metricValueFromSummary(metricKey: MetricKey, s: AnalyticsSummaryMetrics): number {
  switch (metricKey) {
    case 'totalLeads':
      return s.totalLeads
    case 'leadsValue':
      return s.leadsValue ?? 0
    case 'costPerLead':
      return s.costPerLead ?? 0
    case 'cac':
      return s.cac ?? 0
    case 'unitsSold':
      return s.unitsSold
    case 'cogs':
      return s.totalCogs ?? s.cogs ?? 0
    case 'confirmedLeads':
      return s.confirmedLeads
    case 'confirmationRate':
      return s.confirmationRate
    case 'cancelledOrders':
      return s.cancelledOrders
    case 'cancellationRate':
      return s.cancellationRate
    case 'confirmedRevenue':
      return s.confirmedRevenue ?? 0
    case 'deliveredOrders':
      return s.deliveredOrders
    case 'deliveryRate':
      return s.deliveryRate
    case 'returnedOrders':
      return s.returnedOrders
    case 'returnRate':
      return s.returnRate
    case 'deliveredRevenue':
      return s.deliveredRevenue ?? 0
    case 'fcrPct':
      return s.fcrPct ?? 0
    case 'roas':
      return s.roas ?? 0
    case 'aov':
      return s.aov ?? 0
    case 'grossMarginPct':
      return s.grossMarginPct ?? 0
    case 'contributionMarginPct':
      return s.contributionMarginPct ?? 0
  }
}

function noticeFromScore(score: number, higherIsBetter: boolean): MetricNotice {
  const s = higherIsBetter ? score : 1 - score
  if (s >= 0.85) return { label: 'Excellent', tone: 'excellent' }
  if (s >= 0.65) return { label: 'Bon', tone: 'good' }
  if (s >= 0.45) return { label: 'Moyen', tone: 'average' }
  if (s >= 0.25) return { label: 'Faible', tone: 'poor' }
  return { label: 'Critique', tone: 'critical' }
}

function evaluateMetricNotice(
  metricKey: MetricKey,
  value: number,
  summary: AnalyticsSummaryMetrics,
  trend: number[],
): MetricNotice {
  switch (metricKey) {
    case 'confirmationRate':
      return noticeFromScore(value, true)
    case 'deliveryRate':
      return noticeFromScore(value, true)
    case 'returnRate':
      return noticeFromScore(1 - value, true)
    case 'cancellationRate':
      return noticeFromScore(1 - value, true)
    case 'grossMarginPct':
      if (!summary.cogsReliable) return { label: 'COGS manquant', tone: 'critical' }
      return noticeFromScore(Math.min(1, value / 0.5), true)
    case 'contributionMarginPct':
      return noticeFromScore(Math.min(1, value / 0.4), true)
    case 'fcrPct':
      return noticeFromScore(value, true)
    case 'roas': {
      if (!summary.cogsReliable || summary.beRoas == null || summary.beRoas <= 0) {
        return value >= 2
          ? { label: 'ROAS élevé', tone: 'good' }
          : value >= 1
            ? { label: 'Positif', tone: 'average' }
            : { label: 'Faible', tone: 'poor' }
      }
      const be = summary.beRoas
      if (value >= be * 1.2) return { label: 'Excellent', tone: 'excellent' }
      if (value >= be) return { label: 'Bon', tone: 'good' }
      if (value >= be * 0.7) return { label: 'Moyen', tone: 'average' }
      if (value >= be * 0.4) return { label: 'Faible', tone: 'poor' }
      return { label: 'Critique', tone: 'critical' }
    }
    case 'cac':
    case 'costPerLead': {
      const aov = summary.aov ?? 0
      const ratio = aov > 0 ? value / aov : 1
      return noticeFromScore(1 - Math.min(1, ratio), true)
    }
    case 'cogs': {
      const rev = summary.deliveredRevenue ?? 0
      const total = summary.totalCogs ?? summary.cogs ?? 0
      const ratio = rev > 0 ? total / rev : 0.5
      return noticeFromScore(1 - Math.min(1, ratio), true)
    }
    default:
      break
  }

  if (trend.length >= 2) {
    const first = trend.slice(0, Math.ceil(trend.length / 2)).reduce((a, b) => a + b, 0)
    const last = trend.slice(Math.floor(trend.length / 2)).reduce((a, b) => a + b, 0)
    const delta = first > 0 ? (last - first) / first : last > 0 ? 1 : 0
    const higherIsBetter = !['cancellationRate', 'returnRate', 'cac', 'costPerLead', 'cogs'].includes(metricKey)
    const signed = higherIsBetter ? delta : -delta
    if (signed >= 0.15) return { label: 'En hausse', tone: 'excellent' }
    if (signed >= 0.03) return { label: 'Stable +', tone: 'good' }
    if (signed >= -0.03) return { label: 'Stable', tone: 'average' }
    if (signed >= -0.15) return { label: 'En baisse', tone: 'poor' }
    return { label: 'Critique', tone: 'critical' }
  }

  return { label: '—', tone: 'average' }
}

function periodBuckets(fromYmd: string, toYmd: string, count = 6): { from: string; to: string }[] {
  const from = new Date(fromYmd + 'T00:00:00')
  const to = new Date(toYmd + 'T23:59:59.999')
  const totalMs = to.getTime() - from.getTime()
  if (totalMs <= 0 || Number.isNaN(totalMs)) return [{ from: fromYmd, to: toYmd }]
  const buckets: { from: string; to: string }[] = []
  const step = totalMs / count
  for (let i = 0; i < count; i++) {
    const bStart = new Date(from.getTime() + step * i)
    const bEnd = i === count - 1 ? to : new Date(from.getTime() + step * (i + 1) - 1)
    buckets.push({ from: formatYmd(bStart), to: formatYmd(bEnd) })
  }
  return buckets
}

function AnimatedNumber({
  value,
  format,
  className,
  enabled = true,
}: {
  value: number
  format: (n: number) => string
  className?: string
  enabled?: boolean
}) {
  const n = useCountUp(value, 800, enabled)
  return <span className={className}>{format(n)}</span>
}

function SpreadsheetMetricCard({
  title,
  subtitle,
  value,
  format,
  rowTheme,
  animateReady,
  notice,
  trend,
  metricKey,
  summary,
  trendLoading = false,
  reportingCurrency,
}: SpreadsheetMetric & {
  rowTheme: KpiRowTheme
  animateReady: boolean
  notice: MetricNotice
  trend: number[]
  summary: AnalyticsSummaryMetrics
  trendLoading?: boolean
  reportingCurrency: DisplayCurrency
}) {
  const Icon = METRIC_ICONS[metricKey]
  const higherIsBetter = metricHigherIsBetter(metricKey)
  const trendDelta = computeTrendDelta(trend, higherIsBetter)
  const insight = metricInsight(metricKey, value, summary, notice)
  const showSparkline = trend.length >= 2 || trendLoading

  return (
    <div className={KPI_CARD_HOVER_SHELL}>
      <article
        aria-label={`${title} — ${subtitle}`}
        className={cn('flex h-full flex-col rounded-2xl border p-4', rowTheme.card)}
      >
        <div className="relative z-[1] flex flex-col">
        <div className="flex items-start justify-between gap-2">
          <p className={cn('min-w-0 flex-1 text-[10px] font-semibold uppercase tracking-[0.1em]', rowTheme.label)}>
            {title}
          </p>
          <div className="flex shrink-0 items-start gap-2">
            {showSparkline ? (
              <div className="w-[4.75rem] pt-0.5">
                {trend.length >= 2 ? (
                  <KpiMetricSparklineArea
                    data={trend}
                    stroke={rowTheme.chartStroke}
                    positive={trendDelta.isPositive}
                  />
                ) : (
                  <KpiMetricSparklineSkeleton />
                )}
              </div>
            ) : null}
            <span
              className={cn(
                'flex size-8 shrink-0 items-center justify-center rounded-lg',
                rowTheme.iconWrap,
              )}
            >
              <Icon className={cn('size-4', rowTheme.iconColor)} aria-hidden />
            </span>
          </div>
        </div>

        <AnimatedNumber
        value={value}
        format={format}
        enabled={animateReady}
        className="mt-3 text-left text-[1.65rem] font-bold leading-none tabular-nums tracking-tight text-[var(--brand-black)] dark:text-[var(--brand-white)]"
      />

      {metricKey === 'cogs' &&
      (summary.cogs != null || summary.fulfillmentCost != null || summary.totalCogs != null) ? (
        <p className="mt-2 space-y-0.5 text-[10px] leading-snug text-muted-foreground">
          <span className="block tabular-nums">
            Produit {formatMoney(summary.cogs ?? 0, reportingCurrency)}
          </span>
          <span className="block tabular-nums">
            Fulfillment {formatMoney(summary.fulfillmentCost ?? 0, reportingCurrency)}
          </span>
          <span className="block font-medium tabular-nums text-[var(--brand-black)] dark:text-[var(--brand-white)]">
            = {formatMoney(summary.totalCogs ?? value, reportingCurrency)}
          </span>
        </p>
      ) : null}

      {trendDelta.hasData ? (
        <div className="mt-2 flex flex-wrap items-center gap-1 text-xs">
          {trendDelta.isPositive ? (
            <TrendingUp className="size-3.5 shrink-0 text-emerald-500" aria-hidden />
          ) : (
            <TrendingDown className="size-3.5 shrink-0 text-red-500" aria-hidden />
          )}
          <span
            className={cn(
              'font-semibold tabular-nums',
              trendDelta.isPositive ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400',
            )}
          >
            {trendDelta.rawPct >= 0 ? '+' : ''}
            {trendDelta.rawPct.toFixed(1)}%
          </span>
          <span className="text-[#94A3B8] dark:text-muted-foreground">vs début période</span>
        </div>
      ) : null}

      {insight ? (
        <p className={cn('mt-1.5 flex items-center gap-1 text-[11px] font-medium', rowTheme.insight)}>
          <CheckCircle2 className="size-3 shrink-0" aria-hidden />
          <span className="truncate">{insight}</span>
        </p>
      ) : null}
        </div>
      </article>
    </div>
  )
}

function buildSpreadsheetMetrics(
  summary: AnalyticsSummaryMetrics,
  currency: DisplayCurrency,
): SpreadsheetMetric[] {
  const money = (value: number) => formatMoneySpreadsheet(value, currency)
  return [
    {
      metricKey: 'totalLeads',
      title: 'Total leads',
      subtitle: 'Commandes créées sur la période',
      value: summary.totalLeads,
      format: formatCountSpreadsheet,
    },
    {
      metricKey: 'leadsValue',
      title: 'Valeur leads',
      subtitle: 'Valeur totale des leads',
      value: summary.leadsValue ?? 0,
      format: money,
    },
    {
      metricKey: 'costPerLead',
      title: 'Coût / lead',
      subtitle: 'Pub / total leads',
      value: summary.costPerLead ?? 0,
      format: money,
    },
    {
      metricKey: 'cac',
      title: 'CAC',
      subtitle: 'Pub / total leads',
      value: summary.cac ?? 0,
      format: money,
    },
    {
      metricKey: 'confirmedLeads',
      title: 'Leads confirmés',
      subtitle: 'Commandes confirmées',
      value: summary.confirmedLeads,
      format: formatCountSpreadsheet,
    },
    {
      metricKey: 'confirmationRate',
      title: 'Taux confirmation',
      subtitle: 'Confirmés / total',
      value: summary.confirmationRate,
      format: (n) => formatPct(n),
    },
    {
      metricKey: 'cancelledOrders',
      title: 'Annulations',
      subtitle: 'Commandes annulées',
      value: summary.cancelledOrders,
      format: formatCountSpreadsheet,
    },
    {
      metricKey: 'cancellationRate',
      title: 'Taux annulation',
      subtitle: 'Annulés / confirmés',
      value: summary.cancellationRate,
      format: (n) => formatPct(n),
    },
    {
      metricKey: 'deliveredOrders',
      title: 'Commandes livrées',
      subtitle: 'Total livré sur la période',
      value: summary.deliveredOrders,
      format: formatCountSpreadsheet,
    },
    {
      metricKey: 'deliveryRate',
      title: 'Taux livraison',
      subtitle: 'Livrés / confirmés',
      value: summary.deliveryRate,
      format: (n) => formatPct(n),
    },
    {
      metricKey: 'returnedOrders',
      title: 'Retours',
      subtitle: 'Commandes retournées',
      value: summary.returnedOrders,
      format: formatCountSpreadsheet,
    },
    {
      metricKey: 'returnRate',
      title: 'Taux RTO',
      subtitle: 'Retours / livrés',
      value: summary.returnRate,
      format: (n) => formatPct(n),
    },
    {
      metricKey: 'deliveredRevenue',
      title: 'Revenu livré',
      subtitle: 'Valeur des commandes livrées',
      value: summary.deliveredRevenue ?? 0,
      format: money,
    },
    {
      metricKey: 'confirmedRevenue',
      title: 'Revenu confirmé',
      subtitle: 'Somme confirmés + livrés',
      value: summary.confirmedRevenue ?? 0,
      format: money,
    },
    {
      metricKey: 'fcrPct',
      title: 'FCR %',
      subtitle: 'Revenu livré / valeur leads',
      value: summary.fcrPct ?? 0,
      format: (n) => formatPct(n),
    },
    {
      metricKey: 'roas',
      title: 'ROAS',
      subtitle: 'Retour sur dépenses pub',
      value: summary.roas ?? 0,
      format: formatRoas,
    },
    {
      metricKey: 'aov',
      title: 'AOV',
      subtitle: 'Panier moyen livré',
      value: summary.aov ?? 0,
      format: money,
    },
    {
      metricKey: 'unitsSold',
      title: 'Unités vendues',
      subtitle: 'Quantité totale vendue',
      value: summary.unitsSold,
      format: formatCountSpreadsheet,
    },
    {
      metricKey: 'cogs',
      title: 'COGS total',
      subtitle: 'Produit + fulfillment',
      value: summary.totalCogs ?? summary.cogs ?? 0,
      format: money,
    },
    {
      metricKey: 'grossMarginPct',
      title: 'Marge brute %',
      subtitle: '(Revenu − COGS) / revenu',
      value: summary.grossMarginPct ?? 0,
      format: (n) => (summary.cogsReliable ? formatPct(n) : '—'),
    },
    {
      metricKey: 'contributionMarginPct',
      title: 'Marge contrib. %',
      subtitle: '(Revenu − COGS − pub) / revenu',
      value: summary.contributionMarginPct ?? 0,
      format: (n) => formatPct(n),
    },
  ]
}

export function MetricsSpreadsheetGrid({
  summary,
  animateReady,
  token,
  periodFrom,
  periodTo,
  channelIntegrationId,
  adSpend,
  reportingCurrency,
}: {
  summary: AnalyticsSummaryMetrics
  animateReady: boolean
  token: string
  periodFrom: string
  periodTo: string
  channelIntegrationId: string
  adSpend: number
  reportingCurrency: DisplayCurrency
}) {
  const currency = reportingCurrency
  const metrics = buildSpreadsheetMetrics(summary, currency)

  const trendQ = useQuery({
    queryKey: [
      'analytics',
      'metric-trends',
      periodFrom,
      periodTo,
      channelIntegrationId,
      adSpend,
      reportingCurrency,
    ],
    queryFn: async () => {
      const buckets = periodBuckets(periodFrom, periodTo, 6)
      return Promise.all(
        buckets.map((b) => {
          const range = toIsoRange(b.from, b.to)
          return getAnalyticsSummary(token, {
            channelIntegrationId: channelIntegrationId || undefined,
            from: range.fromIso,
            to: range.toIso,
            adSpend,
            reportingCurrency,
          })
        }),
      )
    },
    staleTime: 60_000,
  })

  const trendByKey = useMemo(() => {
    const rows = trendQ.data ?? []
    const map = new Map<MetricKey, number[]>()
    for (const metric of metrics) {
      map.set(
        metric.metricKey,
        rows.map((row) => metricValueFromSummary(metric.metricKey, row.metrics)),
      )
    }
    return map
  }, [trendQ.data, metrics])

  const rowCount = Math.ceil(metrics.length / 4)

  return (
    <div className="space-y-3 md:space-y-4">
      {Array.from({ length: rowCount }, (_, rowIndex) => {
        const rowTheme = KPI_ROW_THEMES[rowIndex % KPI_ROW_THEMES.length]!
        return (
        <div key={rowIndex} className="grid grid-cols-2 gap-3 py-1.5 md:grid-cols-4 md:gap-4">
          {metrics.slice(rowIndex * 4, rowIndex * 4 + 4).map((metric) => {
            const trend = trendByKey.get(metric.metricKey) ?? []
            const notice = evaluateMetricNotice(metric.metricKey, metric.value, summary, trend)
            return (
              <SpreadsheetMetricCard
                key={metric.metricKey}
                {...metric}
                rowTheme={rowTheme}
                animateReady={animateReady}
                notice={notice}
                trend={trend}
                summary={summary}
                trendLoading={trendQ.isLoading}
                reportingCurrency={reportingCurrency}
              />
            )
          })}
        </div>
        )
      })}
    </div>
  )
}
