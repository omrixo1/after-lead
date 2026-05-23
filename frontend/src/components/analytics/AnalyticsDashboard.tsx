import { useQuery } from '@tanstack/react-query'
import {
  BarChart3,
  ChevronLeft,
  ChevronRight,
  FileDown,
  Loader2,
  Pencil,
  Settings,
} from 'lucide-react'
import { jsPDF } from 'jspdf'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Cell, Pie, PieChart, Tooltip } from 'recharts'

import { ChartBox } from '@/components/charts/ChartBox'
import { Link } from 'react-router-dom'

import { useAuth } from '@/auth/auth-context'
import { useFulfillmentNavigation } from '@/context/fulfillment-navigation-context'
import { CodPeriodRangePicker } from '@/components/cod-period-range-picker'
import { Button } from '@/components/ui/button'
import { StoreConnectionCallout } from '@/components/ui/store-connection-callout'
import { ApiError } from '@/lib/api'
import { getAnalyticsSummary, type AnalyticsSummaryResponse } from '@/lib/analytics-api'
import { formatSalaryTnd } from '@/lib/hr-earnings-display'
import { listInventoryChannelIntegrations } from '@/lib/inventory-api'
import {
  getMetaMetricsSummary,
  getMetaStatus,
  isMetaFullyConnected,
} from '@/lib/meta-api'
import {
  academyCard,
  academySuccessIconTile,
  academySuccessText,
  academyTrendDown,
} from '@/lib/academy-ui'
import { cn } from '@/lib/utils'

const PASTEL = {
  sky: 'bg-[#E0F2FE] text-[#0369A1] ring-1 ring-[#BAE6FD]/80',
  violet: 'bg-[#EDE9FE] text-[#6D28D9] ring-1 ring-[#DDD6FE]/80',
  mint: 'bg-[#D1FAE5] text-[#047857] ring-1 ring-[#A7F3D0]/80',
  amber: 'bg-[#FEF3C7] text-[#B45309] ring-1 ring-[#FDE68A]/80',
  rose: 'bg-[#FFE4E6] text-[#BE123C] ring-1 ring-[#FECDD3]/80',
  indigo: 'bg-[#EEF2FF] text-[#4338CA] ring-1 ring-[#C7D2FE]/80',
  peach: 'bg-[#FFEDD5] text-[#C2410C] ring-1 ring-[#FED7AA]/80',
} as const

function startOfMonthYmd(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`
}

function endOfMonthYmd(d = new Date()): string {
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(last.getDate()).padStart(2, '0')}`
}

function ymdDaysAgo(days: number): string {
  const d = new Date()
  d.setDate(d.getDate() - days)
  return formatYmd(d)
}

function formatYmd(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function monthLabel(fromYmd: string): string {
  const [y, m] = fromYmd.split('-').map(Number)
  const raw = new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric' }).format(
    new Date(y, m - 1, 1),
  )
  return raw.charAt(0).toUpperCase() + raw.slice(1)
}

function shiftMonth(fromYmd: string, delta: number): { from: string; to: string } {
  const [y, m] = fromYmd.split('-').map(Number)
  const d = new Date(y, m - 1 + delta, 1)
  return { from: startOfMonthYmd(d), to: endOfMonthYmd(d) }
}

function toIsoRange(fromYmd: string, toYmd: string) {
  const from = new Date(fromYmd + 'T00:00:00')
  const to = new Date(toYmd + 'T23:59:59.999')
  return {
    fromIso: Number.isNaN(from.getTime()) ? undefined : from.toISOString(),
    toIso: Number.isNaN(to.getTime()) ? undefined : to.toISOString(),
  }
}

function adSpendStorageKey(channelId: string, fromYmd: string): string {
  return `erp-analytics-ad-spend:${channelId || 'all'}:${fromYmd.slice(0, 7)}`
}

function loadAdSpend(key: string): number {
  try {
    const raw = localStorage.getItem(key)
    if (raw == null) return 0
    const n = Number(raw)
    return Number.isFinite(n) && n >= 0 ? n : 0
  } catch {
    return 0
  }
}

function saveAdSpend(key: string, value: number) {
  try {
    localStorage.setItem(key, String(Math.max(0, value)))
  } catch {
    /* ignore */
  }
}

function formatPct(rate: number): string {
  return `${(rate * 100).toFixed(1)} %`
}

function formatRoas(v: number): string {
  if (!v) return '—'
  return `×${v.toFixed(2)}`
}

/** Format monétaire type spreadsheet (TND 60.000) */
function formatTndSpreadsheet(value: number): string {
  const n = Math.round(value)
  const formatted = Math.abs(n)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.')
  return `TND ${n < 0 ? '-' : ''}${formatted}`
}

function formatCountSpreadsheet(value: number): string {
  return Math.round(value).toLocaleString('fr-FR')
}

type MetricTheme = 'navy' | 'teal' | 'purple'

const METRIC_HEADER: Record<MetricTheme, string> = {
  navy: 'bg-[#5B7294] text-white dark:bg-[#4A6280]',
  teal: 'bg-[#4DA394] text-white dark:bg-[#3D8A7D]',
  purple: 'bg-[#8B7EC8] text-white dark:bg-[#7568B5]',
}

type SpreadsheetMetric = {
  title: string
  subtitle: string
  value: number
  format: (n: number) => string
  theme: MetricTheme
}

function SpreadsheetMetricCard({
  title,
  subtitle,
  value,
  format,
  theme,
  animateReady,
}: SpreadsheetMetric & { animateReady: boolean }) {
  return (
    <article
      className={cn(
        academyCard,
        'flex min-h-[148px] flex-col overflow-hidden border-[#E5E7EB] p-0 shadow-sm dark:border-border',
      )}
    >
      <div className={cn('px-2 py-2.5 text-center text-sm font-bold leading-tight', METRIC_HEADER[theme])}>
        {title}
      </div>
      <div className="border-b border-[#E5E7EB] bg-[#FAFBFC] px-2 py-1.5 text-center text-[11px] leading-snug text-[#6B7280] dark:border-border dark:bg-muted/40">
        {subtitle}
      </div>
      <div className="flex flex-1 items-center justify-center bg-white px-2 py-4 dark:bg-card">
        <AnimatedNumber
          value={value}
          format={format}
          enabled={animateReady}
          className="text-center text-2xl font-bold tabular-nums tracking-tight text-[#1F2937] sm:text-[1.65rem] dark:text-foreground"
        />
      </div>
    </article>
  )
}

function buildSpreadsheetMetrics(summary: AnalyticsSummaryResponse): SpreadsheetMetric[] {
  return [
    {
      title: 'Total leads',
      subtitle: 'Total Number of Created leads',
      value: summary.totalLeads,
      format: formatCountSpreadsheet,
      theme: 'navy',
    },
    {
      title: 'Leads Value',
      subtitle: 'Actual value of total leads',
      value: summary.leadsValue,
      format: formatTndSpreadsheet,
      theme: 'navy',
    },
    {
      title: 'Units sold',
      subtitle: 'Total Number of SOLD UNITS',
      value: summary.unitsSold,
      format: formatCountSpreadsheet,
      theme: 'navy',
    },
    {
      title: 'COGS',
      subtitle: 'Total Cost of SOLD UNITS',
      value: summary.cogs,
      format: formatTndSpreadsheet,
      theme: 'navy',
    },
    {
      title: 'Confirmed Leads',
      subtitle: 'Total Confirmed Leads',
      value: summary.confirmedLeads,
      format: formatCountSpreadsheet,
      theme: 'teal',
    },
    {
      title: 'Confirmation rate',
      subtitle: 'Confirmed / total',
      value: summary.confirmationRate,
      format: (n) => formatPct(n),
      theme: 'teal',
    },
    {
      title: 'Cancelation rate',
      subtitle: 'canceled / total',
      value: summary.cancellationRate,
      format: (n) => formatPct(n),
      theme: 'teal',
    },
    {
      title: 'Confirmed revenue',
      subtitle: 'Confirmed Leads Value',
      value: summary.confirmedRevenue,
      format: formatTndSpreadsheet,
      theme: 'teal',
    },
    {
      title: 'Delivered Orders',
      subtitle: 'Total Delivered orders',
      value: summary.deliveredOrders,
      format: formatCountSpreadsheet,
      theme: 'teal',
    },
    {
      title: 'Delivery rate',
      subtitle: 'Delivered / confirmed',
      value: summary.deliveryRate,
      format: (n) => formatPct(n),
      theme: 'teal',
    },
    {
      title: 'Return rate',
      subtitle: 'Returned / Confirmed',
      value: summary.returnRate,
      format: (n) => formatPct(n),
      theme: 'teal',
    },
    {
      title: 'Delivered Revenue',
      subtitle: 'Delivered Value',
      value: summary.deliveredRevenue,
      format: formatTndSpreadsheet,
      theme: 'teal',
    },
    {
      title: 'ROAS',
      subtitle: 'Return on Ad spend',
      value: summary.roas,
      format: formatRoas,
      theme: 'purple',
    },
    {
      title: 'AOV',
      subtitle: 'Average order value',
      value: summary.aov,
      format: formatTndSpreadsheet,
      theme: 'purple',
    },
    {
      title: 'CAC',
      subtitle: 'Customer Acquisition Cost',
      value: summary.cac,
      format: formatTndSpreadsheet,
      theme: 'purple',
    },
    {
      title: 'GM %',
      subtitle: 'Gross Margin %',
      value: summary.grossMarginPct,
      format: (n) => formatPct(n),
      theme: 'purple',
    },
  ]
}

function MetricsSpreadsheetGrid({
  summary,
  animateReady,
}: {
  summary: AnalyticsSummaryResponse
  animateReady: boolean
}) {
  const metrics = buildSpreadsheetMetrics(summary)

  return (
    <div className="space-y-3 md:space-y-4">
      {[0, 1, 2, 3].map((rowIndex) => (
        <div key={rowIndex} className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4">
          {metrics.slice(rowIndex * 4, rowIndex * 4 + 4).map((metric) => (
            <SpreadsheetMetricCard key={metric.title} {...metric} animateReady={animateReady} />
          ))}
        </div>
      ))}
    </div>
  )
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

function AnalyticsCard({
  children,
  className,
  accent,
}: {
  children: ReactNode
  className?: string
  accent?: keyof typeof PASTEL
}) {
  const stripeClass =
    accent === 'sky'
      ? 'bg-[#BAE6FD]'
      : accent === 'violet'
        ? 'bg-[#DDD6FE]'
        : accent === 'mint'
          ? 'bg-[#A7F3D0]'
          : accent === 'amber'
            ? 'bg-[#FDE68A]'
            : accent === 'rose'
              ? 'bg-[#FECDD3]'
              : accent === 'indigo'
                ? 'bg-[#C7D2FE]'
                : accent === 'peach'
                  ? 'bg-[#FED7AA]'
                  : null

  return (
    <article
      className={cn(
        academyCard,
        'overflow-hidden p-0 ring-1 ring-black/[0.03] dark:ring-white/[0.06]',
        className,
      )}
    >
      <div
        className={cn('h-1 w-full', stripeClass ?? 'bg-gradient-to-r from-[#A7F3D0] via-[#C4B5FD] to-[#BAE6FD]')}
        aria-hidden
      />
      <div className="px-5 py-5 sm:px-6 sm:py-6">{children}</div>
    </article>
  )
}

function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <h2 className="text-base font-semibold tracking-tight text-[#1F2937] dark:text-foreground">
      {children}
    </h2>
  )
}

function SectionDesc({ children }: { children: ReactNode }) {
  return <p className="mt-0.5 text-sm text-[#6B7280] dark:text-muted-foreground">{children}</p>
}


const DONUT_COLORS: Record<string, string> = {
  CONFIRMED: '#C4B5FD',
  SHIPPED: '#6EE7B7',
  CANCELLED: '#FDA4AF',
  RETURNED: '#FCD34D',
  PENDING: '#93C5FD',
  OPEN: '#A5B4FC',
}

const DONUT_DOT_CLASS: Record<string, string> = {
  CONFIRMED: 'bg-[#C4B5FD]',
  SHIPPED: 'bg-[#6EE7B7]',
  CANCELLED: 'bg-[#FDA4AF]',
  RETURNED: 'bg-[#FCD34D]',
  PENDING: 'bg-[#93C5FD]',
  OPEN: 'bg-[#A5B4FC]',
}

const STATUS_LABEL: Record<string, string> = {
  PENDING: 'En attente',
  OPEN: 'Ouverte',
  CONFIRMED: 'Confirmée',
  SHIPPED: 'Livrée',
  CANCELLED: 'Annulée',
  RETURNED: 'Retournée',
}


function exportAnalyticsPdf(summary: AnalyticsSummaryResponse, periodLabel: string) {
  const doc = new jsPDF()
  doc.setFontSize(16)
  doc.text('Analytics — Rapport', 14, 20)
  doc.setFontSize(10)
  doc.text(periodLabel, 14, 28)
  const lines = [
    `Leads: ${summary.totalLeads}`,
    `Confirmés: ${summary.confirmedLeads}`,
    `Livrés: ${summary.deliveredOrders}`,
    `Revenu livré: ${summary.deliveredRevenue} TND`,
    `ROAS: ${summary.roas.toFixed(2)}`,
    `AOV: ${summary.aov.toFixed(2)} TND`,
    `Marge brute: ${summary.grossMargin} TND (${(summary.grossMarginPct * 100).toFixed(1)} %)`,
  ]
  let y = 38
  for (const line of lines) {
    doc.text(line, 14, y)
    y += 8
  }
  doc.save(`analytics-${periodLabel.replace(/\s+/g, '-')}.pdf`)
}

type AnalyticsDashboardProps = {
  /** Titre affiché dans l’en-tête (la topbar utilise le handle de route). */
  title?: string
}

export function AnalyticsDashboard({ title = 'Analytics' }: AnalyticsDashboardProps) {
  const { token, user } = useAuth()
  const tenantId = user?.tenantId ?? undefined
  const { isReady: fulfillmentNavReady, hasConnectedStore } = useFulfillmentNavigation()
  const [periodFrom, setPeriodFrom] = useState(startOfMonthYmd)
  const [periodTo, setPeriodTo] = useState(endOfMonthYmd)
  const [channelIntegrationId, setChannelIntegrationId] = useState('')
  const [preset, setPreset] = useState<'month' | '7d' | '30d' | 'custom'>('month')
  const [editingAdSpend, setEditingAdSpend] = useState(false)
  const [adSpendInput, setAdSpendInput] = useState('')

  const storageKey = adSpendStorageKey(channelIntegrationId, periodFrom)
  const [adSpend, setAdSpend] = useState(() => loadAdSpend(storageKey))

  useEffect(() => {
    setAdSpend(loadAdSpend(storageKey))
    setEditingAdSpend(false)
  }, [storageKey])

  const { fromIso, toIso } = useMemo(
    () => toIsoRange(periodFrom, periodTo),
    [periodFrom, periodTo],
  )

  const queriesEnabled = Boolean(token && fulfillmentNavReady && hasConnectedStore && fromIso && toIso)

  const channelsQ = useQuery({
    queryKey: ['analytics', 'channels'],
    queryFn: () => listInventoryChannelIntegrations(token!),
    enabled: queriesEnabled,
  })

  const metaStatusQ = useQuery({
    queryKey: ['meta', 'status', tenantId],
    queryFn: () => getMetaStatus(token!, tenantId),
    enabled: Boolean(token),
  })

  const metaLiveConnected = isMetaFullyConnected(metaStatusQ.data)

  const metaMetricsQ = useQuery({
    queryKey: ['meta', 'metrics', 'summary', tenantId, periodFrom, periodTo],
    queryFn: () => getMetaMetricsSummary(token!, periodFrom, periodTo, tenantId),
    enabled: queriesEnabled && metaLiveConnected,
  })

  const effectiveAdSpend = metaLiveConnected ? (metaMetricsQ.data?.totalSpend ?? 0) : adSpend

  const summaryQ = useQuery({
    queryKey: [
      'analytics',
      'summary',
      channelIntegrationId,
      fromIso,
      toIso,
      effectiveAdSpend,
      metaLiveConnected,
    ],
    queryFn: () =>
      getAnalyticsSummary(token!, {
        channelIntegrationId: channelIntegrationId || undefined,
        from: fromIso,
        to: toIso,
        adSpend: effectiveAdSpend,
      }),
    enabled: queriesEnabled && (!metaLiveConnected || !metaMetricsQ.isLoading),
  })

  const summary = summaryQ.data
  const channels = channelsQ.data ?? []
  const animateReady = Boolean(summary && !summaryQ.isFetching)

  const commitAdSpend = useCallback(() => {
    const n = Number(adSpendInput.replace(',', '.'))
    const val = Number.isFinite(n) && n >= 0 ? n : 0
    setAdSpend(val)
    saveAdSpend(storageKey, val)
    setEditingAdSpend(false)
  }, [adSpendInput, storageKey])

  const errMsg = summaryQ.error
    ? summaryQ.error instanceof ApiError
      ? summaryQ.error.message
      : 'Analytics indisponibles.'
    : null

  if (!fulfillmentNavReady) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <Loader2 className="size-8 animate-spin text-[#059669]" aria-hidden />
      </div>
    )
  }

  if (!hasConnectedStore) {
    return (
      <div className="space-y-6">
        <StoreConnectionCallout />
        <AnalyticsCard className="max-w-lg text-center">
          <p className="text-sm text-[#6B7280] dark:text-muted-foreground">
            Connectez une boutique pour voir vos analytics.
          </p>
          <Button asChild className="mt-4" variant="outline">
            <Link to="/settings">
              <Settings className="mr-2 size-4" />
              Paramètres
            </Link>
          </Button>
        </AnalyticsCard>
      </div>
    )
  }

  const notDeliveredRevenue = summary
    ? Math.max(0, summary.leadsValue - summary.deliveredRevenue)
    : 0
  const returnsRevenue =
    summary?.statusBreakdown.find((s) => s.status === 'RETURNED')?.revenue ?? 0

  const donutData =
    summary?.statusBreakdown
      .filter((s) => s.count > 0)
      .map((s) => ({
        name: STATUS_LABEL[s.status] ?? s.status,
        value: s.revenue,
        status: s.status,
      })) ?? []

  const totalCostPerOrder =
    summary && summary.deliveredOrders
      ? (summary.cogs + effectiveAdSpend) / summary.deliveredOrders
      : 0

  return (
    <div className="mx-auto w-full min-w-0 space-y-6">
      {/* Header */}
      <header
        className={cn(
          academyCard,
          'relative overflow-hidden border-[#E5E7EB] px-6 py-8 sm:px-8',
          'bg-gradient-to-br from-[#EEF2FF] via-white to-[#ECFDF5]',
          'dark:from-indigo-950/40 dark:via-card dark:to-emerald-950/25',
        )}
      >
        <div className="pointer-events-none absolute -right-16 -top-16 size-56 rounded-full bg-[#C4B5FD]/30 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-12 left-8 size-40 rounded-full bg-[#A7F3D0]/35 blur-3xl" />

        <div className="relative flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-3">
              <span className={cn('flex size-11 items-center justify-center rounded-xl', academySuccessIconTile)}>
                <BarChart3 className="size-6" aria-hidden />
              </span>
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-[#1F2937] dark:text-foreground">
                  {title}
                </h1>
                <p className="text-sm text-[#6B7280] dark:text-muted-foreground">
                  Vue d&apos;ensemble de vos performances
                </p>
              </div>
            </div>
          </div>
          <Button
            type="button"
            variant="outline"
            className="rounded-lg border-[#E5E7EB] bg-white/90 shadow-sm hover:bg-[#F0FDF4] dark:border-border dark:bg-card"
            disabled={!summary}
            onClick={() => summary && exportAnalyticsPdf(summary, monthLabel(periodFrom))}
          >
            <FileDown className="mr-2 size-4" />
            Export PDF
          </Button>
        </div>

        <div className="relative mt-6 flex flex-wrap items-center gap-3">
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="text-[#525866] hover:bg-[#EEF2FF] dark:text-muted-foreground"
            onClick={() => {
              const p = shiftMonth(periodFrom, -1)
              setPeriodFrom(p.from)
              setPeriodTo(p.to)
              setPreset('month')
            }}
            aria-label="Mois précédent"
          >
            <ChevronLeft className="size-5" />
          </Button>
          <span className="min-w-[140px] text-center text-lg font-semibold text-[#1F2937] dark:text-foreground">
            {monthLabel(periodFrom)}
          </span>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="text-[#525866] hover:bg-[#EEF2FF] dark:text-muted-foreground"
            onClick={() => {
              const p = shiftMonth(periodFrom, 1)
              setPeriodFrom(p.from)
              setPeriodTo(p.to)
              setPreset('month')
            }}
            aria-label="Mois suivant"
          >
            <ChevronRight className="size-5" />
          </Button>
        </div>

        <div className="relative mt-4 flex flex-wrap gap-2">
          {(
            [
              ['month', 'Ce mois', () => ({ from: startOfMonthYmd(), to: endOfMonthYmd() })],
              ['7d', '7 jours', () => ({ from: ymdDaysAgo(6), to: formatYmd(new Date()) })],
              ['30d', '30 jours', () => ({ from: ymdDaysAgo(29), to: formatYmd(new Date()) })],
            ] as const
          ).map(([key, label, range]) => (
            <Button
              key={key}
              type="button"
              size="sm"
              variant={preset === key ? 'secondary' : 'ghost'}
              className={cn(
                preset === key
                  ? 'bg-[#1F2937] text-white hover:bg-[#111827] dark:bg-primary dark:text-primary-foreground'
                  : 'bg-white/70 text-[#6B7280] hover:bg-[#EEF2FF] hover:text-[#1F2937] dark:bg-muted/50',
              )}
              onClick={() => {
                const r = range()
                setPeriodFrom(r.from)
                setPeriodTo(r.to)
                setPreset(key)
              }}
            >
              {label}
            </Button>
          ))}
          <CodPeriodRangePicker
            periodFrom={periodFrom}
            periodTo={periodTo}
            onApply={(from, to) => {
              setPeriodFrom(from)
              setPeriodTo(to)
              setPreset('custom')
            }}
            ariaSummaryPrefix="Période analytics"
          />
        </div>

        <div className="relative mt-6 flex flex-wrap items-end gap-4 border-t border-[#E5E7EB]/80 pt-6 dark:border-border">
          <label className="text-xs font-medium text-[#6B7280] dark:text-muted-foreground">
            Boutique
            <select
              className="mt-1 flex h-10 min-w-[180px] rounded-lg border border-[#E5E7EB] bg-white px-3 text-sm text-[#1F2937] shadow-sm dark:border-border dark:bg-card dark:text-foreground"
              value={channelIntegrationId}
              onChange={(e) => setChannelIntegrationId(e.target.value)}
            >
              <option value="" className="text-slate-900">
                Toutes les boutiques
              </option>
              {channels.map((c) => (
                <option key={c.id} value={c.id} className="text-slate-900">
                  {c.name}
                </option>
              ))}
            </select>
          </label>

          <label className="text-xs font-medium text-[#6B7280] dark:text-muted-foreground">
            Budget pub
            {metaLiveConnected ? (
              <span className="mt-1 flex h-10 items-center gap-2 rounded-lg border border-[#DDD6FE] bg-[#EDE9FE] px-4 text-sm font-semibold tabular-nums text-[#6D28D9]">
                {metaMetricsQ.isLoading ? (
                  <Loader2 className="size-4 animate-spin opacity-70" />
                ) : (
                  effectiveAdSpend.toLocaleString('fr-FR')
                )}{' '}
                TND
                <span className="text-xs font-normal opacity-80">(Meta live)</span>
              </span>
            ) : editingAdSpend ? (
              <input
                type="number"
                min={0}
                step={1}
                autoFocus
                className="mt-1 flex h-10 w-32 rounded-lg border border-[#E5E7EB] bg-white px-3 text-sm text-[#1F2937] shadow-sm dark:border-border dark:bg-card"
                value={adSpendInput}
                onChange={(e) => setAdSpendInput(e.target.value)}
                onBlur={commitAdSpend}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commitAdSpend()
                  if (e.key === 'Escape') setEditingAdSpend(false)
                }}
              />
            ) : (
              <button
                type="button"
                className="mt-1 flex h-10 items-center gap-2 rounded-lg border border-[#DDD6FE] bg-[#EDE9FE] px-4 text-sm font-semibold tabular-nums text-[#6D28D9] hover:bg-[#DDD6FE]/80"
                onClick={() => {
                  setAdSpendInput(String(adSpend))
                  setEditingAdSpend(true)
                }}
              >
                {adSpend.toLocaleString('fr-FR')} TND
                <Pencil className="size-3.5 opacity-70" />
              </button>
            )}
          </label>
        </div>
      </header>

      {errMsg ? (
        <p className={cn('text-sm', academyTrendDown)} role="alert">
          {errMsg}
        </p>
      ) : null}

      {summaryQ.isPending ? (
        <div className="flex justify-center py-20">
          <Loader2 className="size-10 animate-spin text-[#059669]" />
        </div>
      ) : null}

      {summary && summary.totalLeads === 0 ? (
        <AnalyticsCard className="py-16 text-center">
          <p className="text-lg font-medium text-[#1F2937] dark:text-foreground">
            Aucune commande sur cette période
          </p>
          <p className="mt-2 text-sm text-[#6B7280] dark:text-muted-foreground">
            Essayez un autre mois ou élargissez la plage de dates.
          </p>
        </AnalyticsCard>
      ) : null}

      {summary && summary.totalLeads > 0 ? (
        <>
          <MetricsSpreadsheetGrid summary={summary} animateReady={animateReady} />

          {/* Revenue + Donut */}
          <section className="grid gap-6 lg:grid-cols-2">
            <AnalyticsCard accent="mint">
              <SectionTitle>Cascade revenus</SectionTitle>
              <SectionDesc>De la valeur leads à la marge nette</SectionDesc>
              <ul className="mt-5 space-y-3 text-sm text-[#1F2937] dark:text-foreground">
                <li className="flex justify-between">
                  <span>Valeur leads</span>
                  <span className="font-semibold tabular-nums">{formatSalaryTnd(summary.leadsValue)}</span>
                </li>
                <li className="flex justify-between text-[#BE123C]">
                  <span>▼ Non livrés</span>
                  <span className="tabular-nums">-{formatSalaryTnd(notDeliveredRevenue).replace(/\s/g, ' ')}</span>
                </li>
                <li className="flex justify-between text-[#B45309]">
                  <span>▼ Retours</span>
                  <span className="tabular-nums">-{formatSalaryTnd(returnsRevenue).replace(/\s/g, ' ')}</span>
                </li>
                <li className="flex justify-between border-t border-[#E5E7EB] pt-3 font-semibold dark:border-border">
                  <span>Revenu net</span>
                  <span className={cn('tabular-nums', academySuccessText)}>
                    {formatSalaryTnd(summary.deliveredRevenue)}
                  </span>
                </li>
                <li className="flex justify-between text-[#6B7280]">
                  <span>▼ COGS</span>
                  <span className="tabular-nums">-{formatSalaryTnd(summary.cogs)}</span>
                </li>
                <li className="flex justify-between text-[#6B7280]">
                  <span>▼ Pub Meta</span>
                  <span className="tabular-nums">-{formatSalaryTnd(summary.adSpend)}</span>
                </li>
                <li className="flex justify-between border-t border-[#E5E7EB] pt-3 text-lg font-bold dark:border-border">
                  <span>Marge brute</span>
                  <span className="tabular-nums text-[#4338CA]">{formatSalaryTnd(summary.grossMargin)}</span>
                </li>
              </ul>
            </AnalyticsCard>

            <AnalyticsCard accent="violet">
              <SectionTitle>Répartition par statut</SectionTitle>
              <SectionDesc>Part du revenu par statut commande</SectionDesc>
              <ChartBox className="mt-4 h-[260px]">
                  <PieChart>
                    <Pie
                      data={donutData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={60}
                      outerRadius={90}
                      paddingAngle={2}
                    >
                      {donutData.map((entry) => (
                        <Cell key={entry.status} fill={DONUT_COLORS[entry.status] ?? '#94a3b8'} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(v) => formatSalaryTnd(typeof v === 'number' ? v : Number(v) || 0)}
                    />
                  </PieChart>
              </ChartBox>
              <ul className="mt-2 flex flex-wrap justify-center gap-3 text-xs text-[#6B7280]">
                {donutData.map((d) => (
                  <li key={d.status} className="flex items-center gap-1.5">
                    <span
                      className={cn('size-2 rounded-full', DONUT_DOT_CLASS[d.status] ?? 'bg-slate-400')}
                    />
                    {d.name}
                  </li>
                ))}
              </ul>
            </AnalyticsCard>
          </section>


          {/* Breakeven + Ad */}
          <section className="grid gap-6 lg:grid-cols-2">
            <AnalyticsCard accent="amber">
              <SectionTitle>Analyse seuil de rentabilité</SectionTitle>
              <SectionDesc>ROAS actuel vs point mort</SectionDesc>
              <div className="mt-4 grid gap-2 sm:grid-cols-2">
                <div>
                  <p className="text-xs text-[#6B7280]">BE ROAS</p>
                  <p className="text-2xl font-bold tabular-nums">{formatRoas(summary.beRoas)}</p>
                  <p className="text-xs text-[#6B7280]/80">seuil minimum</p>
                </div>
                <div>
                  <p className="text-xs text-[#6B7280]">ROAS actuel</p>
                  <p
                    className={cn(
                      'text-2xl font-bold tabular-nums',
                      summary.roas >= summary.beRoas ? academySuccessText : academyTrendDown,
                    )}
                  >
                    {formatRoas(summary.roas)}
                  </p>
                  {summary.beRoas > 0 && summary.roas >= summary.beRoas ? (
                    <p className={cn('text-xs', academySuccessText)}>
                      ✅ {(summary.roas / summary.beRoas).toFixed(1)}× au-dessus du seuil
                    </p>
                  ) : null}
                </div>
              </div>
              <div className="mt-6">
                <div className="relative h-3 rounded-full bg-[#F3F4F6] dark:bg-muted">
                  <div
                    className={cn(
                      'absolute top-0 h-full rounded-full bg-gradient-to-r from-[#FCD34D] via-[#A7F3D0] to-[#6EE7B7] transition-all duration-700',
                      animateReady
                        ? `w-[${Math.min(100, Math.round((summary.roas / Math.max(summary.roas, summary.beRoas, 0.01)) * 100))}%]`
                        : 'w-0',
                    )}
                  />
                  <div
                    className={cn(
                      'absolute top-1/2 size-3 -translate-y-1/2 rounded-full border-2 border-white bg-[#F59E0B] shadow transition-all duration-700',
                      animateReady
                        ? `left-[${Math.min(95, Math.round((summary.beRoas / Math.max(summary.roas, summary.beRoas, 0.01)) * 100))}%]`
                        : 'left-0',
                    )}
                    title="Seuil BE"
                  />
                </div>
                <div className="mt-2 flex justify-between text-xs text-[#6B7280]">
                  <span>BE {formatRoas(summary.beRoas)}</span>
                  <span>Actuel {formatRoas(summary.roas)}</span>
                </div>
              </div>
              <div className="mt-6 grid grid-cols-2 gap-4 text-sm">
                <div>
                  <p className="text-[#6B7280]">COGS / commande</p>
                  <p className="font-semibold tabular-nums">{formatSalaryTnd(summary.cogsPerOrder)}</p>
                </div>
                <div>
                  <p className="text-[#6B7280]">Coût total / cmd</p>
                  <p className="font-semibold tabular-nums">{formatSalaryTnd(totalCostPerOrder)}</p>
                </div>
              </div>
            </AnalyticsCard>

            <AnalyticsCard accent="indigo">
              <div className="flex items-center justify-between">
                <div>
                  <SectionTitle>Publicité Meta</SectionTitle>
                  <SectionDesc>
                    {metaLiveConnected
                      ? 'Dépenses synchronisées depuis Meta Ads'
                      : 'Saisie manuelle du budget'}
                  </SectionDesc>
                </div>
                {!metaLiveConnected ? (
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="size-8"
                    onClick={() => {
                      setAdSpendInput(String(adSpend))
                      setEditingAdSpend(true)
                    }}
                  >
                    <Pencil className="size-4" />
                  </Button>
                ) : null}
              </div>
              <p className="mt-4 text-3xl font-bold tabular-nums text-[#1F2937] dark:text-foreground">
                {metaLiveConnected && metaMetricsQ.isLoading ? (
                  <Loader2 className="inline size-8 animate-spin text-[#6D28D9]" />
                ) : (
                  <>
                    {effectiveAdSpend.toLocaleString('fr-FR')}{' '}
                    <span className="text-lg font-medium text-[#6B7280]">TND</span>
                  </>
                )}
              </p>
              <p className="text-xs text-[#6B7280]">
                {metaLiveConnected
                  ? `Période ${periodFrom} → ${periodTo} (Meta live)`
                  : 'Budget ce mois (saisie manuelle)'}
              </p>
              <div className={cn('mt-6 grid grid-cols-2 gap-4 rounded-xl p-4', PASTEL.indigo)}>
                <div>
                  <p className="text-xs opacity-80">ROAS</p>
                  <p className="text-xl font-bold">{formatRoas(summary.roas)}</p>
                </div>
                <div>
                  <p className="text-xs opacity-80">Coût / cmd</p>
                  <p className="text-xl font-bold tabular-nums">{formatSalaryTnd(summary.cac)}</p>
                </div>
              </div>
              {metaLiveConnected ? (
                <Button
                  type="button"
                  variant="outline"
                  className="mt-6 w-full border-[#C7D2FE] bg-[#EEF2FF]/50 hover:bg-[#EEF2FF]"
                  asChild
                >
                  <Link to="/meta-ads">Voir le détail Meta Ads →</Link>
                </Button>
              ) : (
                <>
                  <p className="mt-6 text-center text-xs text-[#6B7280]">— Meta API non connectée —</p>
                  <Button
                    type="button"
                    variant="outline"
                    className="mt-3 w-full border-[#C7D2FE] bg-[#EEF2FF]/50 hover:bg-[#EEF2FF]"
                    asChild
                  >
                    <Link to="/integrations/meta">Connecter Meta Ads pour données live →</Link>
                  </Button>
                </>
              )}
            </AnalyticsCard>
          </section>
        </>
      ) : null}
    </div>
  )
}
