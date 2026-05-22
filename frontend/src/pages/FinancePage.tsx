import { useQuery } from '@tanstack/react-query'
import { ChevronDown, Landmark, Loader2 } from 'lucide-react'
import { useLayoutEffect, useMemo, useState } from 'react'
import { useOutletContext, useSearchParams } from 'react-router-dom'

import type { AppLayoutOutletContext } from '@/components/layout/AppLayout'
import { useAuth } from '@/auth/auth-context'
import { useFulfillmentNavigation } from '@/context/fulfillment-navigation-context'
import { CodPeriodRangePicker } from '@/components/cod-period-range-picker'
import { FinancePayrollSection } from '@/components/finance/finance-payroll-section'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { StoreConnectionCallout } from '@/components/ui/store-connection-callout'
import { ApiError } from '@/lib/api'
import { academyCard } from '@/lib/academy-ui'
import { getFinanceSummary, type FinanceSummaryResponse } from '@/lib/finance-api'
import { listInventoryChannelIntegrations, type ChannelIntegrationSummary } from '@/lib/inventory-api'
import {
  TOOLBAR_DROPDOWN_MENU_CONTENT_CLASS,
  TOOLBAR_DROPDOWN_RADIO_ITEM_CLASS,
  toolbarDropdownTriggerClass,
} from '@/lib/toolbar-dropdown-ui'
import { cn } from '@/lib/utils'

const FINANCE_CHANNEL_ALL = '__all__'
const FINANCE_CHANNELS_EMPTY: ChannelIntegrationSummary[] = []

function startOfMonthYmd(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`
}

function endOfMonthYmd(): string {
  const d = new Date()
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0)
  const day = String(last.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${day}`
}

const ORDER_STATUS_LABEL: Record<string, string> = {
  PENDING: 'En attente',
  OPEN: 'Ouverte',
  CONFIRMED: 'Confirmée',
  SHIPPED: 'Expédiée',
  CANCELLED: 'Annulée',
  RETURNED: 'Retournée',
}

function statusLabel(s: string): string {
  return ORDER_STATUS_LABEL[s] ?? s
}

function codPipelineLabel(status: string): string {
  if (status === 'PENDING' || status === 'OPEN') return 'En attente confirmation'
  if (status === 'CONFIRMED') return 'Confirmées / en livraison'
  if (status === 'SHIPPED') return 'Livrées (à encaisser)'
  if (status === 'CANCELLED') return 'Annulées'
  if (status === 'RETURNED') return 'Retournées'
  return statusLabel(status)
}

type FinanceViewTab = 'overview' | 'payroll'

const FINANCE_VIEW_TABS: { id: FinanceViewTab; label: string }[] = [
  { id: 'overview', label: 'Résumé financier' },
  { id: 'payroll', label: 'Paie' },
]

const financeViewTabClass = (active: boolean) =>
  cn(
    'min-w-0 flex-1 rounded-lg px-2 py-2 text-center text-sm font-medium transition-colors sm:px-3',
    active
      ? 'bg-white text-[#1F2937] shadow-sm dark:bg-card dark:text-foreground'
      : 'text-muted-foreground hover:text-foreground',
  )

function KpiCard({ title, value }: { title: string; value: string }) {
  return (
    <div className="rounded-xl border border-[#E5E7EB] bg-white p-4 shadow-sm dark:border-border dark:bg-card">
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{title}</p>
      <p className="mt-2 text-2xl font-semibold tabular-nums text-[#1F2937] dark:text-foreground">{value}</p>
      <p className="mt-1 text-xs text-muted-foreground">TND</p>
    </div>
  )
}

function financeChannelDisplayLabel(
  channelIntegrationId: string,
  channels: ChannelIntegrationSummary[],
): string {
  if (!channelIntegrationId) return 'Toutes les boutiques'
  return channels.find((c) => c.id === channelIntegrationId)?.name ?? 'Boutique'
}

export function FinancePage() {
  const { user, token } = useAuth()
  const { isReady: fulfillmentNavReady, hasConnectedStore } = useFulfillmentNavigation()
  const { setPageHeaderEnd } = useOutletContext<AppLayoutOutletContext>()
  const [searchParams, setSearchParams] = useSearchParams()
  const viewTab: FinanceViewTab = searchParams.get('tab') === 'payroll' ? 'payroll' : 'overview'

  const setViewTab = (tab: FinanceViewTab) => {
    if (tab === 'overview') {
      setSearchParams({}, { replace: true })
      return
    }
    setSearchParams({ tab: 'payroll' }, { replace: true })
  }

  const [periodFrom, setPeriodFrom] = useState(startOfMonthYmd)
  const [periodTo, setPeriodTo] = useState(endOfMonthYmd)
  const [channelIntegrationId, setChannelIntegrationId] = useState<string>('')
  const [revenueCodOnly, setRevenueCodOnly] = useState(false)

  const financeQueriesEnabled = Boolean(
    token && user?.isSuperAdmin && fulfillmentNavReady && hasConnectedStore,
  )

  const fromIso = useMemo(() => {
    const d = new Date(periodFrom + 'T00:00:00')
    return Number.isNaN(d.getTime()) ? undefined : d.toISOString()
  }, [periodFrom])
  const toIso = useMemo(() => {
    const d = new Date(periodTo + 'T23:59:59.999')
    return Number.isNaN(d.getTime()) ? undefined : d.toISOString()
  }, [periodTo])

  const channelsQ = useQuery({
    queryKey: ['finance', 'channels'],
    queryFn: () => listInventoryChannelIntegrations(token!),
    enabled: financeQueriesEnabled && viewTab === 'overview',
  })

  const summaryQ = useQuery({
    queryKey: ['finance', 'summary', channelIntegrationId, fromIso, toIso, revenueCodOnly],
    queryFn: () =>
      getFinanceSummary(token!, {
        channelIntegrationId: channelIntegrationId || undefined,
        from: fromIso,
        to: toIso,
        codOnly: revenueCodOnly,
      }),
    enabled: Boolean(financeQueriesEnabled && fromIso && toIso && viewTab === 'overview'),
  })

  const summary = summaryQ.data
  const summaryErr = summaryQ.error
    ? summaryQ.error instanceof ApiError
      ? summaryQ.error.message
      : 'Résumé finance indisponible.'
    : null

  const channels = channelsQ.data ?? FINANCE_CHANNELS_EMPTY
  const channelsLoading = channelsQ.isPending && channels.length === 0

  useLayoutEffect(() => {
    if (!hasConnectedStore || !fulfillmentNavReady) {
      setPageHeaderEnd(null)
      return () => setPageHeaderEnd(null)
    }

    setPageHeaderEnd(
      <div className="flex flex-wrap items-center justify-end gap-2">
        <CodPeriodRangePicker
          periodFrom={periodFrom}
          periodTo={periodTo}
          onApply={(from, to) => {
            setPeriodFrom(from)
            setPeriodTo(to)
          }}
          ariaSummaryPrefix="Période finance"
        />
        {viewTab === 'overview' ? (
          <>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  id="finance-channel-integration"
                  disabled={channelsLoading}
                  className={toolbarDropdownTriggerClass(channelsLoading)}
                  aria-label="Choisir la boutique"
                >
                  <span className="min-w-0 truncate">
                    {financeChannelDisplayLabel(channelIntegrationId, channels)}
                  </span>
                  <ChevronDown className="size-3.5 shrink-0 opacity-70" aria-hidden />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="end"
                className={cn(
                  'min-w-[var(--radix-dropdown-menu-trigger-width)] max-w-[300px]',
                  TOOLBAR_DROPDOWN_MENU_CONTENT_CLASS,
                )}
              >
                <DropdownMenuRadioGroup
                  value={channelIntegrationId || FINANCE_CHANNEL_ALL}
                  onValueChange={(v) =>
                    setChannelIntegrationId(v === FINANCE_CHANNEL_ALL ? '' : v)
                  }
                >
                  <DropdownMenuRadioItem
                    value={FINANCE_CHANNEL_ALL}
                    className={TOOLBAR_DROPDOWN_RADIO_ITEM_CLASS}
                  >
                    Toutes les boutiques
                  </DropdownMenuRadioItem>
                  {channels.map((c) => (
                    <DropdownMenuRadioItem
                      key={c.id}
                      value={c.id}
                      className={TOOLBAR_DROPDOWN_RADIO_ITEM_CLASS}
                    >
                      {c.name}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className={toolbarDropdownTriggerClass(false)}
                  aria-label="Périmètre revenus"
                >
                  <span className="min-w-0 truncate">
                    {revenueCodOnly ? 'COD uniquement' : 'Toutes commandes'}
                  </span>
                  <ChevronDown className="size-3.5 shrink-0 opacity-70" aria-hidden />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className={TOOLBAR_DROPDOWN_MENU_CONTENT_CLASS}>
                <DropdownMenuRadioGroup
                  value={revenueCodOnly ? 'cod' : 'all'}
                  onValueChange={(v) => setRevenueCodOnly(v === 'cod')}
                >
                  <DropdownMenuRadioItem value="all" className={TOOLBAR_DROPDOWN_RADIO_ITEM_CLASS}>
                    Toutes commandes
                  </DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="cod" className={TOOLBAR_DROPDOWN_RADIO_ITEM_CLASS}>
                    COD uniquement
                  </DropdownMenuRadioItem>
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-9 rounded-lg border-[#E5E7EB] bg-white px-3 shadow-xs dark:border-border dark:bg-card"
              disabled={summaryQ.isPending}
              onClick={() => void summaryQ.refetch()}
            >
              {summaryQ.isPending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
              Actualiser
            </Button>
          </>
        ) : null}
      </div>,
    )
    return () => setPageHeaderEnd(null)
  }, [
    channelIntegrationId,
    channelsQ.data,
    channelsLoading,
    fulfillmentNavReady,
    hasConnectedStore,
    periodFrom,
    periodTo,
    summaryQ.isPending,
    viewTab,
  ])

  if (!user?.isSuperAdmin) {
    return (
      <article className={cn(academyCard, 'max-w-xl p-8')}>
        <div className="flex flex-col items-center gap-4 text-center">
          <div className="flex size-14 items-center justify-center rounded-lg bg-[#E5E7EB] dark:bg-muted">
            <Landmark className="size-7 text-[#6B7280]" aria-hidden />
          </div>
          <div className="space-y-2">
            <h2 className="text-lg font-semibold text-[#1F2937] dark:text-foreground">Accès réservé</h2>
            <p className="text-sm leading-relaxed text-[#6B7280] dark:text-muted-foreground">
              La page Finance est réservée aux super administrateurs.
            </p>
          </div>
        </div>
      </article>
    )
  }

  if (!fulfillmentNavReady) {
    return (
      <div className="space-y-6">
        <Card className="rounded-lg border-0 bg-card shadow-sm ring-1 ring-black/[0.04] dark:ring-white/10">
          <CardContent className="px-6 py-10">
            <div className="mx-auto flex max-w-2xl items-center justify-center py-6">
              <Loader2 className="size-7 animate-spin text-[#1F2937] dark:text-primary" aria-hidden />
            </div>
          </CardContent>
        </Card>
      </div>
    )
  }

  if (!hasConnectedStore) {
    return (
      <div className="space-y-6">
        <StoreConnectionCallout />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <p className="text-sm text-muted-foreground">
        Vue consolidée : revenus, coûts, marge estimative et paie équipe.
      </p>

      <div
        className="flex w-full gap-1 rounded-xl border border-[#E5E7EB] bg-[#FAFAFA]/80 p-1 dark:border-border dark:bg-muted/20 sm:gap-1.5"
        role="group"
        aria-label="Sections finance"
      >
        {FINANCE_VIEW_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setViewTab(tab.id)}
            className={financeViewTabClass(viewTab === tab.id)}
            aria-pressed={viewTab === tab.id}
          >
            <span className="truncate">{tab.label}</span>
          </button>
        ))}
      </div>

      {viewTab === 'overview' ? (
        <>
      {summaryErr ? (
        <p className="text-sm text-destructive" role="alert">
          {summaryErr}
        </p>
      ) : null}

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard title="Revenu brut" value={formatMoney(summary?.grossRevenueTnd)} />
        <KpiCard title="Revenu net" value={formatMoney(summary?.netRevenueTnd)} />
        <KpiCard title="COD en attente" value={formatMoney(summary?.codPendingTnd)} />
        <KpiCard title="Retours ce mois" value={formatMoney(summary?.returnsMonthTnd)} />
        <KpiCard title="Marge estimée" value={formatMoney(summary?.netMarginEstimateTnd)} />
      </section>

      <PipelineSection summary={summary} loading={summaryQ.isPending} />

      <CostsSection summary={summary} loading={summaryQ.isPending} />

          <ProfitSection summary={summary} loading={summaryQ.isPending} />
        </>
      ) : null}

      {viewTab === 'payroll' ? (
        <FinancePayrollSection periodFrom={periodFrom} periodTo={periodTo} />
      ) : null}
    </div>
  )
}

function formatMoney(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return '—'
  return new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 }).format(n)
}

function PipelineSection({ summary, loading }: { summary: FinanceSummaryResponse | undefined; loading: boolean }) {
  if (loading && !summary) {
    return (
      <article className={cn(academyCard, 'p-6')}>
        <Loader2 className="size-6 animate-spin text-muted-foreground" aria-hidden />
      </article>
    )
  }
  if (!summary) return null
  return (
    <article className={cn(academyCard)}>
      <header className="border-b border-border px-6 py-4">
        <h2 className="text-base font-semibold">Pipeline COD</h2>
        <p className="mt-1 text-xs text-muted-foreground">Commandes avec paiement à la livraison (période sélectionnée).</p>
      </header>
      <ul className="space-y-2 px-6 py-4 text-sm">
        {summary.codPipeline.map((r) => {
          const avg = r.count > 0 && r.sumTotalTnd != null ? r.sumTotalTnd / r.count : 0
          return (
            <li
              key={r.status}
              className="flex justify-between gap-2 border-b border-dashed border-border/80 py-1.5 last:border-0"
            >
              <span>{codPipelineLabel(r.status)}</span>
              <span className="tabular-nums text-right">
                {r.count} × {formatMoney(avg)} = {formatMoney(r.sumTotalTnd)} TND
              </span>
            </li>
          )
        })}
        <li className="flex justify-between gap-2 py-2 text-muted-foreground">
          <span>Encaissées (compta)</span>
          <span className="text-right text-xs">À connecter au suivi d&apos;encaissement</span>
        </li>
        <li className="flex justify-between gap-2 font-medium text-destructive">
          <span>Retours (valeur commandes retournées)</span>
          <span className="tabular-nums">-{formatMoney(summary.returnsMonthTnd)} TND</span>
        </li>
      </ul>
    </article>
  )
}

function CostsSection({ summary, loading }: { summary: FinanceSummaryResponse | undefined; loading: boolean }) {
  if (loading && !summary) return null
  if (!summary) return null
  const c = summary.costs
  return (
    <article className={cn(academyCard)}>
      <header className="border-b border-border px-6 py-4">
        <h2 className="text-base font-semibold">Coûts ce mois</h2>
      </header>
      <div className="space-y-4 px-6 py-4 text-sm">
        <div>
          <p className="font-semibold">Fulfillment Center</p>
          <ul className="mt-1 space-y-1 text-muted-foreground">
            <li>Traitement : {formatMoney(c.fulfillmentCenter.handlingTnd)} TND</li>
            <li>Emballage : {formatMoney(c.fulfillmentCenter.packagingTnd)} TND</li>
            <li>Livraison : {formatMoney(c.fulfillmentCenter.deliveryTnd)} TND</li>
            <li>Retours : {formatMoney(c.fulfillmentCenter.returnsTnd)} TND</li>
            <li>
              Stockage ({c.fulfillmentCenter.storageUnits} u.) : {formatMoney(c.fulfillmentCenter.storageTnd)} TND
            </li>
          </ul>
        </div>
        <div>
          <p className="font-semibold">Livraison externe / interne (estim.)</p>
          <ul className="mt-1 space-y-1 text-muted-foreground">
            <li>Livraisons : {formatMoney(c.logistics.deliveryCostTnd)} TND</li>
            <li>Retours (frais) : {formatMoney(c.logistics.returnCostTnd)} TND</li>
          </ul>
        </div>
        <div>
          <p className="font-semibold text-destructive">Marchandise endommagée</p>
          <p className="text-destructive tabular-nums">
            {formatMoney(c.damagedReturnsCostTnd)} TND
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Coût d&apos;achat des unités reçues en retour endommagé (période).
          </p>
        </div>
        <div>
          <p className="font-semibold">Coût produits (COGS)</p>
          <p className="text-muted-foreground">{formatMoney(c.cogsTnd)} TND</p>
        </div>
        <div>
          <p className="font-semibold">Salaires staff</p>
          <p className="text-muted-foreground">{formatMoney(c.staffTnd)} TND</p>
        </div>
        <div>
          <p className="font-semibold">Achats / dépenses</p>
          <p className="text-muted-foreground">{formatMoney(c.procurementTnd)} TND</p>
        </div>
        <div className="rounded-lg border border-dashed border-border bg-muted/20 px-3 py-2 text-muted-foreground">
          Publicité (Meta — bientôt) : connectez Meta pour voir les dépenses pub.
        </div>
        <div className="flex justify-between border-t border-border pt-3 font-semibold">
          <span>Total coûts</span>
          <span className="tabular-nums">{formatMoney(c.totalTnd)} TND</span>
        </div>
      </div>
    </article>
  )
}

function ProfitSection({ summary, loading }: { summary: FinanceSummaryResponse | undefined; loading: boolean }) {
  if (loading && !summary) return null
  if (!summary) return null
  const pct = summary.marginPercent
  return (
    <article className={cn(academyCard)}>
      <header className="border-b border-border px-6 py-4">
        <h2 className="text-base font-semibold">Marge nette estimée</h2>
      </header>
      <div className="space-y-2 px-6 py-4 text-sm">
        <div className="flex justify-between">
          <span>Revenu brut</span>
          <span className="tabular-nums">{formatMoney(summary.grossRevenueTnd)} TND</span>
        </div>
        <div className="flex justify-between text-destructive">
          <span>Retours</span>
          <span className="tabular-nums">-{formatMoney(summary.returnsMonthTnd)} TND</span>
        </div>
        <div className="flex justify-between font-medium">
          <span>Revenu net</span>
          <span className="tabular-nums">{formatMoney(summary.netRevenueTnd)} TND</span>
        </div>
        <div className="flex justify-between text-destructive">
          <span>Total coûts</span>
          <span className="tabular-nums">-{formatMoney(summary.costs.totalTnd)} TND</span>
        </div>
        <hr className="border-border" />
        <div className="flex justify-between text-base font-semibold">
          <span>Marge nette estimée</span>
          <span className="tabular-nums">
            {formatMoney(summary.netMarginEstimateTnd)} TND ({pct}%)
          </span>
        </div>
      </div>
    </article>
  )
}
