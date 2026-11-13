import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { KeyRound, PlugZap, Settings2, Trash2, Truck } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { formatAppDateTime } from '@/lib/date-format'
import { useI18n } from '@/lib/i18n'
import {
  connectShipper,
  fetchShipperAccount,
  hasShipperAccount,
  patchShipperSettings,
  testShipperAccount,
  type ShipperAccount,
  type ShipperSettings,
} from '@/lib/shipper-api'
import { ShipperSettingsSection } from '@/pages/apps/ShipperSettingsSection'
import { IntegrationStatusPill } from '@/pages/settings/integrations-ui'
import { sx } from '@/pages/settings/settings-ui'
import { SkeletonForm } from '@afterlead/ui'

type Load =
  | { state: 'loading' }
  | { state: 'error'; message: string }
  | { state: 'ready'; account: ShipperAccount }

/**
 * Réglages → Intégrations → Shipper: the workspace's account (status, store, last sync) with
 * Configure / Test connection / Replace API key / Disconnect; the key form only when there is no account.
 */
export function ShipperIntegrationPanel({
  token,
  manage,
  reloadKey,
  onChanged,
  onDisconnect,
  showSuccess,
  showError,
}: {
  token: string
  manage: boolean
  /** Bumped by the page after a disconnect to reload the account. */
  reloadKey: number
  onChanged: () => void
  onDisconnect: () => void
  showSuccess: (message: string) => void
  showError: (message: string) => void
}) {
  const { t } = useI18n()
  const navigate = useNavigate()
  const [load, setLoad] = useState<Load>({ state: 'loading' })
  const [apiKey, setApiKey] = useState('')
  const [busy, setBusy] = useState(false)
  const [configuring, setConfiguring] = useState(false)
  const [replacing, setReplacing] = useState(false)

  function reload() {
    setLoad({ state: 'loading' })
    fetchShipperAccount(token)
      .then((account) => setLoad({ state: 'ready', account }))
      .catch((err: Error) => setLoad({ state: 'error', message: err.message }))
  }

  useEffect(() => {
    let cancelled = false
    fetchShipperAccount(token)
      .then((account) => {
        if (!cancelled) setLoad({ state: 'ready', account })
      })
      .catch((err: Error) => {
        if (!cancelled) setLoad({ state: 'error', message: err.message })
      })
    return () => {
      cancelled = true
    }
  }, [token, reloadKey])

  async function connect() {
    if (busy || !apiKey.trim()) return
    setBusy(true)
    try {
      await connectShipper(token, apiKey.trim())
      showSuccess(t('settings.integrations.status.connected'))
      setApiKey('')
      setReplacing(false)
      reload()
      onChanged()
    } catch (e) {
      showError(e instanceof Error ? e.message : t('common.error'))
    } finally {
      setBusy(false)
    }
  }

  async function test() {
    setBusy(true)
    try {
      const res = await testShipperAccount(token)
      showSuccess(t('settings.integrations.detail.shipperTestOk', { country: res.country }))
    } catch (e) {
      showError(e instanceof Error ? e.message : t('common.error'))
    } finally {
      setBusy(false)
    }
  }

  function saveSettings(patch: Partial<ShipperSettings>) {
    if (load.state !== 'ready') return
    const previous = load.account
    setLoad({ state: 'ready', account: { ...previous, ...patch } })
    void patchShipperSettings(token, patch)
      .then((next) => {
        setLoad((current) =>
          current.state === 'ready' ? { state: 'ready', account: { ...current.account, ...next } } : current,
        )
        showSuccess(t('shippingUi.app.settingSaved'))
      })
      .catch((err: Error) => {
        showError(err.message)
        setLoad({ state: 'ready', account: previous })
      })
  }

  const keyForm = (
    <div className="grid max-w-md gap-3">
      <label className="grid gap-1 text-[12.5px] font-medium text-neutral-700 dark:text-neutral-200">
        {t('settings.integrations.detail.shipperKey')}
        <input
          type="password"
          value={apiKey}
          onChange={(e) => setApiKey(e.target.value)}
          className={sx.control}
          autoComplete="off"
        />
      </label>
      <Button
        type="button"
        size="sm"
        className="w-fit"
        disabled={busy || !apiKey.trim()}
        onClick={() => void connect()}
        loading={busy}
      >
        {t('settings.integrations.detail.shipperConnect')}
      </Button>
    </div>
  )

  if (load.state === 'loading') return <SkeletonForm fields={2} />

  if (load.state === 'error') {
    return (
      <div className="grid gap-3">
        <p className="text-[13px] text-neutral-600 dark:text-neutral-300">
          {t('settings.integrations.detail.loadFailed')} {load.message}
        </p>
        <Button type="button" variant="secondary" size="sm" className="w-fit" onClick={reload}>
          {t('settings.integrations.detail.retry')}
        </Button>
      </div>
    )
  }

  const account = load.account
  if (!hasShipperAccount(account)) {
    return manage ? (
      keyForm
    ) : (
      <p className="text-[13px] text-neutral-500">{t('settings.integrations.detail.noAccount')}</p>
    )
  }

  const lastSync = account.lastStockSyncAt ?? account.lastProductSyncAt ?? null
  return (
    <div className="grid gap-4">
      <div className="grid gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <IntegrationStatusPill status={account.status === 'ERROR' ? 'action_required' : 'connected'} />
          <span className="text-[13px] font-medium text-neutral-800 dark:text-neutral-100">
            {account.orgName ?? 'Shipper'}
          </span>
        </div>
        <dl className="grid gap-x-6 gap-y-1 text-[12.5px] sm:grid-cols-3">
          <div>
            <dt className="text-neutral-500">{t('settings.integrations.detail.shipperStore')}</dt>
            <dd className="text-neutral-800 dark:text-neutral-100">
              {account.storeName || account.defaultStoreName || '—'}
            </dd>
          </div>
          <div>
            <dt className="text-neutral-500">{t('settings.integrations.usedBy.warehouse')}</dt>
            <dd className="text-neutral-800 dark:text-neutral-100">{account.warehouse?.name ?? '—'}</dd>
          </div>
          <div>
            <dt className="text-neutral-500">{t('settings.integrations.detail.shipperLastSync')}</dt>
            <dd className="text-neutral-800 dark:text-neutral-100">{formatAppDateTime(lastSync)}</dd>
          </div>
        </dl>
      </div>

      <div className="flex flex-wrap gap-2">
        {manage ? (
          <>
            <Button
              type="button"
              variant={configuring ? 'primary' : 'secondary'}
              size="sm"
              onClick={() => setConfiguring((v) => !v)}
            >
              <Settings2 className="size-3.5" />
              {t('settings.integrations.detail.configure')}
            </Button>
            <Button type="button" variant="secondary" size="sm" disabled={busy} onClick={() => void test()}>
              <PlugZap className="size-3.5" />
              {t('settings.integrations.detail.testConnection')}
            </Button>
            <Button type="button" variant="secondary" size="sm" onClick={() => setReplacing((v) => !v)}>
              <KeyRound className="size-3.5" />
              {t('settings.integrations.detail.replaceKey')}
            </Button>
          </>
        ) : null}
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={() => navigate('/app/settings/livraison/shipper')}
        >
          <Truck className="size-3.5" />
          {t('settings.integrations.detail.moreSettings')}
        </Button>
        {manage ? (
          <Button type="button" variant="destructive" size="sm" onClick={onDisconnect}>
            <Trash2 className="size-3.5" />
            {t('settings.integrations.detail.disconnect')}
          </Button>
        ) : null}
      </div>

      {replacing && manage ? (
        <div className="grid gap-2 border-t border-neutral-100 pt-4 dark:border-white/[0.06]">
          <p className="text-[12.5px] text-neutral-500">{t('settings.integrations.detail.replaceKeyHint')}</p>
          {keyForm}
        </div>
      ) : null}

      {configuring && manage ? (
        <ShipperSettingsSection token={token} account={account} canManage={manage} onSave={saveSettings} />
      ) : null}
    </div>
  )
}
