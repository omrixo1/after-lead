import { BarChart3, Loader2, Lock, RefreshCw } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'

import { useAuth } from '@/auth/auth-context'
import { MetaBrandBadge } from '@/components/icons/MetaLogo'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { SkeletonCard, SkeletonTable } from '@/components/ui/Skeleton'
import { AppToastBanner, useAppToast } from '@/hooks/use-app-toast'
import {
  getMetaMetricsCampaigns,
  getMetaMetricsCrossReference,
  getMetaMetricsSummary,
  getMetaStatus,
  isMetaFullyConnected,
  triggerMetaManualSync,
  type MetaCrossReferenceRow,
  type MetaIntegrationStatusDto,
  type MetaMetricsSummary,
} from '@/lib/meta-api'
import { metaRangeFromPreset, type MetaDatePresetId } from '@/lib/meta-date-range'
import { ApiError } from '@/lib/api'
import { academyCard, academyPrimarySolidButtonClass } from '@/lib/academy-ui'
import { cn } from '@/lib/utils'

const PRESETS: { id: MetaDatePresetId; label: string }[] = [
  { id: '7d', label: '7 jours' },
  { id: '30d', label: '30 jours' },
  { id: 'this_month', label: 'Ce mois' },
  { id: 'last_month', label: 'Mois dernier' },
]

function formatMoney(n: number, currency: string) {
  try {
    return new Intl.NumberFormat('fr-FR', {
      style: 'currency',
      currency: currency.length === 3 ? currency : 'TND',
      maximumFractionDigits: 0,
    }).format(n)
  } catch {
    return `${Math.round(n)} ${currency}`
  }
}

function formatRoas(n: number) {
  if (!Number.isFinite(n) || n <= 0) return '—'
  return `×${n.toFixed(1)}`
}

function RoasBadge({ roas }: { roas: number }) {
  const cls =
    roas >= 3
      ? 'border-[#86EFAC] bg-[#F0FDF4] text-[#166534] dark:border-[#166534] dark:bg-[#14532D]/30'
      : roas >= 1
        ? 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/40'
        : 'border-red-200 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950/40'
  return (
    <Badge variant="outline" className={cn('tabular-nums', cls)}>
      {formatRoas(roas)}
    </Badge>
  )
}

function relativeSync(iso: string | null | undefined): string {
  if (!iso) return 'Jamais'
  const min = Math.floor((Date.now() - new Date(iso).getTime()) / 60_000)
  if (min < 1) return "à l'instant"
  if (min < 60) return `il y a ${min} min`
  const h = Math.floor(min / 60)
  if (h < 48) return `il y a ${h} h`
  return `il y a ${Math.floor(h / 24)} j`
}

export function MetaAdsPage() {
  const { token, user } = useAuth()
  const tenantId = user?.tenantId ?? undefined
  const [preset, setPreset] = useState<MetaDatePresetId>('30d')
  const [status, setStatus] = useState<MetaIntegrationStatusDto | null>(null)
  const [summary, setSummary] = useState<MetaMetricsSummary | null>(null)
  const [campaigns, setCampaigns] = useState<(MetaCrossReferenceRow & { metaClicks?: number })[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [noCachedData, setNoCachedData] = useState(false)
  const { toast, showSuccess, showError, dismiss } = useAppToast()

  const range = useMemo(() => metaRangeFromPreset(preset), [preset])
  const connected = isMetaFullyConnected(status)

  const loadStatus = useCallback(async () => {
    if (!token) return
    const row = await getMetaStatus(token, tenantId)
    setStatus(row)
    return row
  }, [token, tenantId])

  const loadMetricsFromCache = useCallback(async () => {
    if (!token || !connected) return
    setRefreshing(true)
    setError(null)
    try {
      const [s, rawCampaigns, c] = await Promise.all([
        getMetaMetricsSummary(token, range.from, range.to, tenantId),
        getMetaMetricsCampaigns(token, range.from, range.to, tenantId),
        getMetaMetricsCrossReference(token, range.from, range.to, tenantId),
      ])
      const clicksById = new Map(rawCampaigns.map((r) => [r.campaignId, r.clicks]))
      setSummary(s)
      setNoCachedData(s.hasData === false)
      setCampaigns(
        c.map((row) => ({
          ...row,
          metaClicks: clicksById.get(row.campaignId) ?? 0,
        })),
      )
      await loadStatus()
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        const body = e.body as { error?: string } | undefined
        if (body?.error === 'TOKEN_EXPIRED') {
          setError('Token Meta expiré — reconnectez dans Paramètres → Apps → Meta.')
        } else {
          setError(e.message)
        }
      } else {
        setError(e instanceof ApiError ? e.message : 'Chargement des métriques impossible.')
      }
    } finally {
      setRefreshing(false)
      setLoading(false)
    }
  }, [token, tenantId, range.from, range.to, connected, loadStatus])

  const handleManualRefresh = useCallback(async () => {
    if (!token) return
    setRefreshing(true)
    setError(null)
    try {
      await triggerMetaManualSync(token, tenantId).catch(() => {
        /* le cron rattrapera si l’appel échoue */
      })
      await new Promise((resolve) => setTimeout(resolve, 3000))
      await loadMetricsFromCache()
      showSuccess('Données Meta actualisées.')
    } catch (e) {
      const msg =
        e instanceof ApiError ? e.message : 'Synchronisation Meta impossible.'
      setError(msg)
      showError(msg)
      setRefreshing(false)
    }
  }, [token, tenantId, loadMetricsFromCache, showSuccess, showError])

  useEffect(() => {
    if (!token) return
    let cancelled = false
    ;(async () => {
      setLoading(true)
      try {
        const row = await loadStatus()
        if (cancelled) return
        if (!isMetaFullyConnected(row)) {
          setLoading(false)
        }
      } catch {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [token, loadStatus])

  useEffect(() => {
    if (!token || !connected) return
    void loadMetricsFromCache()
  }, [token, connected, preset, range.from, range.to, loadMetricsFromCache])

  const totalErpConfirmed = campaigns.reduce((s, c) => s + c.erpConfirmed, 0)
  const totalErpRevenue = campaigns.reduce((s, c) => s + c.erpRevenue, 0)
  const totalSpend = summary?.totalSpend ?? 0
  const avgRoas = totalSpend > 0 ? totalErpRevenue / totalSpend : 0
  const costPerOrder = totalErpConfirmed > 0 ? totalSpend / totalErpConfirmed : 0
  const currency = summary?.currency ?? status?.adAccountCurrency ?? 'TND'

  if (loading) {
    return (
      <div className="mx-auto w-full max-w-6xl space-y-6">
        <SkeletonCard />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <SkeletonCard key={i} />
          ))}
        </div>
        <SkeletonTable rows={6} columns={8} minWidth={880} />
      </div>
    )
  }

  if (!connected) {
    return (
      <div className="mx-auto max-w-2xl space-y-6">
        <article className={cn(academyCard, 'p-6')}>
          <div className="flex items-start gap-4">
            <MetaBrandBadge size="header" />
            <div className="min-w-0 flex-1 space-y-3">
              <h2 className="text-lg font-semibold">Meta Ads</h2>
              <p className="text-sm text-muted-foreground">
                Connectez Meta pour voir dépenses, campagnes et ROAS calculé sur vos commandes COD confirmées dans
                l&apos;ERP.
              </p>
              <ul className="list-inside list-disc text-sm text-muted-foreground">
                <li>Synthèse dépenses et performances</li>
                <li>Tableau campagnes avec ROAS ERP réel</li>
                <li>Croisement UTM campagne ↔ commandes confirmées</li>
              </ul>
              <Button asChild className={cn(academyPrimarySolidButtonClass, 'h-10')}>
                <Link to="/integrations/meta">
                  <Lock className="mr-2 size-4" aria-hidden />
                  Connecter dans Paramètres
                </Link>
              </Button>
            </div>
          </div>
        </article>
      </div>
    )
  }

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6">
      <AppToastBanner toast={toast} onDismiss={dismiss} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <BarChart3 className="size-5 text-[#0081FB]" aria-hidden />
          <h1 className="text-lg font-semibold">Meta Ads</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="rounded-lg"
            disabled={refreshing}
            onClick={() => void handleManualRefresh()}
          >
            {refreshing ? (
              <>
                <Loader2 className="size-4 animate-spin" aria-hidden />
                Actualisation…
              </>
            ) : (
              <>
                <RefreshCw className="mr-1 size-4" aria-hidden />
                Actualiser les données
              </>
            )}
          </Button>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Période">
            {PRESETS.map((p) => (
              <Button
                key={p.id}
                type="button"
                size="sm"
                variant={preset === p.id ? 'default' : 'outline'}
                className="rounded-lg"
                onClick={() => setPreset(p.id)}
              >
                {p.label}
              </Button>
            ))}
          </div>
        </div>
      </div>

      {error ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/30 dark:text-red-200">
          <p>{error}</p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-8 shrink-0"
            onClick={() => void handleManualRefresh()}
          >
            <RefreshCw className="mr-1 size-3.5" aria-hidden />
            Réessayer
          </Button>
        </div>
      ) : null}

      {noCachedData && !refreshing ? (
        <div className="rounded-lg border border-dashed border-[#E5E7EB] bg-[#FAFAFA]/80 px-4 py-6 text-center text-sm text-muted-foreground dark:border-border dark:bg-muted/20">
          <p className="font-medium text-foreground">Aucune donnée en cache pour cette période.</p>
          <p className="mt-1">
            Les métriques sont synchronisées toutes les heures. Lancez une synchronisation manuelle pour
            remplir le tableau.
          </p>
          <Button
            type="button"
            className="mt-4"
            disabled={refreshing}
            onClick={() => void handleManualRefresh()}
          >
            {refreshing ? (
              <>
                <Loader2 className="mr-2 size-4 animate-spin" aria-hidden />
                Actualisation…
              </>
            ) : (
              'Actualiser les données'
            )}
          </Button>
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: 'Dépenses Meta', value: formatMoney(totalSpend, currency) },
          { label: 'ROAS ERP réel', value: formatRoas(avgRoas) },
          { label: 'Cmd ERP confirmées', value: String(totalErpConfirmed) },
          { label: 'Coût / cmd confirmée', value: formatMoney(costPerOrder, currency) },
        ].map((kpi) => (
          <article key={kpi.label} className={cn(academyCard, 'px-4 py-4')}>
            <p className="text-xs font-medium text-muted-foreground">{kpi.label}</p>
            <p className="mt-1 text-2xl font-bold tabular-nums">{kpi.value}</p>
          </article>
        ))}
      </div>

      <p className="text-xs text-muted-foreground">
        <strong>ROAS ERP</strong> (métrique principale) = revenu commandes confirmées ÷ dépenses Meta.
        Le ROAS Meta (plateforme) est indicatif et souvent imprécis en COD. Les UTM campagne doivent être
        renseignés à la création commande pour un croisement fiable.
      </p>

      <article className={cn(academyCard, 'overflow-hidden')}>
        <div className="border-b border-[#E5E7EB] px-4 py-3 dark:border-border">
          <h2 className="text-sm font-semibold">Campagnes</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[880px] text-left text-sm">
            <thead className="bg-[#F9FAFB] text-xs uppercase tracking-wide text-muted-foreground dark:bg-muted/30">
              <tr>
                <th className="px-4 py-2.5 font-medium">Campagne</th>
                <th className="px-4 py-2.5 font-medium">Dépenses</th>
                <th className="px-4 py-2.5 font-medium">Clics</th>
                <th className="px-4 py-2.5 font-medium">Cmd ERP</th>
                <th className="px-4 py-2.5 font-medium">Confirmées</th>
                <th className="px-4 py-2.5 font-medium">Revenu ERP</th>
                <th className="px-4 py-2.5 font-medium">ROAS réel</th>
                <th className="px-4 py-2.5 font-medium">Coût/cmd</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E7EB] dark:divide-border">
              {refreshing && campaigns.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-muted-foreground">
                    <Loader2 className="mx-auto size-5 animate-spin" aria-hidden />
                  </td>
                </tr>
              ) : campaigns.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-muted-foreground">
                    Aucune campagne sur cette période.
                  </td>
                </tr>
              ) : (
                campaigns.map((row) => (
                  <tr key={row.campaignId} className="hover:bg-muted/20">
                    <td className="max-w-[200px] truncate px-4 py-2.5 font-medium" title={row.campaignName}>
                      {row.campaignName}
                    </td>
                    <td className="px-4 py-2.5 tabular-nums">{formatMoney(row.metaSpend, currency)}</td>
                    <td className="px-4 py-2.5 tabular-nums">{row.metaClicks ?? '—'}</td>
                    <td className="px-4 py-2.5 tabular-nums">{row.erpOrders}</td>
                    <td className="px-4 py-2.5 tabular-nums">{row.erpConfirmed}</td>
                    <td className="px-4 py-2.5 tabular-nums">{formatMoney(row.erpRevenue, currency)}</td>
                    <td className="px-4 py-2.5">
                      <RoasBadge roas={row.realROAS} />
                    </td>
                    <td className="px-4 py-2.5 tabular-nums">
                      {row.costPerConfirmedOrder > 0
                        ? formatMoney(row.costPerConfirmedOrder, currency)
                        : '—'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </article>

      <footer className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
        <p>
          Compte : <span className="font-medium text-foreground">{status?.adAccountName}</span>
          {' · '}
          Devise : {currency}
          {' · '}
          Dernière sync : {relativeSync(status?.lastSyncAt)}
        </p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="rounded-lg"
          disabled={refreshing}
          onClick={() => void handleManualRefresh()}
        >
          {refreshing ? (
            <>
              <Loader2 className="size-4 animate-spin" aria-hidden />
              Actualisation…
            </>
          ) : (
            <>
              <RefreshCw className="mr-1 size-4" aria-hidden />
              Actualiser les données
            </>
          )}
        </Button>
      </footer>
    </div>
  )
}
