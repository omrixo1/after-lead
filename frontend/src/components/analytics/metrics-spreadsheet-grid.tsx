import { memo, useEffect, useMemo, useRef, useState, type ComponentType } from 'react'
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
  Users,
  Wallet,
  XCircle,
} from 'lucide-react'

import { getAnalyticsTrends, type AnalyticsAppliedFilters, type AnalyticsReadiness, type AnalyticsSummaryMetrics, type AnalyticsFulfillmentBreakdownRow } from '@/lib/analytics-api'
import { ApiError } from '@/lib/api'
import { AnimatedDualMoney, DualMoney } from '@/components/analytics/dual-money'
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

const FULFILLMENT_RTO_SHORT: Record<AnalyticsFulfillmentBreakdownRow['type'], string> = {
  LIVRAISON_INTERNE: 'interne',
  LIVRAISON_EXTERNE: 'externe',
  FULFILLMENT_CENTER: 'FC',
}

function returnRateBreakdownInsight(summary: AnalyticsSummaryMetrics): string | null {
  const rows = summary.fulfillmentBreakdown ?? []
  if (rows.length < 2) return null
  const parts = rows
    .filter((row) => row.orderCount > 0 || row.returnCount > 0)
    .map((row) => `${FULFILLMENT_RTO_SHORT[row.type]} ${formatPct(row.returnRate)}`)
  return parts.length >= 2 ? `RTO ${parts.join(' · ')}` : null
}

function confirmationRateInsight(summary: AnalyticsSummaryMetrics): string | null {
  if (!summary.confirmationWorkflowActive) return null
  if (summary.codLeads <= 0) return 'File confirmation active — aucun lead COD sur la période'
  if (summary.nonCodLeads > 0) {
    return `${summary.codLeads.toLocaleString('fr-FR')} leads COD · ${summary.nonCodLeads.toLocaleString('fr-FR')} commandes directes`
  }
  return 'Taux basé sur les confirmations agents COD'
}

function formatCountSpreadsheet(value: number): string {
  return Math.round(value).toLocaleString('fr-FR')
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
  | 'costPerDelivery'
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
  isMoney?: boolean
  unavailable?: boolean
  displayOverride?: string
}

const METRIC_ICONS: Record<MetricKey, ComponentType<{ className?: string }>> = {
  totalLeads: Users,
  leadsValue: CircleDollarSign,
  costPerLead: Coins,
  costPerDelivery: Truck,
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
  return !['cancellationRate', 'returnRate', 'costPerLead', 'costPerDelivery', 'cogs'].includes(metricKey)
}

const TREND_NA_THRESHOLD_PCT = 300
const TREND_NA_TOOLTIP = 'Données insuffisantes pour la tendance'

type TrendDelta = {
  rawPct: number
  isPositive: boolean
  hasData: boolean
  insufficientData: boolean
  displayText: string
}

function formatTrendDisplayText(rawPct: number): { displayText: string; insufficientData: boolean } {
  if (Math.abs(rawPct) > TREND_NA_THRESHOLD_PCT) {
    return { displayText: 'N/A', insufficientData: true }
  }
  return {
    displayText: `${rawPct >= 0 ? '+' : ''}${rawPct.toFixed(1)}%`,
    insufficientData: false,
  }
}

function computeTrendDelta(
  trend: number[],
  higherIsBetter: boolean,
): TrendDelta {
  if (trend.length < 2) {
    return { rawPct: 0, isPositive: true, hasData: false, insufficientData: false, displayText: '' }
  }
  const mid = Math.floor(trend.length / 2)
  const first =
    trend.slice(0, mid).reduce((a, b) => a + b, 0) / Math.max(1, mid)
  const last =
    trend.slice(mid).reduce((a, b) => a + b, 0) / Math.max(1, trend.length - mid)
  if (first === 0 && last === 0) {
    return { rawPct: 0, isPositive: true, hasData: false, insufficientData: false, displayText: '' }
  }
  const rawPct = first > 0 ? ((last - first) / first) * 100 : last > 0 ? 100 : 0
  const isPositive = higherIsBetter ? rawPct >= 0 : rawPct <= 0
  const { displayText, insufficientData } = formatTrendDisplayText(rawPct)
  return { rawPct, isPositive, hasData: true, insufficientData, displayText }
}

function deliveryRateCodSampleNotice(summary: AnalyticsSummaryMetrics): string | null {
  const codFunnel = summary.confirmationWorkflowActive && summary.codLeads > 0
  if (!codFunnel) return null
  if (summary.codLeads >= 20) return null
  if (summary.nonCodDeliveredOrders <= summary.codDeliveredOrders) return null
  return `Taux basé sur ${summary.codLeads} leads COD uniquement · ${summary.nonCodDeliveredOrders.toLocaleString('fr-FR')} livraisons directes non incluses`
}

function metricInsight(
  metricKey: MetricKey,
  value: number,
  summary: AnalyticsSummaryMetrics,
  notice: MetricNotice,
  appliedFilters?: AnalyticsAppliedFilters,
): string | null {
  if (
    metricKey === 'cogs' &&
    (!summary.cogsReliable ||
      ((summary.totalCogs ?? summary.cogs ?? 0) === 0 && summary.deliveredOrders > 0))
  ) {
    return null
  }
  if (metricKey === 'returnRate') {
    const breakdown = returnRateBreakdownInsight(summary)
    if (breakdown) return breakdown
  }
  if (metricKey === 'confirmationRate') {
    const codNotice = confirmationRateInsight(summary)
    if (codNotice) return codNotice
  }
  if (notice.label === '—' || notice.label.startsWith('Stable')) return null
  switch (metricKey) {
    case 'roas': {
      const campaignLabel = appliedFilters?.campaignNames?.filter(Boolean).join(', ')
      const roasStr = formatRoas(value)
      if (campaignLabel && summary.cogsReliable && summary.beRoas != null && summary.beRoas > 0) {
        return `${campaignLabel} · ${roasStr} · objectif ${formatRoas(summary.beRoas)}`
      }
      if (summary.cogsReliable && summary.beRoas != null && summary.beRoas > 0) {
        return `${roasStr} · objectif ${formatRoas(summary.beRoas)}`
      }
      return campaignLabel ? `${campaignLabel} · ${roasStr}` : null
    }
    case 'grossMarginPct':
      return summary.cogsReliable ? `${formatPct(value)} marge · ${notice.label}` : null
    case 'fcrPct':
      return `${formatPct(value)} collecté · ${notice.label}`
    case 'confirmationRate':
      if (summary.confirmationRate == null) return null
      return `${formatPct(summary.confirmationRate)} · ${notice.label}`
    case 'deliveryRate':
      return `${formatPct(value)} · ${notice.label}`
    case 'returnRate':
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
    case 'costPerDelivery':
      return s.costPerDelivery ?? 0
    case 'unitsSold':
      return s.unitsSold
    case 'cogs':
      return s.totalCogs ?? s.cogs ?? 0
    case 'confirmedLeads':
      return s.confirmedLeads
    case 'confirmationRate':
      return s.confirmationRate ?? 0
    case 'cancelledOrders':
      return s.cancelledOrders
    case 'cancellationRate':
      return s.cancellationRate ?? 0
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
      if (!summary.confirmationWorkflowActive || summary.confirmationRate == null) {
        return { label: 'Non applicable', tone: 'average' }
      }
      return noticeFromScore(summary.confirmationRate, true)
    case 'deliveryRate':
      return noticeFromScore(value, true)
    case 'returnRate':
      return noticeFromScore(1 - value, true)
    case 'cancellationRate':
      if (!summary.confirmationWorkflowActive || summary.cancellationRate == null) {
        return { label: 'Non applicable', tone: 'average' }
      }
      return noticeFromScore(1 - summary.cancellationRate, true)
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
    case 'costPerLead':
    case 'costPerDelivery': {
      const aov = summary.aov ?? 0
      const ratio = aov > 0 ? value / aov : 1
      return noticeFromScore(1 - Math.min(1, ratio), true)
    }
    case 'cogs': {
      if (
        !summary.cogsReliable ||
        ((summary.totalCogs ?? summary.cogs ?? 0) === 0 && summary.deliveredOrders > 0)
      ) {
        return { label: '—', tone: 'average' }
      }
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
    const higherIsBetter = !['cancellationRate', 'returnRate', 'costPerLead', 'costPerDelivery', 'cogs'].includes(metricKey)
    const signed = higherIsBetter ? delta : -delta
    if (signed >= 0.15) return { label: 'En hausse', tone: 'excellent' }
    if (signed >= 0.03) return { label: 'Stable +', tone: 'good' }
    if (signed >= -0.03) return { label: 'Stable', tone: 'average' }
    if (signed >= -0.15) return { label: 'En baisse', tone: 'poor' }
    return { label: 'Critique', tone: 'critical' }
  }

  return { label: '—', tone: 'average' }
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

const SpreadsheetMetricCard = memo(function SpreadsheetMetricCard({
  title,
  subtitle,
  value,
  format,
  isMoney,
  unavailable,
  displayOverride,
  rowTheme,
  animateReady,
  notice,
  trend,
  metricKey,
  summary,
  trendLoading = false,
  fxRate,
  appliedFilters,
}: SpreadsheetMetric & {
  rowTheme: KpiRowTheme
  animateReady: boolean
  notice: MetricNotice
  trend: number[]
  summary: AnalyticsSummaryMetrics
  trendLoading?: boolean
  fxRate: number | null
  appliedFilters?: AnalyticsAppliedFilters
}) {
  const Icon = METRIC_ICONS[metricKey]
  const higherIsBetter = metricHigherIsBetter(metricKey)
  const trendDelta = computeTrendDelta(trend, higherIsBetter)
  const insight = metricInsight(metricKey, value, summary, notice, appliedFilters)
  const codSampleNotice =
    metricKey === 'deliveryRate' ? deliveryRateCodSampleNotice(summary) : null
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

      {unavailable && displayOverride ? (
        <p className="mt-3 text-left text-[1.65rem] font-bold leading-none tabular-nums tracking-tight text-muted-foreground">
          {displayOverride}
        </p>
      ) : isMoney ? (
        <AnimatedDualMoney
          value={value}
          fxRate={fxRate}
          enabled={animateReady}
          className="mt-3 text-left text-[1.65rem] font-bold leading-none tabular-nums tracking-tight text-[var(--brand-black)] dark:text-[var(--brand-white)]"
        />
      ) : (
        <AnimatedNumber
          value={value}
          format={format}
          enabled={animateReady}
          className="mt-3 text-left text-[1.65rem] font-bold leading-none tabular-nums tracking-tight text-[var(--brand-black)] dark:text-[var(--brand-white)]"
        />
      )}

      <p className="mt-1.5 text-[11px] leading-snug text-muted-foreground">{subtitle}</p>

      {metricKey === 'cogs' &&
      (summary.cogs != null || summary.fulfillmentCost != null || summary.totalCogs != null) ? (
        <p className="mt-2 space-y-0.5 text-[10px] leading-snug text-muted-foreground">
          <span className="block tabular-nums">
            Produit <DualMoney value={summary.cogs ?? 0} fxRate={fxRate} />
          </span>
          <span className="block tabular-nums">
            Fulfillment <DualMoney value={summary.fulfillmentCost ?? 0} fxRate={fxRate} />
          </span>
          {(summary.confirmationCost ?? 0) > 0 ? (
            <span className="block tabular-nums">
              Confirmation <DualMoney value={summary.confirmationCost ?? 0} fxRate={fxRate} />
            </span>
          ) : null}
          <span className="block font-medium tabular-nums text-[var(--brand-black)] dark:text-[var(--brand-white)]">
            = <DualMoney value={summary.totalCogs ?? value} fxRate={fxRate} />
          </span>
        </p>
      ) : null}

      {trendDelta.hasData ? (
        <div className="mt-2 flex flex-wrap items-center gap-1 text-xs">
          {!trendDelta.insufficientData ? (
            trendDelta.isPositive ? (
              <TrendingUp className="size-3.5 shrink-0 text-emerald-500" aria-hidden />
            ) : (
              <TrendingDown className="size-3.5 shrink-0 text-red-500" aria-hidden />
            )
          ) : null}
          <span
            className={cn(
              'font-semibold tabular-nums',
              trendDelta.insufficientData
                ? 'text-muted-foreground'
                : trendDelta.isPositive
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-red-600 dark:text-red-400',
            )}
            title={trendDelta.insufficientData ? TREND_NA_TOOLTIP : undefined}
          >
            {trendDelta.displayText}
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
      {codSampleNotice ? (
        <p
          className="mt-1 text-[10px] leading-snug text-amber-800 dark:text-amber-200"
          role="note"
        >
          {codSampleNotice}
        </p>
      ) : null}
        </div>
      </article>
    </div>
  )
})

const LEAD_METRIC_KEYS = new Set<MetricKey>([
  'totalLeads',
  'leadsValue',
  'costPerLead',
  'costPerDelivery',
  'confirmedLeads',
  'confirmationRate',
  'cancelledOrders',
  'cancellationRate',
])

const MONEY_METRIC_KEYS = new Set<MetricKey>([
  'leadsValue',
  'costPerLead',
  'costPerDelivery',
  'confirmedRevenue',
  'deliveredRevenue',
  'roas',
  'aov',
  'cogs',
  'grossMarginPct',
  'contributionMarginPct',
])

function filterDisplayMetrics(
  metrics: SpreadsheetMetric[],
  summary: AnalyticsSummaryMetrics,
  hideMoney: boolean,
): SpreadsheetMetric[] {
  if (summary.deliveredOrders > 0) {
    return hideMoney
      ? metrics.filter((m) => !MONEY_METRIC_KEYS.has(m.metricKey))
      : metrics
  }
  return metrics.filter((m) => LEAD_METRIC_KEYS.has(m.metricKey))
}

function buildSpreadsheetMetrics(summary: AnalyticsSummaryMetrics): SpreadsheetMetric[] {
  const workflowActive = summary.confirmationWorkflowActive
  const codRatesAvailable =
    workflowActive && summary.codLeads > 0 && summary.confirmationRate != null

  const codFunnel = workflowActive && summary.codLeads > 0

  const totalLeadsSubtitle =
    summary.codLeads > 0
      ? `${summary.codLeads.toLocaleString('fr-FR')} leads COD · ${summary.nonCodLeads.toLocaleString('fr-FR')} commandes directes`
      : 'Commandes créées sur la période'

  return [
    {
      metricKey: 'totalLeads',
      title: 'Total leads',
      subtitle: totalLeadsSubtitle,
      value: summary.totalLeads,
      format: formatCountSpreadsheet,
    },
    {
      metricKey: 'leadsValue',
      title: 'Valeur leads',
      subtitle: 'Valeur totale des leads',
      value: summary.leadsValue ?? 0,
      format: () => '',
      isMoney: true,
    },
    {
      metricKey: 'costPerLead',
      title: 'Coût / lead',
      subtitle: 'Pub / total leads',
      value: summary.costPerLead ?? 0,
      format: () => '',
      isMoney: true,
    },
    {
      metricKey: 'costPerDelivery',
      title: 'Coût / livraison',
      subtitle: '(Pub + fulfillment) / livrées',
      value: summary.costPerDelivery ?? 0,
      format: () => '',
      isMoney: true,
    },
    {
      metricKey: 'confirmedLeads',
      title: workflowActive && summary.codLeads > 0 ? 'Leads confirmés' : 'Commandes confirmées',
      subtitle:
        workflowActive && summary.codLeads > 0
          ? 'Confirmés via module COD'
          : workflowActive
            ? 'File confirmation active — pas de lead COD sur la période'
            : 'Statut commande confirmé ou livré',
      value: summary.confirmedLeads,
      format: formatCountSpreadsheet,
    },
    {
      metricKey: 'confirmationRate',
      title: 'Taux confirmation',
      subtitle: codRatesAvailable
        ? 'Confirmés COD / leads COD'
        : 'Module confirmation non actif',
      value: summary.confirmationRate ?? 0,
      format: (n) => formatPct(n),
      unavailable: !codRatesAvailable,
      displayOverride: 'N/A',
    },
    {
      metricKey: 'cancelledOrders',
      title: workflowActive && summary.codLeads > 0 ? 'Annulations COD' : 'Annulations',
      subtitle:
        workflowActive && summary.codLeads > 0
          ? 'Leads disqualifiés par les agents'
          : 'Commandes annulées',
      value: summary.cancelledOrders,
      format: formatCountSpreadsheet,
    },
    {
      metricKey: 'cancellationRate',
      title:
        workflowActive && summary.codLeads > 0
          ? 'Taux annulation leads'
          : 'Taux annulation',
      subtitle: codRatesAvailable
        ? 'Annulés COD / leads COD'
        : 'Module confirmation non actif',
      value: summary.cancellationRate ?? 0,
      format: (n) => formatPct(n),
      unavailable: !codRatesAvailable,
      displayOverride: 'N/A',
    },
    {
      metricKey: 'deliveredOrders',
      title: 'Commandes livrées',
      subtitle: codFunnel
        ? `${summary.deliveredOrders.toLocaleString('fr-FR')} livrées total · ${summary.codDeliveredOrders.toLocaleString('fr-FR')} via COD · ${summary.nonCodDeliveredOrders.toLocaleString('fr-FR')} directes`
        : 'Total livré sur la période',
      value: summary.deliveredOrders,
      format: formatCountSpreadsheet,
    },
    {
      metricKey: 'deliveryRate',
      title: 'Taux livraison',
      subtitle: codFunnel ? 'Livrés COD / leads COD' : 'Livrés / confirmés',
      value: summary.deliveryRate,
      format: (n) => formatPct(n),
    },
    {
      metricKey: 'returnedOrders',
      title: 'Retours',
      subtitle: codFunnel
        ? `${summary.returnedOrders.toLocaleString('fr-FR')} retours total · ${summary.codReturnedOrders.toLocaleString('fr-FR')} via COD`
        : 'Commandes retournées',
      value: summary.returnedOrders,
      format: formatCountSpreadsheet,
    },
    {
      metricKey: 'returnRate',
      title: 'Taux RTO',
      subtitle: codFunnel ? 'Retours COD / livrés COD' : 'Retours / livrés',
      value: summary.returnRate,
      format: (n) => formatPct(n),
    },
    {
      metricKey: 'deliveredRevenue',
      title: 'Revenu livré',
      subtitle: 'Valeur des commandes livrées',
      value: summary.deliveredRevenue ?? 0,
      format: () => '',
      isMoney: true,
    },
    {
      metricKey: 'confirmedRevenue',
      title: 'Revenu confirmé',
      subtitle: 'Confirmés + livrés (incl. non expédiés)',
      value: summary.confirmedRevenue ?? 0,
      format: () => '',
      isMoney: true,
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
      format: () => '',
      isMoney: true,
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
      subtitle:
        !summary.cogsReliable && summary.deliveredOrders > 0
          ? 'Coûts non configurés — vérifiez l\'inventaire'
          : 'Produit + fulfillment',
      value: summary.totalCogs ?? summary.cogs ?? 0,
      format: () => '',
      isMoney: true,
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
  fromIso,
  toIso,
  channelIntegrationId,
  adSpend,
  fxRate,
  appliedFilters,
  campaignIds = [],
  skus = [],
  fulfillmentType,
  readiness,
}: {
  summary: AnalyticsSummaryMetrics
  animateReady: boolean
  token: string
  fromIso: string
  toIso: string
  channelIntegrationId: string
  adSpend: number
  fxRate: number | null
  appliedFilters?: AnalyticsAppliedFilters
  campaignIds?: string[]
  skus?: string[]
  fulfillmentType?: AnalyticsFulfillmentBreakdownRow['type']
  readiness?: AnalyticsReadiness
}) {
  const hideMoney = Boolean(readiness?.hasOrders && !readiness.hasCurrencyNormalized)
  const metrics = useMemo(
    () => filterDisplayMetrics(buildSpreadsheetMetrics(summary), summary, hideMoney),
    [summary, hideMoney],
  )
  const showNoDeliveryPlaceholder =
    summary.totalLeads > 0 && summary.deliveredOrders === 0

  const trendQ = useQuery({
    queryKey: [
      'analytics',
      'metric-trends',
      fromIso,
      toIso,
      channelIntegrationId,
      adSpend,
      campaignIds,
      skus,
      fulfillmentType,
    ],
    queryFn: () =>
      getAnalyticsTrends(token, {
        from: fromIso,
        to: toIso,
        buckets: 6,
        channelIntegrationId: channelIntegrationId || undefined,
        adSpend:
          campaignIds.length > 0 || fulfillmentType ? undefined : adSpend,
        campaignIds: campaignIds.length > 0 ? campaignIds : undefined,
        skus: skus.length > 0 ? skus : undefined,
        fulfillmentType,
      }),
    staleTime: 2 * 60 * 1000,
    refetchOnWindowFocus: false,
    retry: (failureCount, error) => {
      if (error instanceof ApiError && error.status === 429) return false
      return failureCount < 1
    },
  })

  const sparklinesUnavailable =
    trendQ.error instanceof ApiError && trendQ.error.status === 429

  const trendByKey = useMemo(() => {
    const rows = trendQ.data?.buckets ?? []
    const displayMetrics = filterDisplayMetrics(buildSpreadsheetMetrics(summary), summary, hideMoney)
    const map = new Map<MetricKey, number[]>()
    for (const metric of displayMetrics) {
      map.set(
        metric.metricKey,
        rows.map((row) => metricValueFromSummary(metric.metricKey, row)),
      )
    }
    return map
  }, [summary, trendQ.data, hideMoney])

  const noticesByKey = useMemo(() => {
    const map = new Map<MetricKey, MetricNotice>()
    for (const metric of metrics) {
      map.set(
        metric.metricKey,
        evaluateMetricNotice(
          metric.metricKey,
          metric.value,
          summary,
          trendByKey.get(metric.metricKey) ?? [],
        ),
      )
    }
    return map
  }, [metrics, summary, trendByKey])

  const rowCount = Math.ceil(metrics.length / 4)

  return (
    <div className="space-y-3 md:space-y-4">
      {sparklinesUnavailable ? (
        <p className="text-xs text-muted-foreground" role="status">
          Tendances temporairement indisponibles (limite de requêtes). Les KPI ci-dessous restent à jour.
        </p>
      ) : null}
      {showNoDeliveryPlaceholder ? (
        <div
          className="rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] px-4 py-6 text-center dark:border-border dark:bg-muted/20"
          role="status"
        >
          <p className="text-sm font-medium text-[#1F2937] dark:text-foreground">
            Aucune livraison sur cette période
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Les métriques de confirmation et de leads restent affichées ci-dessous.
          </p>
        </div>
      ) : null}
      {Array.from({ length: rowCount }, (_, rowIndex) => {
        const rowTheme = KPI_ROW_THEMES[rowIndex % KPI_ROW_THEMES.length]!
        return (
        <div key={rowIndex} className="grid grid-cols-2 gap-3 py-1.5 md:grid-cols-4 md:gap-4">
          {metrics.slice(rowIndex * 4, rowIndex * 4 + 4).map((metric) => {
            const trend = trendByKey.get(metric.metricKey) ?? []
            const notice = noticesByKey.get(metric.metricKey) ?? { label: '—', tone: 'average' as const }
            return (
              <SpreadsheetMetricCard
                key={metric.metricKey}
                metricKey={metric.metricKey}
                title={metric.title}
                subtitle={metric.subtitle}
                value={metric.value}
                format={metric.format}
                isMoney={metric.isMoney}
                unavailable={metric.unavailable}
                displayOverride={metric.displayOverride}
                rowTheme={rowTheme}
                animateReady={animateReady}
                notice={notice}
                trend={trend}
                summary={summary}
                trendLoading={trendQ.isLoading && !sparklinesUnavailable}
                fxRate={fxRate}
                appliedFilters={appliedFilters}
              />
            )
          })}
        </div>
        )
      })}
    </div>
  )
}
