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
  ConfirmModal,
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
  reregisterShopifyWebhooks,
  syncAppConnection,
  type ConnectionRequestView,
} from '@/lib/apps-api'
import { appLogoBg, appLogoSrc } from '@/lib/apps-logos'
import {
  integrationLabel,
  fetchChannelOverview,
  updateChannel,
  type ChannelOverview,
} from '@/lib/sales-channels-api'
import { cn } from '@/lib/utils'
import { WooCommerceMerchantFlow } from '@/pages/apps/WooCommerceMerchantFlow'
import { SeparateStoreCard } from '@/pages/settings/SeparateStoreCard'
import { ShopifyHealthCard } from '@/pages/settings/ShopifyHealthCard'
import { SettingsToast, useSettingsToast } from '@/pages/settings/settings-ui'
import { currentAppDateLocale } from '@/lib/date-format'
import { isShopifyProtectedCustomerDataError, shopifyUserFacingError } from '@afterlead/shared'

import { getAppLocale, translate, useI18n, type MessageKey } from '@/lib/i18n'
import { useStageLabel } from '@/lib/stage-label'

function tr(key: MessageKey, vars?: Record<string, string | number>): string {
  return translate(getAppLocale(), key, vars)
}

const DISPLAY_STATUS: Record<string, { label: MessageKey; className: string }> = {
  connected: {
    label: 'channelsUi.conn.status.connected',
    className: 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300',
  },
  sync_late: {
    label: 'channelsUi.conn.status.sync_late',
    className: 'bg-amber-50 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200',
  },
  action_required: {
    label: 'channelsUi.conn.status.action_required',
    className: 'bg-red-50 text-red-800 dark:bg-red-950/40 dark:text-red-300',
  },
  disconnected: {
    label: 'channelsUi.conn.status.disconnected',
    className: 'bg-neutral-100 text-neutral-600 dark:bg-white/10 dark:text-neutral-300',
  },
}

const SHOPIFY_STEPS: MessageKey[] = [
  'channelsUi.conn.step.request',
  'channelsUi.conn.step.preparation',
  'channelsUi.conn.step.installation',
  'channelsUi.conn.step.connected',
]

function timeAgo(iso: string | null): string {
  if (!iso) return tr('channelsUi.conn.never')
  const ms = Date.now() - new Date(iso).getTime()
  if (!Number.isFinite(ms) || ms < 0) return tr('channelsUi.conn.justNow')
  if (ms < 60_000) return tr('channelsUi.conn.justNow')
  const min = Math.floor(ms / 60_000)
  if (min < 60) return tr('channelsUi.conn.minAgo', { count: min })
  const h = Math.floor(min / 60)
  if (h < 48) return tr('channelsUi.conn.hoursAgo', { count: h })
  const d = Math.floor(h / 24)
  return tr('channelsUi.conn.daysAgo', { count: d })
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
  const { t } = useI18n()
  const stageLabel = useStageLabel()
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
      showError(e instanceof Error ? e.message : t('channelsUi.shops.loadError'))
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
          {t('channelsUi.conn.ownerOnly')}
        </p>
      </Card>
    )
  }
  if (!overview) {
    return (
      <Card>
        <p className="text-[13.5px] text-neutral-600 dark:text-neutral-300">{t('channelsUi.conn.notFound')}</p>
        <Link to="/app/settings/canaux/canaux-vente" className="mt-2 inline-block text-body-md">
          {t('channelsUi.conn.back')}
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
      const res = await syncAppConnection(token, connection.id)
      showSuccess(t('channelsUi.conn.syncStarted', { count: res.synced }))
      await load()
    } catch (e) {
      showError(e instanceof Error ? e.message : t('channelsUi.conn.syncError'))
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
        showError(res.message || t('channelsUi.conn.reconnectPrep'))
        return
      }
      const url = res.installUrl || res.authorizeUrl
      if (!url) {
        showError(t('channelsUi.conn.reconnectLinkMissing'))
        return
      }
      window.open(url, '_blank', 'noopener,noreferrer')
    } catch (e) {
      showError(e instanceof Error ? e.message : t('channelsUi.conn.reconnectError'))
    } finally {
      setBusy(false)
    }
  }

  async function toggleChannelActive() {
    if (!token) return
    setBusy(true)
    try {
      await updateChannel(token, channel.id, { active: !channel.active })
      showSuccess(channel.active ? t('channelsUi.conn.channelDisabled') : t('channelsUi.conn.channelEnabled'))
      await load()
    } catch (e) {
      showError(e instanceof Error ? e.message : t('channelsUi.shops.actionError'))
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
      showSuccess(t('channelsUi.conn.disconnected'))
      await load()
    } catch (e) {
      showError(e instanceof Error ? e.message : t('channelsUi.conn.disconnectError'))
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
      <nav aria-label={t('channelsUi.conn.breadcrumb')} className="mb-3 flex flex-wrap items-center gap-1.5 text-[12.5px] text-neutral-400">
        <Link to="/app/settings/profil" className="hover:text-neutral-700 dark:hover:text-neutral-200">
          {t('channelsUi.conn.settings')}
        </Link>
        <ChevronRight className="size-3.5" />
        <Link to="/app/settings/canaux/canaux-vente" className="hover:text-neutral-700 dark:hover:text-neutral-200">
          {t('channelsUi.title')}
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
            <h2 className="text-chart-value tracking-tight text-neutral-900 dark:text-neutral-50">
              {channel.name} — {integrationLabel(channel.integration, t)}
            </h2>
            {statusInfo ? (
              <span className={cn('rounded-full px-2.5 py-0.5 text-[11.5px] font-medium', statusInfo.className)}>
                {t(statusInfo.label)}
              </span>
            ) : isManual ? (
              <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11.5px] font-medium text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">
                {t('channelsUi.conn.alwaysActive')}
              </span>
            ) : (
              <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-[11.5px] font-medium text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                {t('channelsUi.state.action_required')}
              </span>
            )}
            {!channel.active ? (
              <span className="rounded-full bg-neutral-100 px-2.5 py-0.5 text-[11.5px] font-medium text-neutral-500 dark:bg-white/[0.06] dark:text-neutral-400">
                {t('channelsUi.conn.channelDisabled')}
              </span>
            ) : null}
          </div>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-body-md text-neutral-500 dark:text-neutral-400">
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
              {t('channelsUi.conn.shopBadge', { name: channel.boutique.name })}
            </span>
          </p>
          {connection ? (
            <p className="mt-0.5 text-body-sm text-neutral-500 dark:text-neutral-400">
              {t('channelsUi.conn.missedByWebhook', { count: connection.missedByWebhook ?? 0 })}
            </p>
          ) : null}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {connection ? (
            <Button type="button" loading={syncing} onClick={() => void syncNow()}>
              <RefreshCw className="size-4" />
              {t('channelsUi.conn.syncNow')}
            </Button>
          ) : null}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button type="button" variant="outline" size="icon" className="size-9" aria-label={t('channelsUi.conn.moreActions')}>
                <MoreHorizontal className="size-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {connection ? (
                <DropdownMenuItem onSelect={() => void reconnect()}>{t('channelsUi.conn.reconnect')}</DropdownMenuItem>
              ) : null}
              <DropdownMenuItem onSelect={() => void toggleChannelActive()}>
                {channel.active ? t('channelsUi.conn.disableChannel') : t('channelsUi.conn.enableChannel')}
              </DropdownMenuItem>
              {connection ? (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem variant="destructive" onSelect={() => setConfirmDisconnect(true)}>
                    {t('channelsUi.conn.disconnect')}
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
          <KpiCard label={t('channelsUi.conn.kpi.today')} value={String(kpis.ordersToday)} />
          <KpiCard
            label={t('channelsUi.conn.kpi.week')}
            value={String(kpis.orders7d)}
            hint={
              kpis.deltaPct === null
                ? t('channelsUi.conn.kpi.firstWeek')
                : t('channelsUi.conn.kpi.delta', {
                    delta: kpis.deltaPct >= 0 ? `+${kpis.deltaPct}` : String(kpis.deltaPct),
                  })
            }
            delta={kpis.deltaPct}
          />
          <KpiCard label={t('channelsUi.conn.kpi.products')} value={String(kpis.productsSynced)} />
          <KpiCard
            label={t('channelsUi.conn.kpi.lastOrder')}
            value={kpis.lastOrderAt ? timeAgo(kpis.lastOrderAt) : '—'}
            hint={kpis.lastOrderNumber ? t('channelsUi.conn.kpi.orderNumber', { number: kpis.lastOrderNumber }) : undefined}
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
                  showError(e instanceof Error ? e.message : t('channelsUi.conn.requestError'))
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
                  showError(e instanceof Error ? e.message : t('channelsUi.conn.cancelError'))
                } finally {
                  setBusy(false)
                }
              }}
            />
          ) : !connection && channel.integration === 'woocommerce' ? (
            <Card>
              <h3 className="mb-1 text-heading-lg">{t('channelsUi.conn.connectWoo')}</h3>
              <p className="mb-4 text-body-md text-neutral-500">
                {t('channelsUi.conn.connectWooDesc')}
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
              <h3 className="mb-1 text-heading-lg">{t('channelsUi.conn.noConnection')}</h3>
              <p className="text-body-md text-neutral-500">
                {t('channelsUi.conn.noConnectionDesc')}
              </p>
              <Button type="button" className="mt-4" onClick={() => navigate('/app/settings/canaux')}>
                {t('channelsUi.conn.connect')}
              </Button>
            </Card>
          ) : (
            <>
              <Card>
                <h3 className="mb-4 text-heading-lg text-neutral-900 dark:text-neutral-50">
                  {t('channelsUi.conn.ordersReceived')}
                </h3>
                <div className="flex h-40 items-end gap-1.5" role="img" aria-label={t('channelsUi.conn.ordersReceived14d')}>
                  {overview.daily.map((d) => {
                    const date = new Date(d.date)
                    return (
                      <div key={d.date} className="flex min-w-0 flex-1 flex-col items-center gap-1.5">
                        <div
                          className="flex w-full items-end"
                          style={{ height: '7.5rem' }}
                          title={t('channelsUi.conn.dayBarTitle', {
                            count: d.count,
                            date: date.toLocaleDateString(currentAppDateLocale(), { weekday: 'short', day: 'numeric', month: 'short' }),
                          })}
                        >
                          <div
                            className={cn(
                              'w-full rounded-t-md transition-all',
                              d.count > 0 ? 'bg-primary/85' : 'bg-neutral-100 dark:bg-white/[0.05]',
                            )}
                            style={{ height: `${Math.max(d.count > 0 ? 6 : 3, (d.count / maxDaily) * 100)}%` }}
                          />
                        </div>
                        <span className="text-body-xs text-neutral-400">
                          {date.toLocaleDateString(currentAppDateLocale(), { weekday: 'narrow' })}
                          <br />
                          {date.getDate()}
                        </span>
                      </div>
                    )
                  })}
                </div>
              </Card>

              <Card>
                <h3 className="mb-3 text-heading-lg text-neutral-900 dark:text-neutral-50">
                  {t('channelsUi.conn.recentActivity')}
                </h3>
                {overview.activity.length === 0 ? (
                  <p className="text-body-md text-neutral-500">{t('channelsUi.conn.noActivity')}</p>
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
                        <span className="shrink-0 text-body-sm text-neutral-400">{timeAgo(event.at)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>

              {showWooReconnect && token ? (
                <Card>
                  <h3 className="mb-3 text-heading-lg">{t('channelsUi.conn.reconnectWoo')}</h3>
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
                <h3 className="text-heading-lg text-neutral-900 dark:text-neutral-50">
                  {t('channelsUi.conn.incoming')}
                </h3>
                <p className="mb-4 mt-1 text-[12.5px] leading-5 text-neutral-500 dark:text-neutral-400">
                  {t('channelsUi.conn.incomingDesc')}
                </p>
                <label className="grid max-w-md gap-1.5 text-[12.5px] font-medium text-neutral-700 dark:text-neutral-200">
                  {t('channelsUi.conn.arrivalStage')}
                  <select
                    aria-label={t('channelsUi.conn.arrivalStageAria')}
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
                          showSuccess(t('channelsUi.conn.arrivalSaved'))
                          return load()
                        })
                        .catch((err: Error) => showError(err.message))
                        .finally(() => setBusy(false))
                    }}
                    className="h-9 rounded-lg border border-neutral-200 bg-surface-2 px-2.5 text-body-md font-normal text-neutral-900 outline-none dark:border-white/10 dark:text-neutral-100"
                  >
                    <option value="">
                      {t('channelsUi.conn.defaultPendingStage')}
                      {defaultIncomingStage ? ` (${stageLabel(defaultIncomingStage)})` : ''}
                    </option>
                    {overview.incomingStages.map((stage) => (
                      <option key={stage.id} value={stage.id}>
                        {stageLabel(stage)}
                        {stage.isDefault ? t('channelsUi.conn.defaultStageSuffix') : ''}
                      </option>
                    ))}
                  </select>
                </label>
                {overview.incomingStages.length === 0 ? (
                  <p className="mt-2 text-body-sm text-neutral-400">
                    {t('channelsUi.conn.noStages')}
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
              <h3 className="mb-3 text-body-md text-neutral-900 dark:text-neutral-50">
                {t('channelsUi.conn.health.title')}
              </h3>
              <ul className="space-y-2.5 text-heading-md">
                <li className="flex items-center gap-2">
                  <HealthIcon state={health.ordersReception} />
                  {t('channelsUi.conn.health.orders')}
                </li>
                <li className="flex items-center gap-2">
                  <HealthIcon state={health.catalogSync} />
                  {t('channelsUi.conn.health.catalog')}
                </li>
                {health.stock.visible ? (
                  <li className="flex items-center gap-2">
                    <HealthIcon state={health.stock.state} />
                    {t('channelsUi.conn.health.stock')}
                  </li>
                ) : null}
                <li className="flex items-center gap-2">
                  <HealthIcon state={health.permissions} />
                  {t('channelsUi.conn.health.permissions')}
                </li>
              </ul>
              {connection.health !== 'ok' && connection.healthMessage ? (
                <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-[12.5px] leading-5 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
                  {connection.needsReconnect
                    ? t('channelsUi.conn.reconnectRequired')
                    : isShopifyProtectedCustomerDataError(connection.healthMessage) ||
                        isShopifyProtectedCustomerDataError(connection.lastError)
                      ? t('channelsUi.conn.pcdWebhookFix')
                      : connection.healthMessage}
                  {connection.health === 'sync_slow' ? t('channelsUi.conn.health.teamNotified') : ''}
                </p>
              ) : null}
              {connection.needsReconnect && channel.integration === 'shopify' ? (
                <Button
                  type="button"
                  size="sm"
                  className="mt-3"
                  loading={busy}
                  onClick={() => void reconnect()}
                >
                  {t('channelsUi.conn.reconnectNow')}
                </Button>
              ) : null}
              {connection.lastError && connection.health === 'ok' ? (
                <p className="mt-3 text-body-sm text-neutral-400">
                  {t('channelsUi.conn.lastError', {
                    error:
                      shopifyUserFacingError(connection.lastError, t('channelsUi.conn.pcdWebhookFix')) ??
                      connection.lastError,
                  })}
                </p>
              ) : null}
              {channel.integration === 'shopify' &&
              !connection.needsReconnect &&
              (connection.health !== 'ok' || connection.lastError) ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="mt-3"
                  onClick={() => {
                    if (!token) return
                    void reregisterShopifyWebhooks(token, connection.id)
                      .then(() => load())
                      .catch((e: Error) => showError(e.message))
                  }}
                >
                  {t('channelsUi.conn.retryWebhooks')}
                </Button>
              ) : null}
            </Card>
          ) : null}

          {connection && channel.integration === 'shopify' ? (
            <ShopifyHealthCard
              connectionId={connection.id}
              onMessage={(kind, text) => (kind === 'ok' ? showSuccess(text) : showError(text))}
            />
          ) : null}

          {!isManual && channel.integration !== 'pos' ? (
            <SeparateStoreCard
              channelId={channel.id}
              onDone={(message) => {
                showSuccess(message)
                void load()
              }}
              onError={showError}
            />
          ) : null}

          <Card>
            <h3 className="mb-3 text-body-md text-neutral-900 dark:text-neutral-50">
              {t('channelsUi.conn.details')}
            </h3>
            <dl className="space-y-2.5 text-label">
              <Detail label={t('channelsUi.conn.detail.shop')} value={channel.boutique.name} />
              <Detail
                label={t('channelsUi.conn.detail.channel')}
                value={`${channel.name}${channel.isDefault ? t('channelsUi.sales.defaultSuffix') : ''}`}
              />
              {connection ? (
                <>
                  <Detail
                    label={t('channelsUi.conn.detail.connectedSince')}
                    value={new Date(connection.createdAt).toLocaleDateString(currentAppDateLocale(), {
                      day: 'numeric',
                      month: 'long',
                      year: 'numeric',
                    })}
                  />
                  <Detail label={t('channelsUi.conn.detail.lastUpdate')} value={timeAgo(connection.lastUpdatedAt)} />
                  <Detail label={t('channelsUi.conn.detail.domain')} value={connection.externalAccountId} />
                </>
              ) : (
                <Detail
                  label={t('channelsUi.conn.detail.connection')}
                  value={isManual ? t('channelsUi.conn.detail.noneManual') : t('channelsUi.conn.detail.notConnected')}
                />
              )}
            </dl>
          </Card>

          <Card>
            <h3 className="mb-2 text-body-md text-neutral-900 dark:text-neutral-50">
              {t('channelsUi.conn.related')}
            </h3>
            <ul>
              <RelatedAnchor href="#commandes-entrantes" label={t('channelsUi.conn.incoming')} />
              <RelatedLink to="/app/settings/inventaire/regles-stock" label={t('channelsUi.conn.related.stockRules')} />
              <RelatedLink
                to="/app/products/catalog-sync"
                label={`${t('channelsUi.conn.related.catalogSync')}${overview.unmappedCount > 0 ? ` (${overview.unmappedCount})` : ''}`}
              />
            </ul>
          </Card>
        </aside>
      </div>

      <ConfirmModal
        open={confirmDisconnect}
        onOpenChange={setConfirmDisconnect}
        title={t('channelsUi.conn.disconnectTitle')}
        description={
          connection
            ? t('channelsUi.conn.disconnectDesc', { name: connection.name || connection.externalAccountId })
            : undefined
        }
        confirmLabel={t('channelsUi.conn.disconnect')}
        cancelLabel={t('common.cancel')}
        tone="danger"
        loading={busy}
        onConfirm={() => void disconnect()}
      />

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
        'rounded-2xl border border-neutral-200/90 bg-surface-2 p-4 shadow-card dark:border-neutral-800 sm:p-5',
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
      <p className="mt-1.5 text-display-sm leading-7 tabular-nums text-neutral-900 dark:text-neutral-50">
        {value}
      </p>
      {hint ? (
        <p className="mt-1 flex items-center gap-1 text-details text-neutral-500 dark:text-neutral-400">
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
  const { t } = useI18n()
  const state = view?.state ?? 'NOT_REQUESTED'
  const activeStep =
    state === 'READY_TO_INSTALL' ? 2 : state === 'IN_PROGRESS' || state === 'REQUESTED' ? 1 : 0
  return (
    <Card>
      <h3 className="mb-4 text-heading-lg text-neutral-900 dark:text-neutral-50">
        {t('channelsUi.conn.connectShopify')}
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
                    'inline-flex size-7 items-center justify-center rounded-full text-body-xs',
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
                    ['whitespace-nowrap', 'text-body-xs', 'font-medium'],
                    current || done ? 'text-neutral-800 dark:text-neutral-200' : 'text-neutral-400',
                  )}
                >
                  {t(label)}
                </span>
              </div>
              {i < SHOPIFY_STEPS.length - 1 ? (
                <div
                  className={cn(
                    ['mx-1', 'mb-5', 'h-px', 'flex-1'],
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
              <span className="text-body-md">{t('channelsUi.conn.shopifyDomain')}</span>
              <span className="text-body-xs text-neutral-400">{t('channelsUi.conn.shopifyDomainHint')}</span>
            </span>
            <input
              value={shopDomain}
              onChange={(e) => onShopDomainChange(e.target.value)}
              placeholder={t('channelsUi.conn.shopifyDomainPh')}
              className="h-10 w-full rounded-lg border border-neutral-200 bg-white px-3 text-body-md outline-none placeholder:text-neutral-400 focus:border-neutral-400 dark:border-white/10 dark:bg-white/[0.04]"
            />
          </label>
          <Button type="button" disabled={busy || !shopDomain.trim()} onClick={onSubmit} loading={busy}>
            {t('channelsUi.conn.continue')}
          </Button>
        </div>
      ) : state === 'REQUESTED' && view?.request ? (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-200/80 bg-amber-50/70 px-3.5 py-3 dark:border-amber-900/50 dark:bg-amber-950/30">
          <p className="min-w-0 flex-1 text-body-md">
            <span className="font-semibold">{view.request.externalAccountId}</span>
            <span className="text-neutral-500">
              {' '}
              {t('channelsUi.conn.requestReceived', {
                date: new Date(view.request.createdAt).toLocaleDateString(currentAppDateLocale()),
              })}
            </span>
          </p>
          <Button type="button" variant="outline" size="sm" disabled={busy} onClick={onCancel}>
            {t('channelsUi.conn.cancelRequest')}
          </Button>
        </div>
      ) : state === 'IN_PROGRESS' ? (
        <p className="rounded-xl border border-blue-200/80 bg-blue-50/70 px-3.5 py-3 text-body-md dark:border-blue-900/50 dark:bg-blue-950/30">
          {t('channelsUi.conn.inProgress')}
        </p>
      ) : state === 'READY_TO_INSTALL' ? (
        <div className="space-y-3">
          <p className="rounded-xl border border-blue-200/80 bg-blue-50/70 px-3.5 py-3 text-body-md dark:border-blue-900/50 dark:bg-blue-950/30">
            {t('channelsUi.conn.readyToInstall')}
          </p>
          {view?.installUrl ? (
            <Button type="button" onClick={() => window.open(view.installUrl!, '_blank', 'noopener,noreferrer')}>
              {t('channelsUi.conn.installInShopify')}
              <ExternalLink className="size-3.5" />
            </Button>
          ) : null}
        </div>
      ) : (
        <p className="text-button text-neutral-500">{t('channelsUi.conn.connecting')}</p>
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
