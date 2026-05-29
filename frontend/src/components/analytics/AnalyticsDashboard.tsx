import { useQuery } from '@tanstack/react-query'
import { lazy, Suspense, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'

import { PASTEL } from '@/components/analytics/analytics-dashboard-shared'
import {
  AnalyticsDashboardBodySkeleton,
  AnalyticsPanelSkeleton,
  FulfillmentBreakdownSkeleton,
} from '@/components/analytics/analytics-dashboard-skeleton'
import { AnalyticsDashboardToolbar, type PeriodPresetKey } from '@/components/analytics/analytics-dashboard-toolbar'
import { formatDualMoneyLabel } from '@/components/analytics/dual-money'
import { MetricsSpreadsheetGrid } from '@/components/analytics/metrics-spreadsheet-grid'
import { StatusDonut } from '@/components/analytics/status-donut'
import { AnalyticsSetupCards } from '@/components/analytics/analytics-setup-cards'

const AnalyticsRevenueCascade = lazy(() => import('@/components/analytics/analytics-revenue-cascade'))
const FulfillmentBreakdownSection = lazy(
  () => import('@/components/analytics/fulfillment-breakdown-section'),
)
const AnalyticsBeRoasPanel = lazy(() => import('@/components/analytics/analytics-be-roas-panel'))
const AnalyticsMetaPanel = lazy(() => import('@/components/analytics/analytics-meta-panel'))

import { useAuth } from '@/auth/auth-context'
import { useFulfillmentNavigation } from '@/context/fulfillment-navigation-context'
import { Button } from '@/components/ui/button'
import { ErpPageLoadingCard } from '@/components/shared/after-lead-loading'
import { StoreConnectionCallout } from '@/components/ui/store-connection-callout'
import { ApiError, parseApiRetryAfter } from '@/lib/api'
import { getAnalyticsSummary, getAnalyticsProducts, type AnalyticsAppliedFilters, type AnalyticsSummaryMetrics, FULFILLMENT_TYPE_FILTER_LABELS, type AnalyticsFulfillmentBreakdownRow } from '@/lib/analytics-api'
import { useDebounce } from '@/hooks/use-debounce'
import { listInventoryChannelIntegrations, channelIntegrationsQueryKey, CHANNEL_INTEGRATIONS_STALE_MS } from '@/lib/inventory-api'
import {
  getMetaMetricsSummary,
  getMetaStatus,
  getMetaCampaignsForFilter,
  isMetaFullyConnected,
} from '@/lib/meta-api'
import {
  academyCard,
  academyTrendDown,
} from '@/lib/academy-ui'
import { cn } from '@/lib/utils'

const META_STATUS_STALE_MS = 10 * 60 * 1000
const ANALYTICS_REFETCH_OPTS = { refetchOnWindowFocus: false as const }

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

function buildDonutData(
  statusBreakdown: AnalyticsSummaryMetrics['statusBreakdown'] | undefined,
) {
  return (
    statusBreakdown
      ?.filter((s) => s.count > 0)
      .map((s) => ({
        name: STATUS_LABEL[s.status] ?? s.status,
        value: s.revenue ?? 0,
        status: s.status,
      })) ?? []
  )
}

async function exportAnalyticsPdf(
  metrics: AnalyticsSummaryMetrics,
  periodLabel: string,
  fxRate: number | null,
  fxRateDate: string,
) {
  const { jsPDF } = await import('jspdf')
  const doc = new jsPDF()
  doc.setFontSize(16)
  doc.text('Analytics — Rapport', 14, 20)
  doc.setFontSize(10)
  doc.text(periodLabel, 14, 28)
  doc.text(
    fxRate != null && fxRate > 0
      ? `Devise: USD (TND via FX ${fxRate}, ${fxRateDate})`
      : 'Devise: USD',
    14,
    34,
  )
  const money = (value: number | null | undefined) => formatDualMoneyLabel(value, fxRate)
  const lines = [
    `Leads: ${metrics.totalLeads}`,
    `Confirmés: ${metrics.confirmedLeads}`,
    `Livrés: ${metrics.deliveredOrders}`,
    `Revenu livré: ${money(metrics.deliveredRevenue)}`,
    `ROAS: ${(metrics.roas ?? 0).toFixed(2)}`,
    `AOV: ${money(metrics.aov)}`,
    `Marge brute: ${money(metrics.grossMargin)}${
      metrics.cogsReliable && metrics.grossMarginPct != null
        ? ` (${(metrics.grossMarginPct * 100).toFixed(1)} %)`
        : ' (COGS non fiable)'
    }`,
    `Marge contributive: ${money(metrics.contributionMargin)}${
      metrics.contributionMarginPct != null
        ? ` (${(metrics.contributionMarginPct * 100).toFixed(1)} %)`
        : ''
    }`,
    `Coût / lead: ${money(metrics.costPerLead)}`,
    `BE ROAS: ${
      metrics.cogsReliable && metrics.beRoas != null ? formatRoas(metrics.beRoas) : '— (COGS non fiable)'
    }`,
  ]
  let y = 44
  for (const line of lines) {
    doc.text(line, 14, y)
    y += 8
  }
  doc.save(`analytics-${periodLabel.replace(/\s+/g, '-')}.pdf`)
}

function parseUrlArrayParam(raw: string | null): string[] {
  if (!raw?.trim()) return []
  return [...new Set(raw.split(',').map((s) => s.trim()).filter(Boolean))]
}

function formatUtmPct(rate: number): string {
  return `${(rate * 100).toFixed(1).replace(/\.0$/, '')}%`
}

export function AnalyticsDashboard() {
  const { token, user } = useAuth()
  const tenantId = user?.tenantId ?? undefined
  const [searchParams, setSearchParams] = useSearchParams()
  const { isReady: fulfillmentNavReady, hasConnectedStore } = useFulfillmentNavigation()
  const todayYmd = formatYmd(new Date())
  const [periodFrom, setPeriodFrom] = useState(() => ymdDaysAgo(6))
  const [periodTo, setPeriodTo] = useState(() => todayYmd)
  const [channelIntegrationId, setChannelIntegrationId] = useState('')
  const [preset, setPreset] = useState<PeriodPresetKey>('7d')
  const [editingAdSpend, setEditingAdSpend] = useState(false)
  const [adSpendInput, setAdSpendInput] = useState('')
  const [selectedCampaignIds, setSelectedCampaignIds] = useState<string[]>(() =>
    parseUrlArrayParam(searchParams.get('campaignIds')),
  )
  const [selectedSkus, setSelectedSkus] = useState<string[]>(() =>
    parseUrlArrayParam(searchParams.get('skus')),
  )
  const [selectedFulfillmentType, setSelectedFulfillmentType] = useState<
    AnalyticsFulfillmentBreakdownRow['type'] | ''
  >(() => {
    const raw = searchParams.get('fulfillmentType')
    if (
      raw === 'LIVRAISON_INTERNE' ||
      raw === 'LIVRAISON_EXTERNE' ||
      raw === 'FULFILLMENT_CENTER'
    ) {
      return raw
    }
    return ''
  })

  useEffect(() => {
    setSelectedCampaignIds(parseUrlArrayParam(searchParams.get('campaignIds')))
    setSelectedSkus(parseUrlArrayParam(searchParams.get('skus')))
    const raw = searchParams.get('fulfillmentType')
    if (
      raw === 'LIVRAISON_INTERNE' ||
      raw === 'LIVRAISON_EXTERNE' ||
      raw === 'FULFILLMENT_CENTER'
    ) {
      setSelectedFulfillmentType(raw)
    } else {
      setSelectedFulfillmentType('')
    }
  }, [searchParams])

  const syncFilterParams = useCallback(
    (campaignIds: string[], skus: string[], fulfillmentType: AnalyticsFulfillmentBreakdownRow['type'] | '') => {
      const next = new URLSearchParams(searchParams)
      if (campaignIds.length > 0) next.set('campaignIds', campaignIds.join(','))
      else next.delete('campaignIds')
      if (skus.length > 0) next.set('skus', skus.join(','))
      else next.delete('skus')
      if (fulfillmentType) next.set('fulfillmentType', fulfillmentType)
      else next.delete('fulfillmentType')
      setSearchParams(next, { replace: true })
    },
    [searchParams, setSearchParams],
  )

  const onCampaignFilterChange = useCallback(
    (next: string[]) => {
      setSelectedCampaignIds(next)
      syncFilterParams(next, selectedSkus, selectedFulfillmentType)
    },
    [selectedSkus, selectedFulfillmentType, syncFilterParams],
  )

  const onProductFilterChange = useCallback(
    (next: string[]) => {
      setSelectedSkus(next)
      syncFilterParams(selectedCampaignIds, next, selectedFulfillmentType)
    },
    [selectedCampaignIds, selectedFulfillmentType, syncFilterParams],
  )

  const onFulfillmentTypeChange = useCallback(
    (next: AnalyticsFulfillmentBreakdownRow['type'] | '') => {
      setSelectedFulfillmentType(next)
      syncFilterParams(selectedCampaignIds, selectedSkus, next)
    },
    [selectedCampaignIds, selectedSkus, syncFilterParams],
  )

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
    queryKey: channelIntegrationsQueryKey(tenantId),
    queryFn: () => listInventoryChannelIntegrations(token!, tenantId),
    enabled: queriesEnabled,
    staleTime: CHANNEL_INTEGRATIONS_STALE_MS,
    ...ANALYTICS_REFETCH_OPTS,
  })

  const metaStatusQ = useQuery({
    queryKey: ['meta', 'status', tenantId],
    queryFn: () => getMetaStatus(token!, tenantId),
    enabled: Boolean(token),
    staleTime: META_STATUS_STALE_MS,
    ...ANALYTICS_REFETCH_OPTS,
  })

  const metaLiveConnected = isMetaFullyConnected(metaStatusQ.data)

  const campaignsQ = useQuery({
    queryKey: ['meta', 'campaigns', 'filter', tenantId, periodFrom, periodTo],
    queryFn: () =>
      getMetaCampaignsForFilter(token!, periodFrom, periodTo, tenantId, 'USD'),
    enabled: Boolean(token && metaLiveConnected && fromIso && toIso),
    ...ANALYTICS_REFETCH_OPTS,
  })

  const productsQ = useQuery({
    queryKey: ['analytics', 'products', channelIntegrationId, periodFrom, periodTo],
    queryFn: () =>
      getAnalyticsProducts(token!, {
        from: fromIso,
        to: toIso,
        channelIntegrationId: channelIntegrationId || undefined,
      }),
    enabled: queriesEnabled,
    ...ANALYTICS_REFETCH_OPTS,
  })

  const metaMetricsQ = useQuery({
    queryKey: ['meta', 'metrics', 'summary', tenantId, periodFrom, periodTo],
    queryFn: () =>
      getMetaMetricsSummary(token!, periodFrom, periodTo, tenantId, 'USD'),
    enabled: queriesEnabled && metaLiveConnected,
    ...ANALYTICS_REFETCH_OPTS,
  })

  const effectiveAdSpend = metaLiveConnected ? (metaMetricsQ.data?.totalSpend ?? 0) : adSpend

  const analyticsFilters = useMemo(
    () => ({
      periodFrom,
      periodTo,
      channelIntegrationId,
      selectedCampaignIds,
      selectedSkus,
      selectedFulfillmentType,
      effectiveAdSpend,
    }),
    [
      periodFrom,
      periodTo,
      channelIntegrationId,
      selectedCampaignIds,
      selectedSkus,
      selectedFulfillmentType,
      effectiveAdSpend,
    ],
  )

  const debouncedFilters = useDebounce(analyticsFilters, 400)

  const debouncedRange = useMemo(
    () => toIsoRange(debouncedFilters.periodFrom, debouncedFilters.periodTo),
    [debouncedFilters.periodFrom, debouncedFilters.periodTo],
  )

  const summaryQ = useQuery({
    queryKey: [
      'analytics',
      'summary',
      debouncedFilters.channelIntegrationId,
      debouncedRange.fromIso,
      debouncedRange.toIso,
      debouncedFilters.effectiveAdSpend,
      metaLiveConnected,
      debouncedFilters.selectedCampaignIds,
      debouncedFilters.selectedSkus,
      debouncedFilters.selectedFulfillmentType,
    ],
    queryFn: () =>
      getAnalyticsSummary(token!, {
        channelIntegrationId: debouncedFilters.channelIntegrationId || undefined,
        from: debouncedRange.fromIso,
        to: debouncedRange.toIso,
        adSpend:
          debouncedFilters.selectedCampaignIds.length > 0 || debouncedFilters.selectedFulfillmentType
            ? undefined
            : debouncedFilters.effectiveAdSpend,
        campaignIds:
          debouncedFilters.selectedCampaignIds.length > 0
            ? debouncedFilters.selectedCampaignIds
            : undefined,
        skus: debouncedFilters.selectedSkus.length > 0 ? debouncedFilters.selectedSkus : undefined,
        fulfillmentType: debouncedFilters.selectedFulfillmentType || undefined,
      }),
    enabled:
      queriesEnabled &&
      Boolean(debouncedRange.fromIso && debouncedRange.toIso) &&
      (!metaLiveConnected || !metaMetricsQ.isLoading),
    staleTime: 2 * 60 * 1000,
    refetchOnWindowFocus: false,
  })

  const summaryPayload = summaryQ.data
  const summary = summaryPayload?.metrics
  const appliedFilters: AnalyticsAppliedFilters | undefined = summaryPayload?.appliedFilters
  const analyticsReadiness = summaryPayload?.analyticsReadiness
  const dashboardWarnings = useMemo(
    () => [...new Set(summary?.warnings ?? [])],
    [summary?.warnings],
  )
  const fxRate = summaryPayload?.fxRate ?? null
  const fxRateDate = summaryPayload?.fxRateDate ?? ''
  const showDashboardSkeleton =
    summaryQ.isPending || (summaryQ.isFetching && !summary)
  const showPubSkeleton =
    showDashboardSkeleton || (metaLiveConnected && metaMetricsQ.isLoading)

  const channels = channelsQ.data ?? []
  const animateReady = Boolean(summary && !summaryQ.isFetching)

  const commitAdSpend = useCallback(() => {
    const n = Number(adSpendInput.replace(',', '.'))
    const val = Number.isFinite(n) && n >= 0 ? n : 0
    setAdSpend(val)
    saveAdSpend(storageKey, val)
    setEditingAdSpend(false)
  }, [adSpendInput, storageKey])

  const [retryIn, setRetryIn] = useState<number | null>(null)

  useEffect(() => {
    if (!(summaryQ.error instanceof ApiError) || summaryQ.error.status !== 429) {
      setRetryIn(null)
      return
    }
    const initial = parseApiRetryAfter(summaryQ.error) ?? 30
    setRetryIn(initial)
    const interval = setInterval(() => {
      setRetryIn((prev) => {
        if (prev === null) return null
        if (prev <= 1) {
          void summaryQ.refetch()
          return null
        }
        return prev - 1
      })
    }, 1000)
    return () => clearInterval(interval)
  }, [summaryQ.error, summaryQ.refetch])

  const errMsg = useMemo(() => {
    if (!summaryQ.error) return null
    if (summaryQ.error instanceof ApiError && summaryQ.error.status === 429) {
      if (retryIn != null && retryIn > 0) {
        return `Trop de requêtes — réessai dans ${retryIn}s`
      }
      return 'Trop de requêtes — patientez quelques secondes avant de changer les filtres.'
    }
    return summaryQ.error instanceof ApiError
      ? summaryQ.error.message
      : 'Analytics indisponibles.'
  }, [summaryQ.error, retryIn])

  const beRoasDisplay = summary?.cogsReliable && summary.beRoas != null ? summary.beRoas : null

  const campaignFilterOptions = useMemo(
    () =>
      (campaignsQ.data ?? []).map((c) => ({
        value: c.campaignId,
        label: c.campaignName || c.campaignId,
        hint: formatDualMoneyLabel(c.totalSpend, fxRate),
      })),
    [campaignsQ.data, fxRate],
  )

  const productFilterOptions = useMemo(
    () =>
      (productsQ.data?.products ?? []).map((p) => ({
        value: p.sku,
        label: p.designation,
        hint: `${p.sku} · ${p.unitsSold.toLocaleString('fr-FR')} u. · ${formatDualMoneyLabel(p.revenue, fxRate)}`,
      })),
    [productsQ.data?.products, fxRate],
  )

  const filtersActive =
    (appliedFilters?.campaignIds?.length ?? 0) > 0 ||
    (appliedFilters?.skus?.length ?? 0) > 0 ||
    appliedFilters?.fulfillmentType != null

  const fulfillmentFilterOptions = useMemo(() => {
    const types = summary?.activeFulfillmentTypes ?? []
    return types.map((type) => ({
      value: type,
      label: FULFILLMENT_TYPE_FILTER_LABELS[type],
    }))
  }, [summary?.activeFulfillmentTypes])

  const donutData = useMemo(
    () => buildDonutData(summary?.statusBreakdown),
    [summary?.statusBreakdown],
  )

  const donutSlices = useMemo(
    () =>
      donutData.map((d) => ({
        label: d.name,
        value: d.value,
        color: DONUT_COLORS[d.status] ?? '#94a3b8',
      })),
    [donutData],
  )

  const donutCenterValue = useMemo(() => {
    const totalRevenue = donutData.reduce((s, d) => s + d.value, 0)
    return formatDualMoneyLabel(totalRevenue, fxRate)
  }, [donutData, fxRate])

  if (!fulfillmentNavReady) {
    return <ErpPageLoadingCard />
  }

  if (!hasConnectedStore) {
    return (
      <StoreConnectionCallout description="Connectez une boutique pour voir vos analytics." />
    )
  }

  return (
    <div className="mx-auto w-full min-w-0 space-y-4">
      <AnalyticsDashboardToolbar
        periodFrom={periodFrom}
        periodTo={periodTo}
        onPeriodApply={(from, to) => {
          setPeriodFrom(from)
          setPeriodTo(to)
          setPreset('custom')
        }}
        preset={preset}
        onPresetApply={(key) => {
          const today = formatYmd(new Date())
          const ranges = {
            today: { from: today, to: today },
            '2d': { from: ymdDaysAgo(1), to: today },
            '7d': { from: ymdDaysAgo(6), to: today },
            '30d': { from: ymdDaysAgo(29), to: today },
          }
          const r = ranges[key]
          setPeriodFrom(r.from)
          setPeriodTo(r.to)
          setPreset(key)
        }}
        exportDisabled={!summary}
        onExportPdf={() => {
          if (summary) {
            void exportAnalyticsPdf(summary, monthLabel(periodFrom), fxRate, fxRateDate)
          }
        }}
        channels={channels}
        channelIntegrationId={channelIntegrationId}
        onChannelChange={setChannelIntegrationId}
        campaignOptions={campaignFilterOptions}
        selectedCampaignIds={selectedCampaignIds}
        onCampaignChange={onCampaignFilterChange}
        campaignsLoading={campaignsQ.isLoading}
        metaLiveConnected={metaLiveConnected}
        productOptions={productFilterOptions}
        selectedSkus={selectedSkus}
        onProductChange={onProductFilterChange}
        productsLoading={productsQ.isLoading}
        fulfillmentOptions={fulfillmentFilterOptions}
        selectedFulfillmentType={selectedFulfillmentType}
        onFulfillmentChange={onFulfillmentTypeChange}
        showPubSkeleton={showPubSkeleton}
        effectiveAdSpend={effectiveAdSpend}
        editingAdSpend={editingAdSpend}
        adSpendInput={adSpendInput}
        onAdSpendInputChange={setAdSpendInput}
        onCommitAdSpend={commitAdSpend}
        onStartEditAdSpend={() => {
          setAdSpendInput(String(adSpend))
          setEditingAdSpend(true)
        }}
        onCancelEditAdSpend={() => setEditingAdSpend(false)}
        manualAdSpend={adSpend}
        fxRate={fxRate}
      />

      {filtersActive && appliedFilters ? (
        <div
          className="rounded-lg border border-[#C7D2FE] bg-[#EEF2FF]/80 px-3 py-2 dark:border-indigo-900/50 dark:bg-indigo-950/30"
          role="status"
        >
          <p className="text-xs font-medium text-[#4338CA] dark:text-indigo-200">
            Métriques filtrées sur :{' '}
            {[
              appliedFilters.campaignNames?.length
                ? appliedFilters.campaignNames.join(', ')
                : null,
              appliedFilters.skus?.length
                ? appliedFilters.skus
                    .map((sku) => productFilterOptions.find((o) => o.value === sku)?.label ?? sku)
                    .join(', ')
                : null,
              appliedFilters.fulfillmentTypeLabel,
            ]
              .filter(Boolean)
              .join(' · ') || '—'}
            {' · '}
            {appliedFilters.ordersMatched} commande{appliedFilters.ordersMatched > 1 ? 's' : ''} sur{' '}
            {appliedFilters.ordersTotal} · Couverture UTM : {formatUtmPct(appliedFilters.utmCoverageRate)}
          </p>
          {appliedFilters.adSpendAllocationMethod === 'proportional' &&
          appliedFilters.adSpendAllocationSharePct != null ? (
            <p className="mt-1 text-xs text-amber-800 dark:text-amber-200">
              Pub allouée proportionnellement au revenu du mode sélectionné (
              {appliedFilters.adSpendAllocationSharePct.toLocaleString('fr-FR', {
                maximumFractionDigits: 1,
              })}
              % du total). Filtrez par campagne pour un ROAS exact.
            </p>
          ) : null}
          {appliedFilters.campaignIds?.length && appliedFilters.utmCoverageRate < 0.5 ? (
            <p className="mt-1 text-xs text-amber-800 dark:text-amber-200">
              Moins de 50% des commandes ont des données UTM — les métriques de cette campagne sont
              partielles.
            </p>
          ) : null}
        </div>
      ) : null}

      {summary && !summary.cogsReliable && summary.deliveredOrders > 0 ? (
        <div
          className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 dark:border-rose-900/50 dark:bg-rose-950/30"
          role="alert"
        >
          <p className="text-xs font-medium text-rose-900 dark:text-rose-200">
            COGS manquant — les métriques marge brute % et BE ROAS ne sont pas fiables. Vérifiez les
            mouvements stock OUTBOUND.
          </p>
        </div>
      ) : null}

      {dashboardWarnings.length ? (
        <div className="space-y-1 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 dark:border-amber-900/50 dark:bg-amber-950/30">
          {dashboardWarnings.map((w) => (
            <p key={w} className="text-xs text-amber-900 dark:text-amber-200">
              {w}
            </p>
          ))}
        </div>
      ) : null}

      {errMsg ? (
        <p className={cn('text-sm', academyTrendDown)} role="alert">
          {errMsg}
        </p>
      ) : null}

      {showDashboardSkeleton ? <AnalyticsDashboardBodySkeleton /> : null}

      {!showDashboardSkeleton && summary && summary.totalLeads === 0 ? (
        <AnalyticsCard className="py-16 text-center">
          <p className="text-lg font-medium text-[#1F2937] dark:text-foreground">
            Aucune commande sur cette période
          </p>
          <p className="mt-2 text-sm text-[#6B7280] dark:text-muted-foreground">
            Essayez une période plus large ou vérifiez la connexion de votre boutique.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                const today = formatYmd(new Date())
                setPeriodFrom(today)
                setPeriodTo(today)
                setPreset('today')
              }}
            >
              Aujourd&apos;hui
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                const today = formatYmd(new Date())
                setPeriodFrom(ymdDaysAgo(1))
                setPeriodTo(today)
                setPreset('2d')
              }}
            >
              2 jours
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                const today = formatYmd(new Date())
                setPeriodFrom(ymdDaysAgo(6))
                setPeriodTo(today)
                setPreset('7d')
              }}
            >
              7 jours
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                const today = formatYmd(new Date())
                setPeriodFrom(ymdDaysAgo(29))
                setPeriodTo(today)
                setPreset('30d')
              }}
            >
              30 jours
            </Button>
          </div>
        </AnalyticsCard>
      ) : null}

      {!showDashboardSkeleton && summary && summary.totalLeads > 0 ? (
        <>
          <AnalyticsSetupCards
            tenantId={tenantId}
            readiness={analyticsReadiness}
            summary={summary}
          />
          <MetricsSpreadsheetGrid
            summary={summary}
            animateReady={animateReady}
            token={token!}
            fromIso={debouncedRange.fromIso!}
            toIso={debouncedRange.toIso!}
            channelIntegrationId={debouncedFilters.channelIntegrationId}
            adSpend={debouncedFilters.effectiveAdSpend}
            fxRate={fxRate}
            appliedFilters={appliedFilters}
            campaignIds={debouncedFilters.selectedCampaignIds}
            skus={debouncedFilters.selectedSkus}
            fulfillmentType={debouncedFilters.selectedFulfillmentType || undefined}
            readiness={analyticsReadiness}
          />

          <Suspense fallback={<FulfillmentBreakdownSkeleton />}>
            <FulfillmentBreakdownSection
              rows={summary.fulfillmentBreakdown ?? []}
              fxRate={fxRate}
              ordersWithoutFulfillmentType={summary.ordersWithoutFulfillmentType ?? 0}
              fulfillmentConfigWarnings={summary.fulfillmentConfigWarnings ?? []}
            />
          </Suspense>

          {/* Revenue + Donut */}
          <section className="grid gap-6 lg:grid-cols-2">
            <Suspense
              fallback={
                <AnalyticsPanelSkeleton
                  accentClass="bg-[color-mix(in_srgb,var(--brand-green)_35%,white)]"
                  lineCount={11}
                  variant="list"
                />
              }
            >
              <AnalyticsRevenueCascade summary={summary} fxRate={fxRate} />
            </Suspense>

            <AnalyticsCard accent="violet">
              <SectionTitle>Répartition par statut</SectionTitle>
              <SectionDesc>Part du revenu par statut commande</SectionDesc>
              <div className="mt-4 flex min-h-[200px] items-center justify-center">
                <StatusDonut
                  data={donutSlices}
                  centerValue={donutCenterValue}
                  centerSubLabel="revenu"
                />
              </div>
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
            <Suspense
              fallback={
                <AnalyticsPanelSkeleton
                  accentClass="bg-[color-mix(in_srgb,var(--brand-orange)_30%,white)]"
                  variant="metrics"
                />
              }
            >
              <AnalyticsBeRoasPanel
                summary={summary}
                fxRate={fxRate}
                animateReady={animateReady}
                beRoasDisplay={beRoasDisplay}
              />
            </Suspense>

            <Suspense
              fallback={
                <AnalyticsPanelSkeleton
                  accentClass="bg-[color-mix(in_srgb,var(--brand-orange)_24%,white)]"
                  variant="metrics"
                />
              }
            >
              <AnalyticsMetaPanel
                summary={summary}
                effectiveAdSpend={effectiveAdSpend}
                metaLiveConnected={metaLiveConnected}
                metaMetricsLoading={metaMetricsQ.isLoading}
                periodFrom={periodFrom}
                periodTo={periodTo}
                fxRate={fxRate}
                fxRateDate={fxRateDate}
                utmCoverageRate={appliedFilters?.utmCoverageRate ?? 0}
                onEditAdSpend={() => {
                  setAdSpendInput(String(adSpend))
                  setEditingAdSpend(true)
                }}
              />
            </Suspense>
          </section>
        </>
      ) : null}
    </div>
  )
}
