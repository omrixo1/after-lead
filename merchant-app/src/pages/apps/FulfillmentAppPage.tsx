import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronRight, ExternalLink, Eye, EyeOff, MoreHorizontal, RefreshCw, Truck } from 'lucide-react'

import { useAuth } from '@/auth/auth-context'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Switch } from '@/components/ui/switch'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import type { AppCatalogItem } from '@/lib/apps-api'
import { fetchWarehouses } from '@/lib/inventory-api'
import {
  connectShipper,
  disconnectShipper,
  fetchShipperAccount,
  patchShipperSettings,
  syncShipper,
  type ShipperAccount,
} from '@/lib/shipper-api'
import { CarrierStageMappingSection } from './CarrierStageMappingSection'
import {
  createCarrierAccount,
  fetchCarrierAccounts,
  patchCarrierAccount,
  type CarrierAccount,
} from '@/lib/shipping-api'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import {
  SettingsField,
  SettingsModalBody,
  SettingsModalContent,
  SettingsModalFooter,
  SettingsModalHeader,
  SettingsToast,
  sx,
  useSettingsToast,
} from '@/pages/settings/settings-ui'

const MANAGERS = new Set(['OWNER', 'TENANT_ADMIN'])

/** Fil d’Ariane : Réglages / Livraison / {nom}. */
function ShippingBreadcrumb({ name }: { name: string }) {
  const { t } = useI18n()
  return (
    <nav aria-label={t('shippingUi.app.breadcrumb')} className="mb-4 flex flex-wrap items-center gap-1.5 text-[12.5px] text-neutral-400">
      <Link to="/app/settings/profil" className="hover:text-neutral-700 dark:hover:text-neutral-200">
        {t('nav.settings')}
      </Link>
      <ChevronRight className="size-3.5" />
      <Link to="/app/settings/livraison?tab=transporteurs" className="hover:text-neutral-700 dark:hover:text-neutral-200">
        {t('settings.nav.shipping')}
      </Link>
      <ChevronRight className="size-3.5" />
      <span className="font-medium text-neutral-700 dark:text-neutral-200">{name}</span>
    </nav>
  )
}

function ShipperConnectPanel() {
  const { token, user } = useAuth()
  const { t } = useI18n()
  const canManage = MANAGERS.has(user?.membershipRole ?? '')
  const [account, setAccount] = useState<ShipperAccount | null>(null)
  const [loading, setLoading] = useState(true)
  const [apiKey, setApiKey] = useState('')
  const [showKey, setShowKey] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!token) return
    setLoading(true)
    void fetchShipperAccount(token)
      .then(setAccount)
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false))
  }, [token])

  function saveSetting(patch: { autoSend?: boolean; preferWhenStock?: boolean }) {
    if (!token) return
    setAccount((current) => (current ? { ...current, ...patch } : current))
    void patchShipperSettings(token, patch)
      .then((next) => setAccount((current) => (current ? { ...current, ...next } : current)))
      .catch((err: Error) => {
        setError(err.message)
        setAccount((current) => (current ? { ...current, ...invert(patch) } : current))
      })
  }

  return (
    <section className="min-h-full bg-[#f7f7f7] px-4 py-5 dark:bg-[#1a1a1a]">
      <div className="mx-auto max-w-3xl">
        <ShippingBreadcrumb name="Shipper" />

        <header className="mb-6 flex items-center gap-3.5">
          <img
            src="/apps/shipper.svg?v=favicon"
            alt=""
            className="size-12 shrink-0 rounded-xl object-cover"
          />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-[18px] font-semibold tracking-tight text-neutral-900 dark:text-neutral-100">
                Shipper
              </h1>
              <span
                className={cn(
                  'rounded-md px-1.5 py-0.5 text-[11px] font-medium',
                  account?.connected
                    ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200'
                    : 'bg-neutral-100 text-neutral-600 dark:bg-white/10 dark:text-neutral-300',
                )}
              >
                {account?.connected ? t('shippingUi.app.connected') : t('shippingUi.app.notConnected')}
              </span>
            </div>
          </div>
        </header>

        {error ? (
          <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-[13px] text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
            {error}
          </div>
        ) : null}
        {notice ? (
          <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-[13px] text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
            {notice}
          </div>
        ) : null}

        {loading ? (
          <div className="h-56 animate-pulse rounded-2xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-[#242424]" />
        ) : (
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
            <div className="overflow-hidden rounded-2xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-[#242424]">
              <div className="border-b border-neutral-100 px-5 py-3.5 dark:border-white/[0.06]">
                <h2 className="text-[14px] font-semibold text-neutral-900 dark:text-neutral-100">
                  {account?.connected ? t('shippingUi.app.account') : t('shippingUi.app.connection')}
                </h2>
              </div>
              <div className="p-5">
                {account?.connected ? (
                  <div className="space-y-5">
                    <dl className="grid grid-cols-2 gap-3 text-[13px]">
                      <div>
                        <dt className="text-[11px] font-medium uppercase tracking-wide text-neutral-400">{t('shippingUi.app.organisation')}</dt>
                        <dd className="mt-0.5 font-medium text-neutral-900 dark:text-neutral-100">
                          {account.orgName || 'Shipper'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[11px] font-medium uppercase tracking-wide text-neutral-400">{t('shippingUi.app.warehouse')}</dt>
                        <dd className="mt-0.5 font-medium text-neutral-900 dark:text-neutral-100">
                          {account.warehouse?.name ?? 'Shipper'}
                        </dd>
                      </div>
                    </dl>
                    <div className="space-y-3 border-t border-neutral-100 pt-4 dark:border-white/[0.06]">
                      <SettingRow
                        title={t('shippingUi.app.autoSend')}
                        detail={t('shippingUi.app.autoSendHint')}
                        checked={Boolean(account.autoSend)}
                        disabled={!canManage}
                        onChange={(checked) => saveSetting({ autoSend: checked })}
                      />
                      <SettingRow
                        title={t('shippingUi.app.preferStock')}
                        detail={t('shippingUi.app.preferStockHint')}
                        checked={Boolean(account.preferWhenStock)}
                        disabled={!canManage}
                        onChange={(checked) => saveSetting({ preferWhenStock: checked })}
                      />
                    </div>
                    <div className="flex flex-wrap gap-2 border-t border-neutral-100 pt-4 dark:border-white/[0.06]">
                      <Button
                        type="button"
                        variant="outline"
                        loading={busy}
                        onClick={() => {
                          if (!token) return
                          setBusy(true)
                          setError(null)
                          setNotice(null)
                          void syncShipper(token)
                            .then(() => setNotice(t('shippingUi.app.synced')))
                            .catch((err: Error) => setError(err.message))
                            .finally(() => setBusy(false))
                        }}
                      >
                        <RefreshCw className="size-3.5" />
                        {t('shippingUi.app.sync')}
                      </Button>
                      {canManage ? (
                        <Button
                          type="button"
                          variant="outline"
                          className="text-red-700 hover:text-red-800 dark:text-red-300"
                          onClick={() => {
                            if (!token) return
                            setBusy(true)
                            void disconnectShipper(token)
                              .then(() => {
                                setAccount({ connected: false })
                                setNotice(null)
                              })
                              .catch((err: Error) => setError(err.message))
                              .finally(() => setBusy(false))
                          }}
                        >
                          {t('shippingUi.app.disconnect')}
                        </Button>
                      ) : null}
                    </div>
                  </div>
                ) : canManage ? (
                  <form
                    className="space-y-4"
                    onSubmit={(e) => {
                      e.preventDefault()
                      if (!token) return
                      setBusy(true)
                      setError(null)
                      void connectShipper(token, apiKey)
                        .then(() => fetchShipperAccount(token))
                        .then((next) => {
                          setAccount(next)
                          setApiKey('')
                          setNotice(t('shippingUi.app.shipperConnected'))
                        })
                        .catch((err: Error) => setError(err.message))
                        .finally(() => setBusy(false))
                    }}
                  >
                    <label className="block">
                      <span className="text-[13px] font-medium text-neutral-800 dark:text-neutral-100">{t('shippingUi.app.apiKey')}</span>
                      <span className="mt-1 block text-[12px] leading-4 text-neutral-500">
                        {t('shippingUi.app.apiKeyHint')}
                      </span>
                      <span className="relative mt-2 block">
                        <input
                          value={apiKey}
                          onChange={(e) => setApiKey(e.target.value)}
                          type={showKey ? 'text' : 'password'}
                          autoComplete="off"
                          placeholder={t('shippingUi.app.pasteKey')}
                          className={cn(sx.control, 'pe-10')}
                        />
                        <button
                          type="button"
                          className="absolute inset-y-0 end-0 flex w-9 items-center justify-center text-neutral-400 hover:text-neutral-700"
                          onClick={() => setShowKey((value) => !value)}
                          aria-label={showKey ? t('shippingUi.app.hideKey') : t('shippingUi.app.showKey')}
                        >
                          {showKey ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
                        </button>
                      </span>
                    </label>
                    <Button type="submit" className="w-full" disabled={busy || apiKey.trim().length < 8} loading={busy}>
                      {t('shippingUi.app.testConnect')}
                    </Button>
                  </form>
                ) : (
                  <p className="text-[13px] text-neutral-500">{t('shippingUi.app.ownerOnly')}</p>
                )}
              </div>
            </div>

            <aside className="rounded-2xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[#242424]">
              <h2 className="text-[14px] font-semibold text-neutral-900 dark:text-neutral-100">{t('shippingUi.app.howItWorks')}</h2>
              <ol className="mt-4 space-y-3 text-[13px] leading-5 text-neutral-600 dark:text-neutral-300">
                <li className="flex gap-2.5">
                  <Step n={1} />
                  {t('shippingUi.app.step1')}
                </li>
                <li className="flex gap-2.5">
                  <Step n={2} />
                  {t('shippingUi.app.step2')}
                </li>
                <li className="flex gap-2.5">
                  <Step n={3} />
                  {t('shippingUi.app.step3')}
                </li>
              </ol>
              <a
                href="https://shipper.network/tn/en/documentation/api/"
                target="_blank"
                rel="noreferrer"
                className="mt-5 inline-flex items-center gap-1.5 text-[13px] font-medium text-neutral-800 underline-offset-2 hover:underline dark:text-neutral-100"
              >
                {t('shippingUi.app.documentation')}
                <ExternalLink className="size-3.5" />
              </a>
            </aside>
          </div>
        )}

        {account?.connected && account.accountId && token ? (
          <CarrierStageMappingSection
            token={token}
            accounts={[{ id: account.accountId, label: 'Shipper' }]}
            canManage={canManage}
          />
        ) : null}
      </div>
    </section>
  )
}

function invert(patch: { autoSend?: boolean; preferWhenStock?: boolean }) {
  return {
    ...(patch.autoSend !== undefined ? { autoSend: !patch.autoSend } : {}),
    ...(patch.preferWhenStock !== undefined ? { preferWhenStock: !patch.preferWhenStock } : {}),
  }
}

function Step({ n }: { n: number }) {
  return (
    <span className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-[#7ddb40] text-[11px] font-semibold text-[#163300]">
      {n}
    </span>
  )
}

function SettingRow({
  title,
  detail,
  checked,
  disabled,
  onChange,
}: {
  title: string
  detail: string
  checked: boolean
  disabled?: boolean
  onChange: (checked: boolean) => void
}) {
  return (
    <label className="flex items-start justify-between gap-4">
      <span>
        <span className="block text-[13px] font-medium text-neutral-900 dark:text-neutral-100">{title}</span>
        <span className="mt-0.5 block text-[12px] leading-4 text-neutral-500">{detail}</span>
      </span>
      <Switch checked={checked} disabled={disabled} onCheckedChange={onChange} />
    </label>
  )
}

export function FulfillmentAppPage({ meta }: { meta: AppCatalogItem }) {
  if (meta.key === 'shipper') return <ShipperConnectPanel />
  const { token, user } = useAuth()
  const { t } = useI18n()
  const canManage = MANAGERS.has(user?.membershipRole ?? '')
  const { toast, showSuccess, showError, dismiss } = useSettingsToast()
  const [accounts, setAccounts] = useState<CarrierAccount[]>([])
  const [warehouses, setWarehouses] = useState<Array<{ id: string; name: string }>>([])
  const [loading, setLoading] = useState(true)
  const [linkWhId, setLinkWhId] = useState<string | null>(null)

  async function reload() {
    if (!token) return
    const rows = await fetchCarrierAccounts(token)
    setAccounts(rows.items.filter((row) => row.carrierKey === meta.key))
  }

  useEffect(() => {
    if (!token || meta.comingSoon) {
      setLoading(false)
      return
    }
    let cancelled = false
    ;(async () => {
      try {
        const [rows, wh] = await Promise.all([
          fetchCarrierAccounts(token),
          fetchWarehouses(token).catch(() => []),
        ])
        if (cancelled) return
        setAccounts(rows.items.filter((row) => row.carrierKey === meta.key))
        setWarehouses(wh.map((w) => ({ id: w.id, name: w.name })))
      } catch (e) {
        if (!cancelled) showError(e instanceof Error ? e.message : t('common.error'))
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, meta.key, meta.comingSoon])

  const current = accounts.find((row) => row.isDefault) ?? accounts[0]

  return (
    <section className="min-h-full bg-[#f7f7f7] px-4 py-4 dark:bg-[#1a1a1a]">
      <ShippingBreadcrumb name={meta.displayName} />
      <div className="mb-5 flex items-start gap-3">
        <div className="flex size-12 items-center justify-center rounded-xl bg-neutral-100 dark:bg-neutral-800">
          <Truck className="size-6 text-neutral-700 dark:text-neutral-200" />
        </div>
        <div>
          <h1 className="text-[18px] font-semibold text-neutral-900 dark:text-neutral-50">{meta.displayName}</h1>
        </div>
      </div>

      {meta.comingSoon ? (
        <p className="rounded-xl border border-dashed border-neutral-300 px-4 py-6 text-[13px] text-neutral-500">
          {t('shippingUi.app.comingSoon')}
        </p>
      ) : loading ? (
        <p className="text-[13px] text-neutral-500">{t('common.loading')}</p>
      ) : (
        <div className="max-w-2xl space-y-3">
          <div className="rounded-xl border border-neutral-200 bg-white px-4 py-3 text-[13px] dark:border-neutral-700 dark:bg-neutral-950">
            <p className="text-neutral-500">{t('shippingUi.app.status')}</p>
            <p className="mt-1 font-medium text-neutral-900 dark:text-neutral-50">
              {accounts.some((row) => row.active) ? t('shippingUi.app.connected') : t('shippingUi.app.notConnected')}
            </p>
            {current ? (
              <p className="mt-2 text-neutral-600 dark:text-neutral-300">
                {t('shippingUi.app.accountLine', { name: current.name })}
                {current.isDefault ? t('shippingUi.app.defaultCarrierSuffix') : ''}
                {current.warehouseName ? ` · ${current.warehouseName}` : ''}
              </p>
            ) : (
              <p className="mt-2 text-neutral-500">{t('shippingUi.app.noAccount')}</p>
            )}
          </div>

          {accounts.map((acc) => (
            <div
              key={acc.id}
              className={cn(
                'flex items-center gap-3 rounded-xl border border-neutral-200 bg-white px-3.5 py-3 dark:border-neutral-700 dark:bg-neutral-950',
                !acc.active && 'opacity-60',
              )}
            >
              <div className="min-w-0 flex-1">
                <p className="truncate text-[14px] font-semibold text-neutral-900 dark:text-neutral-50">{acc.name}</p>
                <p className="text-[12px] text-neutral-500">
                  {acc.isDefault ? `${t('orderActions.accountDefault')} · ` : ''}
                  {acc.active ? t('orderActions.accountActive') : t('orderActions.accountInactive')}
                  {acc.warehouseName ? ` · ${acc.warehouseName}` : ''}
                </p>
              </div>
              {canManage ? (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button type="button" className={cn(sx.btnSecondary, 'size-8 shrink-0 p-0')} aria-label={t('shippingUi.app.actions')}>
                      <MoreHorizontal className="size-4" />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="min-w-[11rem]">
                    {!acc.isDefault ? (
                      <DropdownMenuItem
                        onSelect={() => {
                          void patchCarrierAccount(token!, acc.id, { isDefault: true })
                            .then(() => reload())
                            .then(() => showSuccess(t('shippingUi.app.defaultUpdated')))
                            .catch((e) => showError(e instanceof Error ? e.message : t('common.error')))
                        }}
                      >
                        {t('shippingUi.app.setDefault')}
                      </DropdownMenuItem>
                    ) : null}
                    <DropdownMenuItem
                      onSelect={() => {
                        void patchCarrierAccount(token!, acc.id, { active: !acc.active })
                          .then(() => reload())
                          .then(() => showSuccess(acc.active ? t('shippingUi.app.accountDisabled') : t('shippingUi.app.accountEnabled')))
                          .catch((e) => showError(e instanceof Error ? e.message : t('common.error')))
                      }}
                    >
                      {acc.active ? t('shippingUi.app.disable') : t('shippingUi.app.enable')}
                    </DropdownMenuItem>
                    {warehouses.length > 0 ? (
                      <>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem onSelect={() => setLinkWhId(acc.id)}>{t('shippingUi.app.linkWarehouseEllipsis')}</DropdownMenuItem>
                      </>
                    ) : null}
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : null}
            </div>
          ))}

          {canManage && accounts.length === 0 ? (
            <button
              type="button"
              className={sx.btnPrimary}
              onClick={() => {
                void createCarrierAccount(token!, { carrierKey: meta.key, name: meta.displayName, isDefault: false })
                  .then(() => reload())
                  .then(() => showSuccess(t('shippingUi.app.accountAdded')))
                  .catch((e) => showError(e instanceof Error ? e.message : t('common.error')))
              }}
            >
              {t('shippingUi.app.connect')}
            </button>
          ) : null}
        </div>
      )}

      {toast ? <SettingsToast message={toast.message} tone={toast.tone} onDismiss={dismiss} /> : null}

      <Dialog open={Boolean(linkWhId)} onOpenChange={(open) => !open && setLinkWhId(null)}>
        <SettingsModalContent size="sm">
          <SettingsModalHeader title={t('shippingUi.app.linkWarehouse')} description={t('shippingUi.app.linkWarehouseHint')} />
          <SettingsModalBody>
            <SettingsField label={t('shippingUi.app.warehouse')}>
              <select
                className={sx.control}
                defaultValue=""
                onChange={(e) => {
                  const wh = e.target.value || null
                  if (!linkWhId || !token) return
                  void patchCarrierAccount(token, linkWhId, { warehouseId: wh })
                    .then(() => reload())
                    .then(() => {
                      setLinkWhId(null)
                      showSuccess(wh ? t('shippingUi.app.warehouseLinked') : t('shippingUi.app.warehouseUnlinked'))
                    })
                    .catch((err) => showError(err instanceof Error ? err.message : t('common.error')))
                }}
              >
                <option value="">{t('shippingUi.app.allWarehouses')}</option>
                {warehouses.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </SettingsField>
          </SettingsModalBody>
          <SettingsModalFooter>
            <button type="button" className={sx.btnSecondary} onClick={() => setLinkWhId(null)}>
              {t('common.close')}
            </button>
          </SettingsModalFooter>
        </SettingsModalContent>
      </Dialog>
    </section>
  )
}
