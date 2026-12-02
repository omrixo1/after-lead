import { useEffect, useState } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { Bell, ChevronRight, RefreshCw, Trash2, Truck } from 'lucide-react'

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
  connectApp,
  disconnectAppConnection,
  fetchAppConnections,
  fetchProviderRequest,
  type ConnectionRequestView,
  type MerchantConnectionCard,
} from '@/lib/apps-api'
import { useI18n } from '@/lib/i18n'
import {
  fetchConnectionUsage,
  fetchIntegrationsCatalog,
  fetchUnifiedConnections,
  testAppConnection,
  type ConnectionUsageResult,
  type IntegrationCatalogEntry,
  type UnifiedConnectionRow,
} from '@/lib/integrations-api'
import { useInvalidateConnectionStates } from '@/lib/integrations-queries'
import { useQueryScope } from '@/lib/use-query-scope'
import {
  connectShipper,
  disconnectShipper,
  fetchShipperAccount,
  syncShipper,
  type ShipperAccount,
} from '@/lib/shipper-api'
import { fetchCarrierAccounts, type CarrierAccount } from '@/lib/shipping-api'
import { IntigoSettingsPanel } from '@/pages/settings/IntigoSettingsPanel'
import { ShopifyMerchantFlow } from '@/pages/apps/ShopifyMerchantFlow'
import { WooCommerceMerchantFlow } from '@/pages/apps/WooCommerceMerchantFlow'
import { IntegrationLogo, IntegrationStatusPill } from '@/pages/settings/integrations-ui'
import {
  SettingsReadonlyBanner,
  SettingsToast,
  useSettingsToast,
} from '@/pages/settings/settings-ui'
import { SkeletonForm } from '@afterlead/ui'

const NOTIFY_KEY = 'apps.notify'

const inputClass =
  'h-9 rounded-lg border border-neutral-200 bg-white px-2.5 text-[13px] font-normal text-neutral-900 outline-none dark:border-white/10 dark:bg-white/[0.04] dark:text-neutral-100'

type DeleteState = {
  id: string
  name: string
  kind: 'app' | 'shipper'
  usage: ConnectionUsageResult | null
  checking: boolean
  busy: boolean
}

export function SettingsIntegrationDetailPage() {
  const { provider = '' } = useParams()
  const { t } = useI18n()
  const { token, user } = useAuth()
  const scope = useQueryScope()
  const invalidateConnectionStates = useInvalidateConnectionStates()
  const navigate = useNavigate()
  const manage = canManageApps(user)
  const { toast, showSuccess, showError, dismiss } = useSettingsToast()

  const [entry, setEntry] = useState<IntegrationCatalogEntry | null>(null)
  const [loading, setLoading] = useState(true)
  const [notified, setNotified] = useState<boolean>(() => {
    try {
      const raw = localStorage.getItem(NOTIFY_KEY)
      return raw ? Boolean((JSON.parse(raw) as Record<string, boolean>)[provider]) : false
    } catch {
      return false
    }
  })

  // Flux guidés Shopify / WooCommerce
  const [providerView, setProviderView] = useState<ConnectionRequestView | null>(null)
  const [wooConnected, setWooConnected] = useState(false)
  // Comptes unifiés du provider (panneaux génériques)
  const [accounts, setAccounts] = useState<UnifiedConnectionRow[]>([])
  // Shipper
  const [shipper, setShipper] = useState<ShipperAccount | null>(null)
  const [shipperKey, setShipperKey] = useState('')
  // Transporteurs
  const [carrierAccounts, setCarrierAccounts] = useState<CarrierAccount[]>([])
  // Formulaire générique api_key
  const [form, setForm] = useState({ name: '', account: '', key: '' })
  const [busy, setBusy] = useState(false)
  const [deleteState, setDeleteState] = useState<DeleteState | null>(null)

  const isShopify = provider === 'shopify'
  const isWoo = provider === 'woocommerce'
  const isShipper = provider === 'shipper'
  const isIntigo = provider === 'intigo'
  const isCarrier = entry?.category === 'carrier' || entry?.group === 'carrier'

  function loadAccounts() {
    if (!token) return
    fetchUnifiedConnections(token)
      .then((rows) => setAccounts(rows.filter((row) => row.provider === provider)))
      .catch(() => setAccounts([]))
  }

  function loadShipper() {
    if (!token) return
    fetchShipperAccount(token)
      .then(setShipper)
      .catch(() => setShipper(null))
  }

  function reloadAll() {
    void invalidateConnectionStates(scope)
    loadAccounts()
    if (isShipper) loadShipper()
    if (isWoo && token) {
      fetchAppConnections(token, 'woocommerce')
        .then((rows) => setWooConnected(rows.some((r) => r.status === 'CONNECTED')))
        .catch(() => setWooConnected(false))
    }
    if (isShopify && token) {
      fetchProviderRequest(token, 'shopify')
        .then(setProviderView)
        .catch((err: Error) => showError(err.message))
    }
  }

  // Changement de provider : repartir d’un état de chargement propre
  // (ajustement d’état pendant le rendu, patron React recommandé).
  const [prevProvider, setPrevProvider] = useState(provider)
  if (prevProvider !== provider) {
    setPrevProvider(provider)
    setLoading(true)
    setEntry(null)
  }

  useEffect(() => {
    if (!token) return
    let cancelled = false
    fetchIntegrationsCatalog(token)
      .then((rows) => {
        if (cancelled) return
        setEntry(rows.find((row) => row.key === provider) ?? null)
        setLoading(false)
      })
      .catch((err: Error) => {
        if (cancelled) return
        showError(err.message)
        setLoading(false)
      })
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, provider])

  useEffect(() => {
    if (!token || loading) return
    loadAccounts()
    if (isShipper) loadShipper()
    if (isWoo) {
      fetchAppConnections(token, 'woocommerce')
        .then((rows) => setWooConnected(rows.some((r) => r.status === 'CONNECTED')))
        .catch(() => setWooConnected(false))
    }
    if (isShopify) {
      fetchProviderRequest(token, 'shopify')
        .then(setProviderView)
        .catch((err: Error) => showError(err.message))
    }
    if (entry && (entry.category === 'carrier' || entry.group === 'carrier')) {
      fetchCarrierAccounts(token)
        .then((res) => setCarrierAccounts(res.items.filter((a) => a.carrierKey === provider)))
        .catch(() => setCarrierAccounts([]))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, provider, loading, entry?.key])

  function notify() {
    try {
      const raw = localStorage.getItem(NOTIFY_KEY)
      const map = raw ? (JSON.parse(raw) as Record<string, boolean>) : {}
      map[provider] = true
      localStorage.setItem(NOTIFY_KEY, JSON.stringify(map))
    } catch {
      /* stockage indisponible */
    }
    setNotified(true)
    showSuccess(t('settings.integrations.notified'))
  }

  async function submitGenericConnect() {
    if (!token || busy) return
    setBusy(true)
    try {
      await connectApp(token, provider, {
        name: form.name.trim() || undefined,
        externalAccountId: form.account.trim() || undefined,
        credentials: form.key.trim() ? { apiKey: form.key.trim() } : undefined,
      })
      showSuccess(t('settings.integrations.status.connected'))
      setForm({ name: '', account: '', key: '' })
      reloadAll()
    } catch (e) {
      showError(e instanceof Error ? e.message : t('common.error'))
    } finally {
      setBusy(false)
    }
  }

  async function submitShipperConnect() {
    if (!token || busy || !shipperKey.trim()) return
    setBusy(true)
    try {
      await connectShipper(token, shipperKey.trim())
      showSuccess(t('settings.integrations.status.connected'))
      setShipperKey('')
      void invalidateConnectionStates(scope)
      loadShipper()
      loadAccounts()
    } catch (e) {
      showError(e instanceof Error ? e.message : t('common.error'))
    } finally {
      setBusy(false)
    }
  }

  async function testRow(row: UnifiedConnectionRow) {
    if (!token) return
    setBusy(true)
    try {
      if (row.kind === 'shipper') {
        await syncShipper(token)
        showSuccess(t('settings.integrations.testOk'))
      } else {
        const res = await testAppConnection(token, row.id)
        if (res.ok) showSuccess(res.message || t('settings.integrations.testOk'))
        else showError(res.message)
      }
      void invalidateConnectionStates(scope)
      loadAccounts()
    } catch (e) {
      showError(e instanceof Error ? e.message : t('common.error'))
    } finally {
      setBusy(false)
    }
  }

  function openDelete(row: { id: string; name: string; kind: 'app' | 'shipper' }) {
    if (row.kind !== 'app' || !token) {
      setDeleteState({ ...row, usage: null, checking: false, busy: false })
      return
    }
    setDeleteState({ ...row, usage: null, checking: true, busy: false })
    fetchConnectionUsage(token, row.id)
      .then((usage) =>
        setDeleteState((prev) =>
          prev && prev.id === row.id ? { ...prev, usage, checking: false } : prev,
        ),
      )
      .catch(() =>
        setDeleteState((prev) =>
          prev && prev.id === row.id ? { ...prev, checking: false } : prev,
        ),
      )
  }

  async function confirmDelete() {
    if (!token || !deleteState || deleteState.busy) return
    setDeleteState({ ...deleteState, busy: true })
    try {
      if (deleteState.kind === 'shipper') await disconnectShipper(token)
      else await disconnectAppConnection(token, deleteState.id, undefined, { force: true })
      showSuccess(t('settings.integrations.deleted'))
      setDeleteState(null)
      reloadAll()
    } catch (e) {
      showError(e instanceof Error ? e.message : t('common.error'))
      setDeleteState((prev) => (prev ? { ...prev, busy: false } : prev))
    }
  }

  function onShopifyDisconnect(card: MerchantConnectionCard) {
    openDelete({ id: card.id, name: card.name, kind: 'app' })
  }

  const blockReason = deleteState?.usage?.blockReason ?? null
  const firstChannel = deleteState?.usage?.salesChannels[0] ?? null

  // Intigo lives under Livraison (breadcrumb + left nav).
  if (provider === 'intigo') {
    return <Navigate to="/app/settings/livraison/intigo" replace />
  }

  return (
    <div>
      <nav
        aria-label={t('settings.nav.integrations')}
        className="mb-4 flex flex-wrap items-center gap-1.5 text-[12.5px] text-neutral-400"
      >
        <span>{t('settings.integrations.breadcrumb.settings')}</span>
        <ChevronRight className="size-3.5" />
        <Link to="/app/settings/integrations" className="transition-colors hover:text-neutral-700 dark:hover:text-neutral-200">
          {t('settings.integrations.breadcrumb.integrations')}
        </Link>
        <ChevronRight className="size-3.5" />
        <span className="font-medium text-neutral-700 dark:text-neutral-200">
          {entry?.displayName ?? provider}
        </span>
      </nav>

      {!manage ? <SettingsReadonlyBanner /> : null}

      {loading ? (
        <div className="h-[220px] animate-pulse rounded-2xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-800" />
      ) : !entry ? (
        <div className="rounded-2xl border border-dashed border-neutral-200 px-4 py-16 text-center text-[13px] text-neutral-500 dark:border-neutral-800">
          {t('settings.integrations.detail.unknown')}
        </div>
      ) : (
        <>
          {/* Intigo owns its header (chips + disconnect) inside IntigoSettingsPanel. */}
          {!isIntigo ? (
            <header className="mb-6 flex flex-wrap items-center gap-3.5">
              <IntegrationLogo
                provider={entry.key}
                displayName={entry.displayName}
                logo={entry.logo || undefined}
                soon={Boolean(entry.comingSoon)}
              />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-[20px] font-semibold tracking-tight text-neutral-900 dark:text-neutral-100">
                    {entry.displayName}
                  </h1>
                  {entry.comingSoon ? (
                    <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-[11px] font-medium text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400">
                      {t('settings.integrations.soon')}
                    </span>
                  ) : entry.connectedCount > 0 ? (
                    <span className="rounded-full bg-green-50 px-2 py-0.5 text-[11px] font-medium text-green-700 dark:bg-green-500/10 dark:text-green-300">
                      {t('settings.integrations.connectedBadge', { count: entry.connectedCount })}
                    </span>
                  ) : null}
                </div>
              </div>
            </header>
          ) : null}

          {entry.comingSoon ? (
            <section className="rounded-2xl border border-dashed border-surface-border bg-surface-2 p-5">
              <p className="text-[13px] leading-relaxed text-neutral-600 dark:text-neutral-300">
                {t('settings.integrations.detail.soonBody')}
              </p>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="mt-4"
                disabled={notified}
                onClick={notify}
              >
                <Bell className="size-3.5" />
                {notified ? t('settings.integrations.notified') : t('settings.integrations.notify')}
              </Button>
            </section>
          ) : isShopify && token ? (
            <section className="rounded-2xl border border-surface-border bg-surface-2 shadow-card p-5">
              {providerView ? (
                <ShopifyMerchantFlow
                  token={token}
                  manageApps={manage}
                  view={providerView}
                  onChanged={reloadAll}
                  onError={showError}
                  onDisconnect={onShopifyDisconnect}
                />
              ) : (
                <SkeletonForm fields={3} />
              )}
            </section>
          ) : isWoo && token ? (
            <section className="rounded-2xl border border-surface-border bg-surface-2 shadow-card p-5">
              <WooCommerceMerchantFlow
                token={token}
                manageApps={manage}
                connected={wooConnected}
                onChanged={reloadAll}
                onError={showError}
              />
            </section>
          ) : isIntigo ? (
            <IntigoSettingsPanel />
          ) : isShipper ? (
            <section className="rounded-2xl border border-surface-border bg-surface-2 shadow-card p-5">
              {shipper?.connected ? (
                <div className="grid gap-4">
                  <div className="flex flex-wrap items-center gap-3">
                    <IntegrationStatusPill status="connected" />
                    <span className="text-[13px] font-medium text-neutral-800 dark:text-neutral-100">
                      {shipper.orgName ?? 'Shipper'}
                    </span>
                    {shipper.serviceMode === 'DELIVERY_ONLY' ? (
                      <span className="text-[12.5px] text-neutral-500">{t('shippingUi.app.modeDelivery')}</span>
                    ) : shipper.warehouse ? (
                      <span className="text-[12.5px] text-neutral-500">
                        {t('settings.integrations.usedBy.warehouse')} : {shipper.warehouse.name}
                      </span>
                    ) : null}
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    className="w-fit"
                    onClick={() => navigate('/app/settings/livraison/shipper')}
                  >
                    <Truck className="size-3.5" />
                    {t('settings.integrations.openSettings')}
                  </Button>
                  {manage ? (
                    <div className="flex flex-wrap gap-2">
                      {shipper.serviceMode === 'DELIVERY_ONLY' ? null : (
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={busy}
                        onClick={() => {
                          if (!token) return
                          setBusy(true)
                          syncShipper(token)
                            .then(() => {
                              showSuccess(t('settings.integrations.detail.synced'))
                              void invalidateConnectionStates(scope)
                            })
                            .catch((e: Error) => showError(e.message))
                            .finally(() => setBusy(false))
                        }}
                      >
                        <RefreshCw className="size-3.5" />
                        {t('settings.integrations.detail.sync')}
                      </Button>
                      )}
                      <Button
                        type="button"
                        variant="destructive"
                        size="sm"
                        onClick={() =>
                          openDelete({ id: 'shipper', name: 'Shipper', kind: 'shipper' })
                        }
                      >
                        <Trash2 className="size-3.5" />
                        {t('settings.integrations.action.delete')}
                      </Button>
                    </div>
                  ) : null}
                </div>
              ) : manage ? (
                <div className="grid max-w-md gap-3">
                  <label className="grid gap-1 text-[12.5px] font-medium text-neutral-700 dark:text-neutral-200">
                    {t('settings.integrations.detail.shipperKey')}
                    <input
                      type="password"
                      value={shipperKey}
                      onChange={(e) => setShipperKey(e.target.value)}
                      className={inputClass}
                      autoComplete="off"
                    />
                  </label>
                  <Button
                    type="button"
                    size="sm"
                    className="w-fit"
                    disabled={busy || !shipperKey.trim()}
                    onClick={() => void submitShipperConnect()}
                    loading={busy}
                  >
                    {t('settings.integrations.detail.shipperConnect')}
                  </Button>
                </div>
              ) : (
                <p className="text-[13px] text-neutral-500">
                  {t('settings.integrations.detail.noAccount')}
                </p>
              )}
            </section>
          ) : isCarrier ? (
            <section className="rounded-2xl border border-surface-border bg-surface-2 shadow-card p-5">
              <p className="text-[13px] leading-relaxed text-neutral-600 dark:text-neutral-300">
                {t('settings.integrations.detail.carrierLead')}
              </p>
              <div className="mt-4 grid gap-2">
                {carrierAccounts.map((account) => (
                  <div
                    key={account.id}
                    className="flex flex-wrap items-center gap-3 rounded-xl border border-neutral-100 px-3.5 py-2.5 dark:border-white/[0.06]"
                  >
                    <span className="text-[13px] font-medium text-neutral-800 dark:text-neutral-100">
                      {account.name}
                    </span>
                    <IntegrationStatusPill status={account.active ? 'connected' : 'disconnected'} />
                    {account.isDefault ? (
                      <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">
                        {t('settings.integrations.usedBy.default_carrier')}
                      </span>
                    ) : null}
                    {account.warehouseName ? (
                      <span className="text-[12px] text-neutral-500">{account.warehouseName}</span>
                    ) : null}
                  </div>
                ))}
                {carrierAccounts.length === 0 ? (
                  <p className="text-[13px] text-neutral-500">
                    {t('settings.integrations.detail.noAccount')}
                  </p>
                ) : null}
              </div>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="mt-4"
                onClick={() => navigate(`/app/settings/livraison/${provider}`)}
              >
                <Truck className="size-3.5" />
                {t('settings.integrations.detail.openShipping')}
              </Button>
            </section>
          ) : (
            <div className="grid gap-4">
              <section className="rounded-2xl border border-surface-border bg-surface-2 shadow-card p-5">
                <h2 className="mb-3 text-[13px] font-semibold text-neutral-900 dark:text-neutral-100">
                  {t('settings.integrations.detail.accounts')}
                </h2>
                <div className="grid gap-2">
                  {accounts.map((row) => (
                    <div
                      key={row.id}
                      className="flex flex-wrap items-center gap-3 rounded-xl border border-neutral-100 px-3.5 py-2.5 dark:border-white/[0.06]"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-medium text-neutral-800 dark:text-neutral-100">
                          {row.name}
                        </span>
                        <span className="block truncate text-[12px] text-neutral-500">
                          {row.account}
                        </span>
                      </span>
                      <IntegrationStatusPill status={row.status} lastError={row.lastError} />
                      {manage ? (
                        <>
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            disabled={busy}
                            onClick={() => void testRow(row)}
                          >
                            {t('settings.integrations.action.test')}
                          </Button>
                          <Button
                            type="button"
                            variant="destructive"
                            size="sm"
                            onClick={() => openDelete({ id: row.id, name: row.name, kind: 'app' })}
                          >
                            {t('settings.integrations.action.delete')}
                          </Button>
                        </>
                      ) : null}
                    </div>
                  ))}
                  {accounts.length === 0 ? (
                    <p className="text-[13px] text-neutral-500">
                      {t('settings.integrations.detail.noAccount')}
                    </p>
                  ) : null}
                </div>
              </section>

              {manage && entry.authType === 'api_key' ? (
                <section className="rounded-2xl border border-surface-border bg-surface-2 shadow-card p-5">
                  <div className="grid max-w-md gap-3">
                    <label className="grid gap-1 text-[12.5px] font-medium text-neutral-700 dark:text-neutral-200">
                      {t('settings.integrations.detail.genericName')}
                      <input
                        value={form.name}
                        onChange={(e) => setForm({ ...form, name: e.target.value })}
                        className={inputClass}
                      />
                    </label>
                    <label className="grid gap-1 text-[12.5px] font-medium text-neutral-700 dark:text-neutral-200">
                      {t('settings.integrations.detail.genericAccount')}
                      <input
                        value={form.account}
                        onChange={(e) => setForm({ ...form, account: e.target.value })}
                        className={inputClass}
                      />
                    </label>
                    <label className="grid gap-1 text-[12.5px] font-medium text-neutral-700 dark:text-neutral-200">
                      {t('settings.integrations.detail.genericKey')}
                      <input
                        type="password"
                        value={form.key}
                        onChange={(e) => setForm({ ...form, key: e.target.value })}
                        className={inputClass}
                        autoComplete="off"
                      />
                    </label>
                    <Button
                      type="button"
                      size="sm"
                      className="w-fit"
                      loading={busy}
                      onClick={() => void submitGenericConnect()}
                    >
                      {t('settings.integrations.connect')}
                    </Button>
                  </div>
                </section>
              ) : null}
            </div>
          )}
        </>
      )}

      <Dialog
        open={deleteState !== null}
        onOpenChange={(open) => {
          if (!open && !deleteState?.busy) setDeleteState(null)
        }}
      >
        {deleteState ? (
          <DialogContent className="gap-0 p-0 sm:max-w-[520px]">
            <DialogHeader className="border-b border-neutral-100 px-5 py-4 dark:border-white/[0.06]">
              <div className="flex items-start gap-3">
                <span className="mt-0.5 inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-600 dark:bg-red-500/10 dark:text-red-400">
                  <Trash2 className="size-4" />
                </span>
                <div className="min-w-0 space-y-1">
                  <DialogTitle className="text-[16px]">
                    {t('settings.integrations.deleteTitle', { name: deleteState.name })}
                  </DialogTitle>
                  <DialogDescription className="text-[12.5px] leading-relaxed">
                    {deleteState.checking
                      ? '…'
                      : (blockReason ?? t('settings.integrations.deleteBody'))}
                  </DialogDescription>
                </div>
              </div>
            </DialogHeader>
            <DialogFooter className="px-5 py-4">
              {blockReason && firstChannel ? (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => navigate(`/app/settings/canaux/canaux-vente/${firstChannel.id}`)}
                >
                  {t('settings.integrations.deleteOpenChannel')}
                </Button>
              ) : null}
              <Button
                type="button"
                variant="destructive"
                size="sm"
                disabled={deleteState.checking || deleteState.busy}
                onClick={() => void confirmDelete()}
                loading={deleteState.busy}
              >
                {blockReason
                  ? t('settings.integrations.deleteForce')
                  : t('settings.integrations.action.delete')}
              </Button>
            </DialogFooter>
          </DialogContent>
        ) : null}
      </Dialog>

      {toast ? <SettingsToast message={toast.message} tone={toast.tone} onDismiss={dismiss} /> : null}
    </div>
  )
}
