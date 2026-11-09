import { useEffect, useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Boxes,
  Check,
  CheckCircle2,
  ChevronRight,
  ExternalLink,
  Loader2,
  MoreHorizontal,
  Package,
  RefreshCw,
  ShoppingBag,
  XCircle,
} from 'lucide-react'

import { canManageApps } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  cancelConnectionRequest,
  createConnectionRequest,
  disconnectAppConnection,
  fetchProviderRequest,
  reauthorizeShopifyConnection,
  syncAppConnection,
  type ConnectionRequestView,
} from '@/lib/apps-api'
import { appLogoBg, appLogoSrc } from '@/lib/apps-logos'
import {
  INTEGRATION_LABEL,
  fetchChannelOverview,
  updateChannel,
  type ChannelOverview,
} from '@/lib/sales-channels-api'
import { cn } from '@/lib/utils'
import { WooCommerceMerchantFlow } from '@/pages/apps/WooCommerceMerchantFlow'
import { SettingsToast, useSettingsToast } from '@/pages/settings/settings-ui'
import { appDateLocale } from '@/lib/date-format'

const DISPLAY_STATUS: Record<string, { label: string; className: string }> = {
  connected: {
    label: 'Connectée',
    className: 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300',
  },
  sync_late: {
    label: 'Synchronisation en retard',
    className: 'bg-amber-50 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200',
  },
  action_required: {
    label: 'Action requise',
    className: 'bg-red-50 text-red-800 dark:bg-red-950/40 dark:text-red-300',
  },
  disconnected: {
    label: 'Déconnectée',
    className: 'bg-neutral-100 text-neutral-600 dark:bg-white/10 dark:text-neutral-300',
  },
}

const SHOPIFY_STEPS = ['Demande', 'Préparation', 'Installation', 'Connecté'] as const

function timeAgo(iso: string | null): string {
  if (!iso) return 'jamais'
  const ms = Date.now() - new Date(iso).getTime()
  if (!Number.isFinite(ms) || ms < 0) return 'à l’instant'
  if (ms < 60_000) return 'à l’instant'
  const min = Math.floor(ms / 60_000)
  if (min < 60) return `il y a ${min} min`
  const h = Math.floor(min / 60)
  if (h < 48) return `il y a ${h} h`
  const d = Math.floor(h / 24)
  return `il y a ${d} j`
}

function HealthIcon({ state }: { state: 'ok' | 'warn' | 'error' }) {
  if (state === 'ok') return <CheckCircle2 className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
  if (state === 'warn') return <AlertTriangle className="size-4 shrink-0 text-amber-600 dark:text-amber-400" />
  return <XCircle className="size-4 shrink-0 text-red-600 dark:text-red-400" />
}

/**
 * Page connexion d’UN canal de vente (modèle pour tous les canaux) :
 * pleine largeur — en-tête + actions, KPI, graphique 14 jours,
 * activité récente, santé de la connexion, détails et paramètres liés.
 */
export function SettingsChannelConnectionPage() {
  const { channelId = '' } = useParams()
  const navigate = useNavigate()
  const { token, user } = useAuth()
  const canManage = canManageApps(user)
  const { toast, showSuccess, showError, dismiss } = useSettingsToast()

  const [overview, setOverview] = useState<ChannelOverview | null>(null)
  const [providerView, setProviderView] = useState<ConnectionRequestView | null>(null)
  const [loading, setLoading] = useState(true)
  const [syncing, setSyncing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [confirmDisconnect, setConfirmDisconnect] = useState(false)
  const [showWooReconnect, setShowWooReconnect] = useState(false)
  const [shopDomain, setShopDomain] = useState('')

  async function load() {
    if (!token) return
    try {
      const data = await fetchChannelOverview(token, channelId)
      setOverview(data)
      if (data.channel.integration === 'shopify' && !data.connection) {
        const view = await fetchProviderRequest(token, 'shopify').catch(() => null)
        setProviderView(view)
      }
    } catch (e) {
      showError(e instanceof Error ? e.message : 'Chargement impossible')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, channelId])

  if (loading) return <ConnectionSkeleton />
  if (!canManage) {
    return (
      <Card>
        <p className="text-[13.5px] text-neutral-600 dark:text-neutral-300">
          Seuls le propriétaire et les administrateurs peuvent gérer les connexions des canaux.
        </p>
      </Card>
    )
  }
  if (!overview) {
    return (
      <Card>
        <p className="text-[13.5px] text-neutral-600 dark:text-neutral-300">Canal introuvable.</p>
        <Link to="/app/settings/canaux/canaux-vente" className="mt-2 inline-block text-[13px] font-medium">
          ← Retour aux canaux de vente
        </Link>
      </Card>
    )
  }

  const { channel, connection, kpis } = overview
  const isManual = channel.integration === 'manual'
  const statusInfo = connection
    ? (DISPLAY_STATUS[connection.displayStatus] ?? DISPLAY_STATUS.disconnected)
    : null
  const showKpis = Boolean(connection) || isManual
  const adminUrl = connection
    ? channel.integration === 'shopify'
      ? `https://admin.shopify.com/store/${connection.externalAccountId.replace(/\.myshopify\.com$/, '')}`
      : connection.externalAccountId.startsWith('http')
        ? connection.externalAccountId
        : `https://${connection.externalAccountId}`
    : null

  async function syncNow() {
    if (!token || !connection || syncing) return
    setSyncing(true)
    try {
      await syncAppConnection(token, connection.id)
      showSuccess('Synchronisation lancée')
      await load()
    } catch (e) {
      showError(e instanceof Error ? e.message : 'Synchronisation impossible')
    } finally {
      setSyncing(false)
    }
  }

  async function reconnect() {
    if (!token || !connection) return
    if (channel.integration === 'woocommerce') {
      setShowWooReconnect(true)
      return
    }
    if (channel.integration !== 'shopify') return
    setBusy(true)
    try {
      const res = await reauthorizeShopifyConnection(token, connection.id)
      if (res.needsAdminPrep) {
        showError(res.message || 'Reconnexion à préparer par notre équipe')
        return
      }
      const url = res.installUrl || res.authorizeUrl
      if (!url) {
        showError('Lien de reconnexion indisponible')
        return
      }
      window.open(url, '_blank', 'noopener,noreferrer')
    } catch (e) {
      showError(e instanceof Error ? e.message : 'Reconnexion impossible')
    } finally {
      setBusy(false)
    }
  }

  async function toggleChannelActive() {
    if (!token) return
    setBusy(true)
    try {
      await updateChannel(token, channel.id, { active: !channel.active })
      showSuccess(channel.active ? 'Canal désactivé' : 'Canal activé')
      await load()
    } catch (e) {
      showError(e instanceof Error ? e.message : 'Action impossible')
    } finally {
      setBusy(false)
    }
  }

  async function disconnect() {
    if (!token || !connection) return
    setBusy(true)
    try {
      // Confirmation déjà donnée sur cette page : on force la garde.
      await disconnectAppConnection(token, connection.id, undefined, { force: true })
      setConfirmDisconnect(false)
      showSuccess('Connexion déconnectée')
      await load()
    } catch (e) {
      showError(e instanceof Error ? e.message : 'Déconnexion impossible')
    } finally {
      setBusy(false)
    }
  }

  const maxDaily = Math.max(1, ...overview.daily.map((d) => d.count))
  const health = overview.health
  const defaultIncomingStage =
    overview.incomingStages.find((s) => s.isDefault) ?? overview.incomingStages[0] ?? null

  return (
    <div className="w-full">
      {/* Fil d’Ariane */}
      <nav aria-label="Fil d’Ariane" className="mb-3 flex flex-wrap items-center gap-1.5 text-[12.5px] text-neutral-400">
        <Link to="/app/settings/profil" className="hover:text-neutral-700 dark:hover:text-neutral-200">
          Réglages
        </Link>
        <ChevronRight className="size-3.5" />
        <Link to="/app/settings/canaux/canaux-vente" className="hover:text-neutral-700 dark:hover:text-neutral-200">
          Canaux
        </Link>
        <ChevronRight className="size-3.5" />
        <span className="font-medium text-neutral-700 dark:text-neutral-200">{channel.name}</span>
      </nav>

      {/* En-tête */}
      <header className="mb-5 flex flex-wrap items-center gap-4">
        <span
          className={cn(
            'inline-flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-black/5 p-2.5 dark:border-white/10',
            appLogoBg(channel.integration),
          )}
        >
          <img src={appLogoSrc(channel.integration, channel.logo ?? undefined)} alt="" className="size-full object-contain" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-[20px] font-semibold leading-6 tracking-tight text-neutral-900 dark:text-neutral-50">
              {channel.name} — {INTEGRATION_LABEL[channel.integration] ?? channel.integration}
            </h2>
            {statusInfo ? (
              <span className={cn('rounded-full px-2.5 py-0.5 text-[11.5px] font-medium', statusInfo.className)}>
                {statusInfo.label}
              </span>
            ) : isManual ? (
              <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11.5px] font-medium text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">
                Toujours actif
              </span>
            ) : (
              <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-[11.5px] font-medium text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                Action requise
              </span>
            )}
            {!channel.active ? (
              <span className="rounded-full bg-neutral-100 px-2.5 py-0.5 text-[11.5px] font-medium text-neutral-500 dark:bg-white/[0.06] dark:text-neutral-400">
                Canal désactivé
              </span>
            ) : null}
          </div>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-neutral-500 dark:text-neutral-400">
            {connection && adminUrl ? (
              <a
                href={adminUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 font-medium text-neutral-700 hover:underline dark:text-neutral-200"
              >
                {connection.externalAccountId}
                <ExternalLink className="size-3.5" />
              </a>
            ) : null}
            <span className="inline-flex items-center rounded-md bg-neutral-100 px-1.5 py-0.5 text-[11.5px] font-medium text-neutral-600 dark:bg-white/[0.06] dark:text-neutral-300">
              Boutique : {channel.boutique.name}
            </span>
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {connection ? (
            <Button type="button" disabled={syncing} onClick={() => void syncNow()}>
              {syncing ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
              Synchroniser maintenant
            </Button>
          ) : null}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button type="button" variant="outline" size="icon" className="size-9" aria-label="Plus d’actions">
                <MoreHorizontal className="size-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {connection ? (
                <DropdownMenuItem onSelect={() => void reconnect()}>Reconnecter</DropdownMenuItem>
              ) : null}
              <DropdownMenuItem onSelect={() => void toggleChannelActive()}>
                {channel.active ? 'Désactiver le canal' : 'Activer le canal'}
              </DropdownMenuItem>
              {connection ? (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem variant="destructive" onSelect={() => setConfirmDisconnect(true)}>
                    Déconnecter
                  </DropdownMenuItem>
                </>
              ) : null}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>

      {/* KPI */}
      {showKpis ? (
        <div className="mb-4 grid grid-cols-2 gap-3 xl:grid-cols-4">
          <KpiCard label="Commandes aujourd’hui" value={String(kpis.ordersToday)} />
          <KpiCard
            label="Commandes (7 j)"
            value={String(kpis.orders7d)}
            hint={
              kpis.deltaPct === null
                ? 'Première semaine de données'
                : kpis.deltaPct >= 0
                  ? `+${kpis.deltaPct} % vs 7 j précédents`
                  : `${kpis.deltaPct} % vs 7 j précédents`
            }
            delta={kpis.deltaPct}
          />
          <KpiCard label="Produits synchronisés" value={String(kpis.productsSynced)} />
          <KpiCard
            label="Dernière commande reçue"
            value={kpis.lastOrderAt ? timeAgo(kpis.lastOrderAt) : '—'}
            hint={kpis.lastOrderNumber ? `Commande #${kpis.lastOrderNumber}` : undefined}
          />
        </div>
      ) : null}

      <div className="grid items-start gap-4 lg:grid-cols-3">
        {/* Colonne principale */}
        <div className="min-w-0 space-y-4 lg:col-span-2">
          {!connection && channel.integration === 'shopify' ? (
            <ShopifyConnectState
              view={providerView}
              shopDomain={shopDomain}
              onShopDomainChange={setShopDomain}
              busy={busy}
              onSubmit={async () => {
                if (!token) return
                setBusy(true)
                try {
                  await createConnectionRequest(token, 'shopify', { externalAccountId: shopDomain })
                  await load()
                } catch (e) {
                  showError(e instanceof Error ? e.message : 'Demande impossible')
                } finally {
                  setBusy(false)
                }
              }}
              onCancel={async () => {
                if (!token) return
                setBusy(true)
                try {
                  await cancelConnectionRequest(token, 'shopify')
                  await load()
                } catch (e) {
                  showError(e instanceof Error ? e.message : 'Annulation impossible')
                } finally {
                  setBusy(false)
                }
              }}
            />
          ) : !connection && channel.integration === 'woocommerce' ? (
            <Card>
              <h3 className="mb-1 text-[15px] font-semibold">Connecter WooCommerce</h3>
              <p className="mb-4 text-[13px] text-neutral-500">
                Reliez le site de ce canal avec ses clés API pour recevoir ses commandes.
              </p>
              {token ? (
                <WooCommerceMerchantFlow
                  token={token}
                  manageApps={canManage}
                  connected={false}
                  onChanged={() => void load()}
                  onError={(m) => showError(m)}
                />
              ) : null}
            </Card>
          ) : !connection && !isManual ? (
            <Card>
              <h3 className="mb-1 text-[15px] font-semibold">Aucune connexion liée</h3>
              <p className="text-[13px] text-neutral-500">
                Lancez le flux de connexion du provider pour recevoir les commandes de ce canal.
              </p>
              <Button type="button" className="mt-4" onClick={() => navigate('/app/settings/canaux')}>
                Connecter
              </Button>
            </Card>
          ) : (
            <>
              <Card>
                <h3 className="mb-4 text-[15px] font-semibold text-neutral-900 dark:text-neutral-50">
                  Commandes reçues
                </h3>
                <div className="flex h-40 items-end gap-1.5" role="img" aria-label="Commandes reçues sur 14 jours">
                  {overview.daily.map((d) => {
                    const date = new Date(d.date)
                    return (
                      <div key={d.date} className="flex min-w-0 flex-1 flex-col items-center gap-1.5">
                        <div
                          className="flex w-full items-end"
                          style={{ height: '7.5rem' }}
                          title={`${d.count} commande${d.count > 1 ? 's' : ''} — ${date.toLocaleDateString(appDateLocale('fr'), { weekday: 'short', day: 'numeric', month: 'short' })}`}
                        >
                          <div
                            className={cn(
                              'w-full rounded-t-md transition-all',
                              d.count > 0 ? 'bg-primary/85' : 'bg-neutral-100 dark:bg-white/[0.05]',
                            )}
                            style={{ height: `${Math.max(d.count > 0 ? 6 : 3, (d.count / maxDaily) * 100)}%` }}
                          />
                        </div>
                        <span className="text-[10px] leading-none text-neutral-400">
                          {date.toLocaleDateString(appDateLocale('fr'), { weekday: 'narrow' })}
                          <br />
                          {date.getDate()}
                        </span>
                      </div>
                    )
                  })}
                </div>
              </Card>

              <Card>
                <h3 className="mb-3 text-[15px] font-semibold text-neutral-900 dark:text-neutral-50">
                  Activité récente
                </h3>
                {overview.activity.length === 0 ? (
                  <p className="text-[13px] text-neutral-500">Aucune activité pour le moment.</p>
                ) : (
                  <ul className="divide-y divide-neutral-100 dark:divide-white/5">
                    {overview.activity.map((event, i) => (
                      <li key={`${event.at}-${i}`} className="flex items-center gap-3 py-2.5">
                        <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-neutral-100 text-neutral-500 dark:bg-white/[0.06] dark:text-neutral-300">
                          {event.kind === 'order' ? (
                            <ShoppingBag className="size-4" />
                          ) : event.kind === 'catalog' ? (
                            <Package className="size-4" />
                          ) : (
                            <Boxes className="size-4" />
                          )}
                        </span>
                        {event.orderId ? (
                          <Link
                            to={`/app/orders?order=${event.orderId}`}
                            className="min-w-0 flex-1 truncate text-[13.5px] font-medium text-neutral-800 hover:underline dark:text-neutral-100"
                          >
                            {event.label}
                          </Link>
                        ) : (
                          <Link
                            to={event.kind === 'catalog' ? '/app/products' : '/app/products/movements'}
                            className="min-w-0 flex-1 truncate text-[13.5px] font-medium text-neutral-800 hover:underline dark:text-neutral-100"
                          >
                            {event.label}
                          </Link>
                        )}
                        <span className="shrink-0 text-[12px] text-neutral-400">{timeAgo(event.at)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>

              {showWooReconnect && token ? (
                <Card>
                  <h3 className="mb-3 text-[15px] font-semibold">Reconnecter WooCommerce</h3>
                  <WooCommerceMerchantFlow
                    token={token}
                    manageApps={canManage}
                    connected={false}
                    onChanged={() => {
                      setShowWooReconnect(false)
                      void load()
                    }}
                    onError={(m) => showError(m)}
                  />
                </Card>
              ) : null}

            </>
          )}

          {channel.integration === 'shopify' || channel.integration === 'woocommerce' ? (
            <Card className="scroll-mt-4" >
              <div id="commandes-entrantes">
                <h3 className="text-[15px] font-semibold text-neutral-900 dark:text-neutral-50">
                  Commandes entrantes
                </h3>
                <p className="mb-4 mt-1 text-[12.5px] leading-5 text-neutral-500 dark:text-neutral-400">
                  Étape où arrivent les nouvelles commandes de ce canal. Par défaut, elles
                  rejoignent l’étape par défaut du statut « En attente ». Seules les prochaines
                  commandes sont concernées.
                </p>
                <label className="grid max-w-md gap-1.5 text-[12.5px] font-medium text-neutral-700 dark:text-neutral-200">
                  Étape d’arrivée
                  <select
                    aria-label="Étape d’arrivée des commandes de ce canal"
                    value={channel.incomingStageId ?? ''}
                    disabled={busy}
                    onChange={(e) => {
                      const next = e.target.value
                      if (!token) return
                      setBusy(true)
                      updateChannel(token, channel.id, {
                        incomingStageId: next === '' ? null : next,
                      })
                        .then(() => {
                          showSuccess('Étape d’arrivée enregistrée')
                          return load()
                        })
                        .catch((err: Error) => showError(err.message))
                        .finally(() => setBusy(false))
                    }}
                    className="h-9 rounded-lg border border-neutral-200 bg-white px-2.5 text-[13px] font-normal text-neutral-900 outline-none dark:border-white/10 dark:bg-[#242424] dark:text-neutral-100"
                  >
                    <option value="">
                      Étape par défaut de « En attente »
                      {defaultIncomingStage ? ` (${defaultIncomingStage.name})` : ''}
                    </option>
                    {overview.incomingStages.map((stage) => (
                      <option key={stage.id} value={stage.id}>
                        {stage.name}
                        {stage.isDefault ? ' — par défaut' : ''}
                      </option>
                    ))}
                  </select>
                </label>
                {overview.incomingStages.length === 0 ? (
                  <p className="mt-2 text-[12px] text-neutral-400">
                    Aucune étape visible pour « En attente » — créez-en depuis Workflow des
                    commandes → Étapes.
                  </p>
                ) : null}
              </div>
            </Card>
          ) : null}
        </div>

        {/* Barre latérale */}
        <aside className="min-w-0 space-y-4">
          {connection && health ? (
            <Card>
              <h3 className="mb-3 text-[14px] font-semibold text-neutral-900 dark:text-neutral-50">
                État de la connexion
              </h3>
              <ul className="space-y-2.5 text-[13px]">
                <li className="flex items-center gap-2">
                  <HealthIcon state={health.ordersReception} />
                  Réception des commandes
                </li>
                <li className="flex items-center gap-2">
                  <HealthIcon state={health.catalogSync} />
                  Synchronisation du catalogue
                </li>
                {health.stock.visible ? (
                  <li className="flex items-center gap-2">
                    <HealthIcon state={health.stock.state} />
                    Stock (source : boutique)
                  </li>
                ) : null}
                <li className="flex items-center gap-2">
                  <HealthIcon state={health.permissions} />
                  Permissions
                </li>
              </ul>
              {connection.health !== 'ok' && connection.healthMessage ? (
                <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-[12.5px] leading-5 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
                  {connection.healthMessage}
                  {connection.health === 'sync_late' ? ' Notre équipe est prévenue.' : ''}
                </p>
              ) : null}
              {connection.lastError && connection.health === 'ok' ? (
                <p className="mt-3 text-[12px] text-neutral-400">Dernière erreur : {connection.lastError}</p>
              ) : null}
            </Card>
          ) : null}

          <Card>
            <h3 className="mb-3 text-[14px] font-semibold text-neutral-900 dark:text-neutral-50">Détails</h3>
            <dl className="space-y-2.5 text-[13px]">
              <Detail label="Boutique" value={channel.boutique.name} />
              <Detail
                label="Canal"
                value={`${channel.name}${channel.isDefault ? ' (par défaut)' : ''}`}
              />
              {connection ? (
                <>
                  <Detail
                    label="Connectée depuis"
                    value={new Date(connection.createdAt).toLocaleDateString(appDateLocale('fr'), {
                      day: 'numeric',
                      month: 'long',
                      year: 'numeric',
                    })}
                  />
                  <Detail label="Dernière mise à jour" value={timeAgo(connection.lastUpdatedAt)} />
                  <Detail label="Domaine" value={connection.externalAccountId} />
                </>
              ) : (
                <Detail label="Connexion" value={isManual ? 'Aucune (canal manuel)' : 'Non connectée'} />
              )}
            </dl>
          </Card>

          <Card>
            <h3 className="mb-2 text-[14px] font-semibold text-neutral-900 dark:text-neutral-50">
              Paramètres liés
            </h3>
            <ul>
              <RelatedAnchor href="#commandes-entrantes" label="Commandes entrantes" />
              <RelatedLink to="/app/settings/inventaire/regles-stock" label="Règles de stock" />
              <RelatedLink
                to="/app/products/catalog-sync"
                label={`Synchronisation catalogue${overview.unmappedCount > 0 ? ` (${overview.unmappedCount})` : ''}`}
              />
            </ul>
          </Card>
        </aside>
      </div>

      <Dialog open={confirmDisconnect} onOpenChange={setConfirmDisconnect}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Déconnecter cette connexion ?</DialogTitle>
            <DialogDescription>
              {connection
                ? `« ${connection.name || connection.externalAccountId} » ne synchronisera plus ses commandes et produits. L’historique After Lead est conservé, et le canal restera en place (sans connexion).`
                : ''}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setConfirmDisconnect(false)}>
              Annuler
            </Button>
            <Button type="button" variant="destructive" disabled={busy} onClick={() => void disconnect()}>
              {busy ? <Loader2 className="size-4 animate-spin" /> : null}
              Déconnecter
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {toast ? (
        <SettingsToast message={toast.message} tone={toast.tone} onDismiss={dismiss} />
      ) : null}
    </div>
  )
}

function Card({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        'rounded-2xl border border-neutral-200/90 bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,0.04)] dark:border-neutral-800 dark:bg-[#242424] dark:shadow-none sm:p-5',
        className,
      )}
    >
      {children}
    </div>
  )
}

function KpiCard({
  label,
  value,
  hint,
  delta,
}: {
  label: string
  value: string
  hint?: string
  delta?: number | null
}) {
  return (
    <Card className="p-4">
      <p className="text-[11.5px] font-medium uppercase tracking-wide text-neutral-400">{label}</p>
      <p className="mt-1.5 text-[22px] font-semibold leading-7 tabular-nums text-neutral-900 dark:text-neutral-50">
        {value}
      </p>
      {hint ? (
        <p className="mt-1 flex items-center gap-1 text-[12px] text-neutral-500 dark:text-neutral-400">
          {delta !== undefined && delta !== null ? (
            delta >= 0 ? (
              <ArrowUpRight className="size-3.5 text-emerald-600" />
            ) : (
              <ArrowDownRight className="size-3.5 text-red-500" />
            )
          ) : null}
          {hint}
        </p>
      ) : null}
    </Card>
  )
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="shrink-0 text-neutral-400">{label}</dt>
      <dd className="min-w-0 truncate text-right font-medium text-neutral-800 dark:text-neutral-100" title={value}>
        {value}
      </dd>
    </div>
  )
}

function RelatedAnchor({ href, label }: { href: string; label: string }) {
  return (
    <li>
      <a
        href={href}
        className="flex items-center justify-between gap-2 rounded-lg px-2 py-2 text-[13.5px] font-medium text-neutral-700 transition-colors hover:bg-neutral-50 dark:text-neutral-200 dark:hover:bg-white/[0.04]"
      >
        {label}
        <ChevronRight className="size-4 text-neutral-300" />
      </a>
    </li>
  )
}

function RelatedLink({ to, label }: { to: string; label: string }) {
  return (
    <li>
      <Link
        to={to}
        className="flex items-center justify-between gap-2 rounded-lg px-2 py-2 text-[13.5px] font-medium text-neutral-700 transition-colors hover:bg-neutral-50 dark:text-neutral-200 dark:hover:bg-white/[0.04]"
      >
        {label}
        <ChevronRight className="size-4 text-neutral-300" />
      </Link>
    </li>
  )
}

function ShopifyConnectState({
  view,
  shopDomain,
  onShopDomainChange,
  busy,
  onSubmit,
  onCancel,
}: {
  view: ConnectionRequestView | null
  shopDomain: string
  onShopDomainChange: (v: string) => void
  busy: boolean
  onSubmit: () => void
  onCancel: () => void
}) {
  const state = view?.state ?? 'NOT_REQUESTED'
  const activeStep =
    state === 'READY_TO_INSTALL' ? 2 : state === 'IN_PROGRESS' || state === 'REQUESTED' ? 1 : 0
  return (
    <Card>
      <h3 className="mb-4 text-[15px] font-semibold text-neutral-900 dark:text-neutral-50">
        Connecter Shopify
      </h3>
      <ol className="mb-6 flex items-center">
        {SHOPIFY_STEPS.map((label, i) => {
          const done = i < activeStep
          const current = i === activeStep
          return (
            <li key={label} className="flex min-w-0 flex-1 items-center last:flex-none">
              <div className="flex flex-col items-center gap-1.5">
                <span
                  className={cn(
                    'inline-flex size-7 items-center justify-center rounded-full text-[11px] font-semibold',
                    done && 'bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900',
                    current &&
                      'bg-neutral-900 text-white ring-4 ring-neutral-900/10 dark:bg-neutral-100 dark:text-neutral-900 dark:ring-white/10',
                    !done && !current && 'bg-neutral-100 text-neutral-400 dark:bg-white/10 dark:text-neutral-500',
                  )}
                >
                  {done ? <Check className="size-3.5" strokeWidth={2.5} /> : i + 1}
                </span>
                <span
                  className={cn(
                    'whitespace-nowrap text-[11px] font-medium',
                    current || done ? 'text-neutral-800 dark:text-neutral-200' : 'text-neutral-400',
                  )}
                >
                  {label}
                </span>
              </div>
              {i < SHOPIFY_STEPS.length - 1 ? (
                <div
                  className={cn(
                    'mx-1 mb-5 h-px flex-1',
                    i < activeStep ? 'bg-neutral-900 dark:bg-neutral-100' : 'bg-neutral-200 dark:bg-white/10',
                  )}
                />
              ) : null}
            </li>
          )
        })}
      </ol>

      {state === 'NOT_REQUESTED' ? (
        <div className="max-w-md space-y-3">
          <label className="flex flex-col gap-1.5">
            <span className="flex items-baseline justify-between gap-2">
              <span className="text-[13px] font-medium">Domaine Shopify</span>
              <span className="text-[11px] text-neutral-400">Paramètres → Domaines</span>
            </span>
            <input
              value={shopDomain}
              onChange={(e) => onShopDomainChange(e.target.value)}
              placeholder="ma-boutique.myshopify.com"
              className="h-10 w-full rounded-lg border border-neutral-200 bg-white px-3 text-[13px] outline-none placeholder:text-neutral-400 focus:border-neutral-400 dark:border-white/10 dark:bg-white/[0.04]"
            />
          </label>
          <Button type="button" disabled={busy || !shopDomain.trim()} onClick={onSubmit}>
            {busy ? <Loader2 className="size-4 animate-spin" /> : null}
            Continuer
          </Button>
        </div>
      ) : state === 'REQUESTED' && view?.request ? (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-200/80 bg-amber-50/70 px-3.5 py-3 dark:border-amber-900/50 dark:bg-amber-950/30">
          <p className="min-w-0 flex-1 text-[13px]">
            <span className="font-semibold">{view.request.externalAccountId}</span>
            <span className="text-neutral-500">
              {' '}
              — Demande reçue · {new Date(view.request.createdAt).toLocaleDateString(appDateLocale('fr'))}
            </span>
          </p>
          <Button type="button" variant="outline" size="sm" disabled={busy} onClick={onCancel}>
            Annuler la demande
          </Button>
        </div>
      ) : state === 'IN_PROGRESS' ? (
        <p className="rounded-xl border border-blue-200/80 bg-blue-50/70 px-3.5 py-3 text-[13px] dark:border-blue-900/50 dark:bg-blue-950/30">
          Notre équipe configure votre boutique — vous serez prévenu dès qu’elle est prête à
          installer.
        </p>
      ) : state === 'READY_TO_INSTALL' ? (
        <div className="space-y-3">
          <p className="rounded-xl border border-blue-200/80 bg-blue-50/70 px-3.5 py-3 text-[13px] dark:border-blue-900/50 dark:bg-blue-950/30">
            Prêt à installer — validez l’application dans Shopify pour terminer la connexion.
          </p>
          {view?.installUrl ? (
            <Button type="button" onClick={() => window.open(view.installUrl!, '_blank', 'noopener,noreferrer')}>
              Installer dans Shopify
              <ExternalLink className="size-3.5" />
            </Button>
          ) : null}
        </div>
      ) : (
        <p className="text-[13px] text-neutral-500">Connexion en cours…</p>
      )}
    </Card>
  )
}

function ConnectionSkeleton() {
  return (
    <div className="w-full animate-pulse">
      <div className="mb-3 h-4 w-64 rounded bg-neutral-100 dark:bg-white/[0.06]" />
      <div className="mb-5 flex items-center gap-4">
        <div className="size-14 rounded-2xl bg-neutral-100 dark:bg-white/[0.06]" />
        <div className="flex-1 space-y-2">
          <div className="h-6 w-72 rounded bg-neutral-100 dark:bg-white/[0.06]" />
          <div className="h-4 w-48 rounded bg-neutral-100 dark:bg-white/[0.06]" />
        </div>
        <div className="h-9 w-44 rounded-lg bg-neutral-100 dark:bg-white/[0.06]" />
      </div>
      <div className="mb-4 grid grid-cols-2 gap-3 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="h-24 rounded-2xl bg-neutral-100 dark:bg-white/[0.06]" />
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <div className="h-64 rounded-2xl bg-neutral-100 dark:bg-white/[0.06]" />
          <div className="h-56 rounded-2xl bg-neutral-100 dark:bg-white/[0.06]" />
        </div>
        <div className="space-y-4">
          <div className="h-48 rounded-2xl bg-neutral-100 dark:bg-white/[0.06]" />
          <div className="h-44 rounded-2xl bg-neutral-100 dark:bg-white/[0.06]" />
        </div>
      </div>
    </div>
  )
}
