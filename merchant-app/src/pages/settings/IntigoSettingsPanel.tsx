import { useCallback, useEffect, useState } from 'react'
import { RefreshCw } from 'lucide-react'

import { useAuth } from '@/auth/auth-context'
import { ApiError } from '@/lib/api'
import { apiMessageText } from '@/lib/api-text'
import { Button } from '@/components/ui/button'
import {
  connectIntigo,
  createIntigoPaymentRequest,
  createIntigoPickup,
  fetchIntigoAccount,
  fetchIntigoPaymentRequests,
  fetchIntigoPickups,
  fetchIntigoRegions,
  generateIntigoWebhookSecret,
  patchIntigoSettings,
  syncIntigoRegions,
  testIntigoKey,
  type IntigoAccountState,
  type IntigoPickupAddress,
  type IntigoRegion,
  type IntigoSettings,
  type IntigoWebhookInfo,
} from '@/lib/intigo-api'
import { fetchWarehouses, type WarehouseRow } from '@/lib/inventory-api'
import { operationalWarehouses } from '@/lib/wms-warehouse'
import { useI18n } from '@/lib/i18n'
import { useInvalidateConnectionStates } from '@/lib/integrations-queries'
import { formatMoney } from '@/lib/money'
import { useQueryScope } from '@/lib/use-query-scope'
import { IntegrationStatusPill } from '@/pages/settings/integrations-ui'
import { ShippingTariffPanel } from '@/pages/settings/ShippingTariffPanel'
import {
  SettingsField,
  SettingsSection,
  SettingsToast,
  SettingsToggleRow,
  useSettingsToast,
} from '@/pages/settings/settings-ui'
import { SkeletonForm } from '@afterlead/ui'

const inputClass =
  'h-9 w-full rounded-lg border border-neutral-200 bg-white px-2.5 text-[13px] font-normal text-neutral-900 outline-none dark:border-white/10 dark:bg-white/[0.04] dark:text-neutral-100'

type Connected = Extract<IntigoAccountState, { connected: true }>

/** Panneau Intigo de Réglages → Intégrations : connexion, pickup, réglages, finance. */
export function IntigoSettingsPanel() {
  const { t, locale } = useI18n()
  const { token, user } = useAuth()
  const scope = useQueryScope()
  const invalidateConnectionStates = useInvalidateConnectionStates()
  const { toast, showSuccess, showError, dismiss } = useSettingsToast()
  const isOwner = user?.membershipRole === 'OWNER'

  const [account, setAccount] = useState<Connected | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [apiKey, setApiKey] = useState('')
  const [connectEnvironment, setConnectEnvironment] = useState<'production' | 'staging'>('production')
  const [busy, setBusy] = useState(false)
  const [pickups, setPickups] = useState<IntigoPickupAddress[]>([])
  const [warehouses, setWarehouses] = useState<WarehouseRow[]>([])
  const [cities, setCities] = useState<IntigoRegion[]>([])
  const [settings, setSettings] = useState<IntigoSettings | null>(null)
  const [webhook, setWebhook] = useState<IntigoWebhookInfo | null>(null)
  const [webhookSecretOnce, setWebhookSecretOnce] = useState<string | null>(null)
  const [newPickup, setNewPickup] = useState({ street: '', cityId: '' })
  const [payments, setPayments] = useState<Array<Record<string, unknown>>>([])
  const [paymentType, setPaymentType] = useState(2)

  const loadPickups = useCallback(
    (accountId: string) => {
      if (!token) return
      fetchIntigoPickups(token, accountId)
        .then((res) => setPickups(res.items))
        .catch(() => setPickups([]))
    },
    [token],
  )

  const loadAll = useCallback(() => {
    if (!token) return
    fetchIntigoAccount(token)
      .then((state) => {
        if (state.connected) {
          setAccount(state)
          setSettings(state.settings)
          setWebhook(state.webhook ?? null)
          setWebhookSecretOnce(null)
          loadPickups(state.accountId)
          fetchIntigoPaymentRequests(token, state.accountId)
            .then((res) => setPayments(res.items))
            .catch(() => setPayments([]))
        } else {
          setAccount(null)
          setWebhook(null)
        }
        setLoaded(true)
      })
      .catch((err: Error) => {
        showError(err.message)
        setLoaded(true)
      })
    fetchWarehouses(token)
      .then(setWarehouses)
      .catch(() => setWarehouses([]))
    fetchIntigoRegions(token, 'city')
      .then((res) => setCities(res.items))
      .catch(() => setCities([]))
  }, [token, loadPickups, showError])

  useEffect(() => {
    loadAll()
  }, [loadAll])

  async function run(fn: () => Promise<void>) {
    if (busy) return
    setBusy(true)
    try {
      await fn()
    } catch (err) {
      if (err instanceof ApiError) {
        const body =
          err.body && typeof err.body === 'object'
            ? (err.body as { message?: string; messageCode?: string; messageParams?: Record<string, string | number> })
            : { message: err.message }
        showError(apiMessageText(body, locale, t, err.message || t('common.error')))
      } else {
        showError(err instanceof Error ? err.message : t('common.error'))
      }
    } finally {
      setBusy(false)
    }
  }

  function onTest() {
    if (!token || !apiKey.trim()) return
    void run(async () => {
      const res = await testIntigoKey(token, apiKey.trim(), connectEnvironment)
      showSuccess(t('settings.integrations.intigo.testOk', { count: res.pickups.length }))
    })
  }

  function onConnect() {
    if (!token || !apiKey.trim()) return
    void run(async () => {
      await connectIntigo(token, apiKey.trim(), { environment: connectEnvironment })
      setApiKey('')
      showSuccess(t('settings.integrations.status.connected'))
      void invalidateConnectionStates(scope)
      loadAll()
    })
  }

  function saveSettings(patch: Partial<IntigoSettings>) {
    if (!token || !account) return
    const next = { ...(settings as IntigoSettings), ...patch }
    setSettings(next)
    void run(async () => {
      const res = await patchIntigoSettings(token, account.accountId, patch)
      setSettings(res.settings)
    })
  }

  function persistSettings() {
    if (!token || !account || !settings) return
    void run(async () => {
      const res = await patchIntigoSettings(token, account.accountId, settings)
      setSettings(res.settings)
      showSuccess(t('settings.integrations.intigo.saved'))
    })
  }

  function onCreatePickup() {
    if (!token || !account || !newPickup.street.trim() || !newPickup.cityId) return
    void run(async () => {
      await createIntigoPickup(token, account.accountId, {
        street_address: newPickup.street.trim(),
        city_id: Number(newPickup.cityId),
      })
      setNewPickup({ street: '', cityId: '' })
      showSuccess(t('settings.integrations.intigo.pickupCreated'))
      loadPickups(account.accountId)
    })
  }

  function onSyncRegions() {
    if (!token || !account) return
    void run(async () => {
      const res = await syncIntigoRegions(token, account.accountId, true)
      showSuccess(
        t('settings.integrations.intigo.regionsSynced', {
          cities: res.cities,
          districts: res.districts,
          unmatched: res.unmatched,
        }),
      )
      fetchIntigoRegions(token, 'city')
        .then((r) => setCities(r.items))
        .catch(() => undefined)
    })
  }

  function onCreatePayment() {
    if (!token || !account) return
    void run(async () => {
      await createIntigoPaymentRequest(token, account.accountId, { payment_type: paymentType })
      showSuccess(t('settings.integrations.intigo.financeCreated'))
      const res = await fetchIntigoPaymentRequests(token, account.accountId)
      setPayments(res.items)
    })
  }

  function onGenerateWebhookSecret() {
    if (!token || !account) return
    void run(async () => {
      const res = await generateIntigoWebhookSecret(token, account.accountId)
      setWebhookSecretOnce(res.secret)
      setWebhook({
        url: res.url,
        hasSecret: true,
        lastWebhookAt: webhook?.lastWebhookAt ?? null,
        warning: (res.warning as IntigoWebhookInfo['warning']) ?? null,
      })
      showSuccess(t('settings.integrations.intigo.webhookSecretGenerated'))
    })
  }

  function copyText(value: string) {
    void navigator.clipboard?.writeText(value).then(
      () => showSuccess(t('settings.integrations.intigo.copied')),
      () => showError(t('common.error')),
    )
  }

  function lastWebhookLabel(iso: string | null | undefined): string {
    if (!iso) return t('settings.integrations.intigo.webhookNever')
    const ms = Date.now() - new Date(iso).getTime()
    if (!Number.isFinite(ms) || ms < 0) return t('settings.integrations.intigo.webhookNever')
    const mins = Math.max(0, Math.round(ms / 60_000))
    if (mins < 1) return t('settings.integrations.intigo.webhookJustNow')
    if (mins < 60) return t('settings.integrations.intigo.webhookMinutesAgo', { n: mins })
    const hours = Math.round(mins / 60)
    if (hours < 48) return t('settings.integrations.intigo.webhookHoursAgo', { n: hours })
    return t('settings.integrations.intigo.webhookDaysAgo', { n: Math.round(hours / 24) })
  }

  if (!loaded) {
    return (
      <div className="h-[220px] overflow-hidden rounded-2xl border border-surface-border bg-surface-2 shadow-card p-5">
        <SkeletonForm fields={3} />
      </div>
    )
  }

  if (!account) {
    return (
      <section className="rounded-2xl border border-surface-border bg-surface-2 shadow-card p-5">
        <div className="grid max-w-md gap-3">
          <label className="grid gap-1 text-[12.5px] font-medium text-neutral-700 dark:text-neutral-200">
            {t('settings.integrations.intigo.environment')}
            <select
              className={inputClass}
              value={connectEnvironment}
              onChange={(e) => setConnectEnvironment(e.target.value === 'staging' ? 'staging' : 'production')}
              aria-label={t('settings.integrations.intigo.environment')}
            >
              <option value="production">{t('settings.integrations.intigo.environmentProduction')}</option>
              <option value="staging">{t('settings.integrations.intigo.environmentStaging')}</option>
            </select>
            <span className="text-[12px] font-normal text-neutral-500">
              {t('settings.integrations.intigo.environmentHelp')}
            </span>
          </label>
          <label className="grid gap-1 text-[12.5px] font-medium text-neutral-700 dark:text-neutral-200">
            {t('settings.integrations.intigo.keyLabel')}
            <input
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              className={inputClass}
              autoComplete="off"
            />
            <span className="text-[12px] font-normal text-neutral-500">
              {t('settings.integrations.intigo.keyHelp')}
            </span>
          </label>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="secondary" size="sm" disabled={busy || !apiKey.trim()} onClick={onTest} loading={busy}>
              {t('settings.integrations.intigo.test')}
            </Button>
            <Button type="button" size="sm" disabled={busy || !apiKey.trim()} onClick={onConnect} loading={busy}>
              {t('settings.integrations.intigo.connect')}
            </Button>
          </div>
        </div>
        {toast ? <SettingsToast message={toast.message} tone={toast.tone} onDismiss={dismiss} /> : null}
      </section>
    )
  }

  return (
    <div className="grid gap-4">
      <section className="rounded-2xl border border-surface-border bg-surface-2 shadow-card p-5">
        <div className="flex flex-wrap items-center gap-3">
          <IntegrationStatusPill status={account.active ? 'connected' : 'disconnected'} />
          <span className="text-[13px] font-medium text-neutral-800 dark:text-neutral-100">{account.name}</span>
          <span className="text-[12.5px] text-neutral-500">
            {pickups.length} {t('settings.integrations.intigo.pickupTitle').toLowerCase()}
          </span>
        </div>
      </section>

      <SettingsSection title={t('settings.integrations.intigo.pickupTitle')}>
        {pickups.length === 0 ? (
          <p className="py-3 text-[13px] text-neutral-500">{t('settings.integrations.intigo.pickupNone')}</p>
        ) : (
          <ul className="divide-y divide-neutral-100 dark:divide-white/[0.06]">
            {pickups.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-2 py-2.5 text-[13px]">
                <span className="rounded-md bg-neutral-100 px-1.5 py-0.5 font-mono text-[11px] dark:bg-white/10">
                  #{p.index ?? p.id}
                </span>
                <span className="font-medium text-neutral-800 dark:text-neutral-100">{p.street_address ?? '—'}</span>
                <span className="text-neutral-500">
                  {[p.city_name, p.district_name].filter(Boolean).join(' · ')}
                </span>
              </li>
            ))}
          </ul>
        )}

        <SettingsField label={t('settings.integrations.intigo.pickupPerWarehouse')}>
          <div className="grid gap-2">
            {operationalWarehouses(warehouses)
              .filter((w) => w.active && !w.archivedAt)
              .map((w) => (
                <div key={w.id} className="flex items-center gap-2">
                  <span className="min-w-0 flex-1 truncate text-[13px] text-neutral-700 dark:text-neutral-200">
                    {w.name}
                  </span>
                  <select
                    className="h-9 w-[240px] rounded-lg border border-neutral-200 bg-white px-2 text-[13px] dark:border-white/10 dark:bg-white/[0.04]"
                    value={settings?.pickupByWarehouse[w.id] ?? ''}
                    onChange={(e) => {
                      const value = e.target.value
                      const map = { ...(settings?.pickupByWarehouse ?? {}) }
                      if (value) map[w.id] = Number(value)
                      else delete map[w.id]
                      saveSettings({ pickupByWarehouse: map })
                    }}
                    aria-label={w.name}
                  >
                    <option value="">{t('settings.integrations.intigo.pickupAccountDefault')}</option>
                    {pickups.map((p) => (
                      <option key={p.id} value={p.index ?? p.id}>
                        #{p.index ?? p.id} — {p.street_address ?? p.city_name ?? ''}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
          </div>
        </SettingsField>

        <SettingsField label={t('settings.integrations.intigo.pickupCreate')}>
          <div className="flex flex-wrap items-end gap-2">
            <input
              value={newPickup.street}
              onChange={(e) => setNewPickup({ ...newPickup, street: e.target.value })}
              className={`${inputClass} max-w-[260px]`}
              aria-label={t('settings.integrations.intigo.pickupStreet')}
            />
            <select
              value={newPickup.cityId}
              onChange={(e) => setNewPickup({ ...newPickup, cityId: e.target.value })}
              className="h-9 w-[200px] rounded-lg border border-neutral-200 bg-white px-2 text-[13px] dark:border-white/10 dark:bg-white/[0.04]"
              aria-label={t('settings.integrations.intigo.pickupCity')}
            >
              <option value="">{t('settings.integrations.intigo.pickupCity')}</option>
              {cities.map((c) => (
                <option key={c.id} value={c.externalId}>
                  {c.name}
                </option>
              ))}
            </select>
            <Button
              type="button"
              size="sm"
              disabled={busy || !newPickup.street.trim() || !newPickup.cityId}
              onClick={onCreatePickup}
            >
              {t('settings.integrations.intigo.pickupCreate')}
            </Button>
          </div>
        </SettingsField>
      </SettingsSection>

      <SettingsSection title={t('settings.integrations.intigo.webhookTitle')}>
        <p className="text-[12.5px] text-neutral-500">{t('settings.integrations.intigo.webhookHelp')}</p>
        {webhook?.warning === 'public_unreachable' ? (
          <p className="text-[12.5px] font-medium text-amber-800 dark:text-amber-200">
            {t('settings.integrations.intigo.webhookUrlUnreachable')}
          </p>
        ) : null}
        {webhook?.warning === 'public_unreachable_using_tunnel' ? (
          <p className="text-[12.5px] font-medium text-amber-800 dark:text-amber-200">
            {t('settings.integrations.intigo.webhookUrlTunnelFallback')}
          </p>
        ) : null}
        <SettingsField label={t('settings.integrations.intigo.webhookUrl')}>
          <div className="flex flex-wrap items-center gap-2">
            <input
              readOnly
              value={webhook?.url ?? ''}
              placeholder={
                webhook?.warning === 'public_unreachable'
                  ? t('settings.integrations.intigo.webhookUrlUnavailable')
                  : undefined
              }
              className={`${inputClass} max-w-[420px] font-mono text-[12px]`}
              aria-label={t('settings.integrations.intigo.webhookUrl')}
            />
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={!webhook?.url}
              onClick={() => webhook?.url && copyText(webhook.url)}
            >
              {t('settings.integrations.intigo.copy')}
            </Button>
          </div>
        </SettingsField>
        <SettingsField label={t('settings.integrations.intigo.webhookSecret')}>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" size="sm" loading={busy} onClick={onGenerateWebhookSecret}>
              {webhook?.hasSecret
                ? t('settings.integrations.intigo.webhookSecretRotate')
                : t('settings.integrations.intigo.webhookSecretGenerate')}
            </Button>
            {webhookSecretOnce ? (
              <>
                <input
                  readOnly
                  value={webhookSecretOnce}
                  className={`${inputClass} max-w-[320px] font-mono text-[12px]`}
                  aria-label={t('settings.integrations.intigo.webhookSecret')}
                />
                <Button type="button" variant="secondary" size="sm" onClick={() => copyText(webhookSecretOnce)}>
                  {t('settings.integrations.intigo.copy')}
                </Button>
                <span className="text-[12px] text-amber-700 dark:text-amber-300">
                  {t('settings.integrations.intigo.webhookSecretOnce')}
                </span>
              </>
            ) : webhook?.hasSecret ? (
              <span className="text-[12.5px] text-neutral-500">
                {t('settings.integrations.intigo.webhookSecretSet')}
              </span>
            ) : null}
          </div>
        </SettingsField>
        <p className="text-[12.5px] text-neutral-500">
          {t('settings.integrations.intigo.webhookLast', { when: lastWebhookLabel(webhook?.lastWebhookAt) })}
        </p>
      </SettingsSection>

      {settings ? (
        <SettingsSection title={t('settings.integrations.intigo.settingsTitle')}>
          <p className="text-[12.5px] text-neutral-500">{t('settings.integrations.intigo.labelModeForced')}</p>
          <SettingsField
            label={t('settings.integrations.intigo.environment')}
            tip={t('settings.integrations.intigo.environmentHelp')}
          >
            <select
              className={`${inputClass} max-w-[280px]`}
              value={settings.environment ?? 'production'}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  environment: e.target.value === 'staging' ? 'staging' : 'production',
                })
              }
              aria-label={t('settings.integrations.intigo.environment')}
            >
              <option value="production">{t('settings.integrations.intigo.environmentProduction')}</option>
              <option value="staging">{t('settings.integrations.intigo.environmentStaging')}</option>
            </select>
          </SettingsField>
          <SettingsField label={t('settings.integrations.intigo.packageSize')}>
            <select
              className={`${inputClass} max-w-[280px]`}
              value={settings.packageSize}
              onChange={(e) => setSettings({ ...settings, packageSize: Number(e.target.value) })}
              aria-label={t('settings.integrations.intigo.packageSize')}
            >
              <option value={1}>{t('settings.integrations.intigo.packageSmall')}</option>
              <option value={4}>{t('settings.integrations.intigo.packageLarge')}</option>
              <option value={5}>{t('settings.integrations.intigo.packageXl')}</option>
            </select>
          </SettingsField>
          <SettingsToggleRow
            label={t('settings.integrations.intigo.allowHighCod')}
            tip={t('settings.integrations.intigo.allowHighCodHelp')}
            checked={settings.allowHighCod}
            onCheckedChange={(v) => setSettings({ ...settings, allowHighCod: v })}
          />
          <SettingsField
            label={t('settings.integrations.intigo.polling')}
            tip={t('settings.integrations.intigo.pollingHelp')}
          >
            <input
              type="number"
              min={60}
              max={1440}
              value={settings.pollingMinutes}
              onChange={(e) => setSettings({ ...settings, pollingMinutes: Number(e.target.value) })}
              className={`${inputClass} max-w-[140px]`}
              aria-label={t('settings.integrations.intigo.polling')}
            />
          </SettingsField>
          <SettingsField label={t('settings.integrations.intigo.shopUrl')}>
            <input
              value={settings.shopUrl ?? ''}
              onChange={(e) => setSettings({ ...settings, shopUrl: e.target.value })}
              className={`${inputClass} max-w-[280px]`}
              aria-label={t('settings.integrations.intigo.shopUrl')}
            />
          </SettingsField>
          <div className="flex flex-wrap gap-2 pt-3">
            <Button type="button" size="sm" loading={busy} onClick={persistSettings}>
              {t('settings.integrations.intigo.save')}
            </Button>
            <Button type="button" variant="secondary" size="sm" disabled={busy} onClick={onSyncRegions}>
              <RefreshCw className="size-3.5" />
              {t('settings.integrations.intigo.regionsSync')}
            </Button>
          </div>
        </SettingsSection>
      ) : null}

      <SettingsSection title={t('settings.integrations.intigo.financeTitle')}>
        {payments.length === 0 ? (
          <p className="py-3 text-[13px] text-neutral-500">{t('settings.integrations.intigo.financeNone')}</p>
        ) : (
          <ul className="divide-y divide-neutral-100 dark:divide-white/[0.06]">
            {payments.slice(0, 10).map((row, i) => (
              <li key={String(row.invoice_nid ?? row.nid ?? i)} className="flex flex-wrap items-center gap-3 py-2.5 text-[13px]">
                <span className="font-medium text-neutral-800 dark:text-neutral-100">
                  {String(row.invoice_nid ?? row.nid ?? '—')}
                </span>
                <span className="text-neutral-500">{String(row.status ?? '')}</span>
                <span className="text-neutral-500">
                  {row.amount != null ? formatMoney(Number(row.amount)) : ''}
                </span>
                <span className="text-neutral-400">
                  {row.created_at ? new Date(String(row.created_at)).toLocaleDateString() : ''}
                </span>
              </li>
            ))}
          </ul>
        )}
        {isOwner ? (
          <div className="flex flex-wrap items-center gap-2 pt-3">
            <select
              className="h-9 rounded-lg border border-neutral-200 bg-white px-2 text-[13px] dark:border-white/10 dark:bg-white/[0.04]"
              value={paymentType}
              onChange={(e) => setPaymentType(Number(e.target.value))}
              aria-label={t('settings.integrations.intigo.financeTitle')}
            >
              <option value={2}>{t('settings.integrations.intigo.financeTransfer')}</option>
              <option value={1}>{t('settings.integrations.intigo.financeCash')}</option>
            </select>
            <Button type="button" size="sm" loading={busy} onClick={onCreatePayment}>
              {t('settings.integrations.intigo.financeAsk')}
            </Button>
          </div>
        ) : null}
      </SettingsSection>

      <ShippingTariffPanel
        scope={{ carrierAccountId: account.accountId }}
        canManage={isOwner || user?.membershipRole === 'TENANT_ADMIN'}
      />

      {toast ? <SettingsToast message={toast.message} tone={toast.tone} onDismiss={dismiss} /> : null}
    </div>
  )
}
