import { useQuery } from '@tanstack/react-query'
import {
  ChevronLeft,
  ChevronRight,
  FileDown,
  Loader2,
  Pencil,
} from 'lucide-react'
import { jsPDF } from 'jspdf'
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Cell, Pie, PieChart, Tooltip } from 'recharts'

import { ChartBox } from '@/components/charts/ChartBox'
import { Link } from 'react-router-dom'

import { PASTEL } from '@/components/analytics/analytics-dashboard-shared'
import { MetricsSpreadsheetGrid } from '@/components/analytics/metrics-spreadsheet-grid'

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
  academySuccessText,
  academyTrendDown,
} from '@/lib/academy-ui'
import { cn } from '@/lib/utils'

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

function formatRoas(v: number): string {
  if (!v) return '—'
  return `×${v.toFixed(2)}`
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
      ? 'bg-[color-mix(in_srgb,var(--brand-navy)_22%,white)]'
      : accent === 'violet'
        ? 'bg-[color-mix(in_srgb,var(--brand-navy)_28%,white)]'
        : accent === 'mint'
          ? 'bg-[color-mix(in_srgb,var(--brand-green)_35%,white)]'
          : accent === 'amber'
            ? 'bg-[color-mix(in_srgb,var(--brand-orange)_30%,white)]'
            : accent === 'rose'
              ? 'bg-[color-mix(in_srgb,var(--brand-red)_28%,white)]'
              : accent === 'indigo'
                ? 'bg-[color-mix(in_srgb,var(--brand-orange)_24%,white)]'
                : accent === 'peach'
                  ? 'bg-[color-mix(in_srgb,var(--brand-orange-light)_32%,white)]'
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

export function AnalyticsDashboard() {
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
      <StoreConnectionCallout description="Connectez une boutique pour voir vos analytics." />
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
    <div className="mx-auto w-full min-w-0 space-y-4">
      <header
        className={cn(
          academyCard,
          'border-[#E2E8F0] px-3 py-2.5 sm:px-4',
          'bg-[color-mix(in_srgb,var(--brand-orange)_4%,white)] dark:bg-card',
        )}
      >
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
          <div className="flex items-center gap-0.5">
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="size-7 text-muted-foreground"
              onClick={() => {
                const p = shiftMonth(periodFrom, -1)
                setPeriodFrom(p.from)
                setPeriodTo(p.to)
                setPreset('month')
              }}
              aria-label="Mois précédent"
            >
              <ChevronLeft className="size-4" />
            </Button>
            <span className="min-w-[7.5rem] text-center text-sm font-medium tabular-nums">
              {monthLabel(periodFrom)}
            </span>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="size-7 text-muted-foreground"
              onClick={() => {
                const p = shiftMonth(periodFrom, 1)
                setPeriodFrom(p.from)
                setPeriodTo(p.to)
                setPreset('month')
              }}
              aria-label="Mois suivant"
            >
              <ChevronRight className="size-4" />
            </Button>
          </div>

          <span className="hidden h-4 w-px bg-border sm:block" aria-hidden />

          <div className="flex flex-wrap items-center gap-1">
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
                'h-7 rounded-md px-2 text-xs',
                preset === key &&
                  'bg-[var(--brand-orange)] text-white hover:bg-[var(--brand-orange)]/90',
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

          <span className="hidden h-4 w-px bg-border md:block" aria-hidden />

          <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <span className="shrink-0">Boutique</span>
            <select
              className="h-7 min-w-[7rem] max-w-[10rem] rounded-md border border-input bg-background px-2 text-xs text-foreground"
              value={channelIntegrationId}
              onChange={(e) => setChannelIntegrationId(e.target.value)}
            >
              <option value="">Toutes</option>
              {channels.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>

          <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <span className="shrink-0">Pub</span>
            {metaLiveConnected ? (
              <span className="inline-flex h-7 items-center gap-1 rounded-md border border-[#DDD6FE] bg-[#EDE9FE] px-2 text-xs font-semibold tabular-nums text-[#6D28D9]">
                {metaMetricsQ.isLoading ? (
                  <Loader2 className="size-3 animate-spin opacity-70" />
                ) : (
                  effectiveAdSpend.toLocaleString('fr-FR')
                )}{' '}
                TND
                <span className="font-normal opacity-70">Meta</span>
              </span>
            ) : editingAdSpend ? (
              <input
                type="number"
                min={0}
                step={1}
                autoFocus
                className="h-7 w-24 rounded-md border border-input bg-background px-2 text-xs"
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
                className="inline-flex h-7 items-center gap-1 rounded-md border border-[#DDD6FE] bg-[#EDE9FE] px-2 text-xs font-semibold tabular-nums text-[#6D28D9] hover:bg-[#DDD6FE]/80"
                onClick={() => {
                  setAdSpendInput(String(adSpend))
                  setEditingAdSpend(true)
                }}
              >
                {adSpend.toLocaleString('fr-FR')} TND
                <Pencil className="size-3 opacity-70" />
              </button>
            )}
          </label>

          <Button
            type="button"
            size="sm"
            variant="outline"
            className="ml-auto h-7 shrink-0 rounded-md px-2.5 text-xs"
            disabled={!summary}
            onClick={() => summary && exportAnalyticsPdf(summary, monthLabel(periodFrom))}
          >
            <FileDown className="mr-1.5 size-3.5" />
            PDF
          </Button>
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
          <MetricsSpreadsheetGrid
            summary={summary}
            animateReady={animateReady}
            token={token!}
            periodFrom={periodFrom}
            periodTo={periodTo}
            channelIntegrationId={channelIntegrationId}
            adSpend={effectiveAdSpend}
          />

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
