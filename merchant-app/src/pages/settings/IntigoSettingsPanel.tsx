import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Eye, EyeOff } from 'lucide-react'

import { hasUiPermission } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import { ApiError } from '@/lib/api'
import { apiMessageText } from '@/lib/api-text'
import { Button, IconButton } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  connectIntigo,
  createIntigoPaymentRequest,
  disconnectIntigo,
  fetchIntigoAccount,
  fetchIntigoPaymentRequests,
  fetchIntigoRegions,
  generateIntigoWebhookSecret,
  testIntigoWebhook,
  patchIntigoSettings,
  syncIntigoPickups,
  syncIntigoRegions,
  type IntigoAccountState,
  type IntigoPickupSyncRow,
  type IntigoRegion,
  type IntigoSettings,
  type IntigoWebhookInfo,
} from '@/lib/intigo-api'
import { useI18n } from '@/lib/i18n'
import { useInvalidateConnectionStates } from '@/lib/integrations-queries'
import { formatMoney } from '@/lib/money'
import { useQueryScope } from '@/lib/use-query-scope'
import { cn } from '@/lib/utils'
import { IntegrationLogo, IntegrationStatusPill } from '@/pages/settings/integrations-ui'
import { ShippingTariffPanel } from '@/pages/settings/ShippingTariffPanel'
import {
  SettingsDirtyBar,
  SettingsField,
  SettingsSegmented,
  SettingsToast,
  SettingsToggleRow,
  sx,
  useSettingsToast,
  useUnsavedGuard,
} from '@/pages/settings/settings-ui'
import { AnimatedTabs, Banner, InfoTip, SkeletonForm } from '@afterlead/ui'

const inputClass =
  'h-9 w-full min-w-0 rounded-lg border border-neutral-200 bg-white px-2.5 text-body-md font-normal text-neutral-900 outline-none placeholder:text-neutral-400 dark:border-white/10 dark:bg-white/[0.04] dark:text-neutral-100 dark:placeholder:text-neutral-500'

type Connected = Extract<IntigoAccountState, { connected: true }>
type Env = 'production' | 'staging'
type TabId = 'settings' | 'tariffs' | 'payments'
type EditSection = null | 'key' | 'pickup' | 'realtime'

const POLL_OPTIONS = [
  { minutes: 60, labelKey: 'settings.integrations.intigo.poll1h' as const },
  { minutes: 180, labelKey: 'settings.integrations.intigo.poll3h' as const },
  { minutes: 360, labelKey: 'settings.integrations.intigo.poll6h' as const },
  { minutes: 720, labelKey: 'settings.integrations.intigo.poll12h' as const },
  { minutes: 1440, labelKey: 'settings.integrations.intigo.poll24h' as const },
]

function Chip({
  tone,
  children,
  title,
}: {
  tone: 'green' | 'amber' | 'red' | 'neutral'
  children: ReactNode
  title?: string
}) {
  return (
    <span
      title={title}
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11.5px] font-medium whitespace-nowrap',
        tone === 'green' && 'bg-emerald-50 text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-300',
        tone === 'amber' && 'bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-300',
        tone === 'red' && 'bg-red-50 text-red-700 dark:bg-red-500/10 dark:text-red-300',
        tone === 'neutral' && 'bg-neutral-100 text-neutral-600 dark:bg-white/[0.06] dark:text-neutral-300',
      )}
    >
      {children}
    </span>
  )
}

function StepNum({ n, state }: { n: number; state: 'todo' | 'now' | 'done' }) {
  return (
    <span
      className={cn(
        'grid size-6 shrink-0 place-items-center rounded-full text-body-sm',
        state === 'done' && 'bg-emerald-600 text-white',
        state === 'now' && 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-900',
        state === 'todo' && 'bg-neutral-100 text-neutral-500 dark:bg-white/[0.08] dark:text-neutral-400',
      )}
    >
      {state === 'done' ? '✓' : n}
    </span>
  )
}

function EnvSeg({
  value,
  onChange,
  tip,
}: {
  value: Env
  onChange: (v: Env) => void
  tip: string
}) {
  const { t } = useI18n()
  return (
    <div className="grid gap-1.5">
      <div className="flex items-center gap-2">
        <div className="inline-flex overflow-hidden rounded-lg border border-neutral-200 dark:border-white/10">
          {(['production', 'staging'] as const).map((env) => (
            <button
              key={env}
              type="button"
              className={cn(
                'px-3 py-1.5 text-[12.5px] font-medium transition-colors',
                value === env
                  ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-900'
                  : 'bg-white text-neutral-500 hover:bg-neutral-50 dark:bg-transparent dark:text-neutral-400 dark:hover:bg-white/[0.04]',
              )}
              onClick={() => onChange(env)}
            >
              {env === 'production'
                ? t('settings.integrations.intigo.environmentProduction')
                : t('settings.integrations.intigo.environmentStaging')}
            </button>
          ))}
        </div>
        <InfoTip text={tip} />
      </div>
      {value === 'staging' ? (
        <Banner tone="warning" title={t('settings.integrations.intigo.stagingBanner')} />
      ) : null}
    </div>
  )
}

/** Panneau Intigo — maquette docs/design/intigo-settings-mockup.html. */
export function IntigoSettingsPanel() {
  const { t, locale } = useI18n()
  const { token, user } = useAuth()
  const scope = useQueryScope()
  const invalidateConnectionStates = useInvalidateConnectionStates()
  const { toast, showSuccess, showError, dismiss } = useSettingsToast()
  const canManage = hasUiPermission('settings.shipping')
  const isOwner = user?.membershipRole === 'OWNER'

  const [account, setAccount] = useState<Connected | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [busy, setBusy] = useState(false)
  const [apiKey, setApiKey] = useState('')
  const [showKey, setShowKey] = useState(false)
  const [forcedApiBase, setForcedApiBase] = useState<string | null>(null)
  const [env, setEnv] = useState<Env>('production')
  const [keyError, setKeyError] = useState<string | null>(null)
  const [editingKey, setEditingKey] = useState(false)
  const [pickupSync, setPickupSync] = useState<IntigoPickupSyncRow[]>([])
  const [cities, setCities] = useState<IntigoRegion[]>([])
  const [cityPick, setCityPick] = useState<Record<string, string>>({})
  const [settings, setSettings] = useState<IntigoSettings | null>(null)
  const [savedSettings, setSavedSettings] = useState<IntigoSettings | null>(null)
  const [webhook, setWebhook] = useState<IntigoWebhookInfo | null>(null)
  const [webhookSecretOnce, setWebhookSecretOnce] = useState<string | null>(null)
  const [payments, setPayments] = useState<Array<Record<string, unknown>>>([])
  const [paymentType, setPaymentType] = useState(2)
  const [tab, setTab] = useState<TabId>('settings')
  const [editSection, setEditSection] = useState<EditSection>(null)

  const hasKey = Boolean(account?.hasCredentials)
  const primaryPickup =
    pickupSync.find((r) => r.isDefault) ?? pickupSync[0] ?? null
  const pickupIndexSet = (warehouseId: string | undefined) => {
    if (!warehouseId) return false
    const n = settings?.pickupByWarehouse?.[warehouseId]
    return n != null && Number.isFinite(Number(n))
  }
  const pickupDone =
    pickupSync.length > 0 && pickupSync.every((row) => pickupIndexSet(row.warehouseId))
  const setupDoneCount = (hasKey ? 1 : 0) + (pickupDone ? 1 : 0) + (webhook?.hasSecret ? 1 : 0)

  const loadAll = useCallback(() => {
    if (!token) return
    fetchIntigoAccount(token)
      .then((state) => {
        setForcedApiBase(state.forcedApiBase?.trim() || null)
        if (state.connected) {
          setAccount(state)
          setSettings(state.settings)
          setSavedSettings(state.settings)
          setEnv(state.settings.environment === 'staging' ? 'staging' : 'production')
          setWebhook(state.webhook ?? null)
          setWebhookSecretOnce(null)
          setPickupSync(state.pickupSync ?? [])
          if (state.hasCredentials) {
            fetchIntigoPaymentRequests(token, state.accountId)
              .then((res) => setPayments(res.items))
              .catch(() => setPayments([]))
          } else {
            setPayments([])
          }
        } else {
          setAccount(null)
          setWebhook(null)
          setPickupSync([])
          setSettings(null)
          setSavedSettings(null)
          // New / disconnected accounts always start on Production.
          setEnv('production')
        }
        setLoaded(true)
      })
      .catch((err: Error) => {
        showError(err.message)
        setLoaded(true)
      })
    fetchIntigoRegions(token, 'city')
      .then((res) => setCities(res.items))
      .catch(() => setCities([]))
  }, [token, showError])

  useEffect(() => {
    loadAll()
  }, [loadAll])

  const settingsDirty = Boolean(
    settings &&
      savedSettings &&
      (settings.packageSize !== savedSettings.packageSize ||
        settings.allowHighCod !== savedSettings.allowHighCod ||
        (settings.shopUrl ?? '') !== (savedSettings.shopUrl ?? '') ||
        settings.pollingMinutes !== savedSettings.pollingMinutes ||
        settings.environment !== savedSettings.environment),
  )
  useUnsavedGuard(settingsDirty && canManage)

  async function run(fn: () => Promise<void>) {
    if (busy) return
    setBusy(true)
    try {
      await fn()
    } catch (err) {
      if (err instanceof ApiError) {
        const body =
          err.body && typeof err.body === 'object'
            ? (err.body as {
                message?: string
                messageCode?: string
                messageParams?: Record<string, string | number>
              })
            : { message: err.message }
        let msg = apiMessageText(body, locale, t, err.message || t('common.error'))
        if (
          env === 'staging' &&
          (body.messageCode === 'shipping.intigoKeyRejected' || /clé API Intigo refusée|API key rejected|مفتاح API/i.test(msg))
        ) {
          msg = `${msg} — ${t('settings.integrations.intigo.stagingKeyHint')}`
        }
        setKeyError(msg)
        showError(msg)
      } else {
        const msg = err instanceof Error ? err.message : t('common.error')
        setKeyError(msg)
        showError(msg)
      }
    } finally {
      setBusy(false)
    }
  }

  function onTestAndSave() {
    if (!token || !apiKey.trim()) return
    setKeyError(null)
    void run(async () => {
      await connectIntigo(token, apiKey.trim(), { environment: env })
      setApiKey('')
      setShowKey(false)
      setEditingKey(false)
      setEditSection(null)
      showSuccess(t('settings.integrations.intigo.keySaved'))
      void invalidateConnectionStates(scope)
      loadAll()
    })
  }

  function onMapPickupCity(warehouseId: string) {
    if (!token || !account) return
    const cityId = Number(cityPick[warehouseId] || 0)
    if (!cityId) return
    void run(async () => {
      const res = await syncIntigoPickups(token, account.accountId, { warehouseId, cityId })
      setPickupSync(res.items)
      setSettings(res.settings)
      setSavedSettings(res.settings)
      setEditSection(null)
      showSuccess(t('settings.integrations.intigo.pickupSynced'))
    })
  }

  function onResyncPickups() {
    if (!token || !account) return
    void run(async () => {
      const res = await syncIntigoPickups(token, account.accountId)
      setPickupSync(res.items)
      setSettings(res.settings)
      setSavedSettings(res.settings)
      showSuccess(t('settings.integrations.intigo.pickupSynced'))
    })
  }

  function onTestWebhook() {
    if (!token || !account) return
    void run(async () => {
      const res = await testIntigoWebhook(token, account.accountId)
      if (res.ok) showSuccess(t('settings.integrations.intigo.webhookTestOk'))
      else showError(res.reason || t('settings.integrations.intigo.webhookTestFail'))
    })
  }

  function onGenerateSecret() {
    if (!token || !account) return
    void run(async () => {
      const res = await generateIntigoWebhookSecret(token, account.accountId)
      setWebhookSecretOnce(res.secret)
      setWebhook({
        url: res.url,
        hasSecret: true,
        lastWebhookAt: webhook?.lastWebhookAt ?? null,
        warning: (res.warning as IntigoWebhookInfo['warning']) ?? null,
        activeParcels: webhook?.activeParcels,
        stale: webhook?.stale,
      })
      showSuccess(t('settings.integrations.intigo.webhookSecretGenerated'))
    })
  }

  function persistSettings() {
    if (!token || !account || !settings) return
    void run(async () => {
      const res = await patchIntigoSettings(token, account.accountId, settings)
      setSettings(res.settings)
      setSavedSettings(res.settings)
      setEnv(res.settings.environment === 'staging' ? 'staging' : 'production')
      showSuccess(t('settings.integrations.intigo.saved'))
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
      loadAll()
    })
  }

  function onDisconnect() {
    if (!token || !account) return
    void run(async () => {
      await disconnectIntigo(token, account.accountId)
      setEditingKey(false)
      setEditSection(null)
      showSuccess(t('settings.integrations.intigo.disconnected'))
      void invalidateConnectionStates(scope)
      loadAll()
    })
  }

  function copyText(value: string) {
    void navigator.clipboard?.writeText(value).then(
      () => showSuccess(t('settings.integrations.intigo.copied')),
      () => showError(t('common.error')),
    )
  }

  function lastWebhookLabel(iso: string | null | undefined): string {
    if (!iso) return t('settings.integrations.intigo.webhookWaiting')
    const ms = Date.now() - new Date(iso).getTime()
    if (!Number.isFinite(ms) || ms < 0) return t('settings.integrations.intigo.webhookWaiting')
    const mins = Math.max(0, Math.round(ms / 60_000))
    if (mins < 1) return t('settings.integrations.intigo.webhookJustNow')
    if (mins < 60) return t('settings.integrations.intigo.webhookMinutesAgo', { n: mins })
    const hours = Math.round(mins / 60)
    if (hours < 48) return t('settings.integrations.intigo.webhookHoursAgo', { n: hours })
    return t('settings.integrations.intigo.webhookDaysAgo', { n: Math.round(hours / 24) })
  }

  function regionsSyncLabel(iso: string | null | undefined): string {
    if (!iso) return t('settings.integrations.intigo.regionsNever')
    try {
      return t('settings.integrations.intigo.regionsSyncedOn', {
        date: new Date(iso).toLocaleDateString(locale === 'ar' ? 'ar-TN' : locale === 'en' ? 'en-GB' : 'fr-TN', {
          day: 'numeric',
          month: 'short',
        }),
      })
    } catch {
      return t('settings.integrations.intigo.regionsNever')
    }
  }

  const pickupLabel = useMemo(() => {
    if (!primaryPickup) return null
    const intigo =
      primaryPickup.intigoLabel ||
      settings?.pickupLabelByWarehouse?.[primaryPickup.warehouseId] ||
      null
    if (intigo) return `${primaryPickup.warehouseName} · ${intigo}`
    if (primaryPickup.summary) return `${primaryPickup.warehouseName} · ${primaryPickup.summary}`
    return primaryPickup.warehouseName
  }, [primaryPickup, settings])

  const keySummary =
    hasKey && settings
      ? t('settings.integrations.intigo.keySummary', {
          env:
            settings.environment === 'staging'
              ? t('settings.integrations.intigo.environmentStaging')
              : t('settings.integrations.intigo.environmentProduction'),
          last4: settings.apiKeyLast4 ?? '····',
        })
      : null

  if (!loaded) {
    return (
      <div className="h-[220px] overflow-hidden rounded-2xl border border-surface-border bg-surface-2 shadow-card p-5">
        <SkeletonForm fields={3} />
      </div>
    )
  }

  const showConnected = hasKey && !editingKey && editSection !== 'key'
  const showWizard = !showConnected

  const keyForm = (
    <div className="mt-2.5 grid gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1">
          <Input
            type="text"
            value={apiKey}
            onChange={(e) => {
              setApiKey(e.target.value)
              setKeyError(null)
            }}
            className={cn(
              'h-[36px] pe-10',
              !showKey && 'font-sans tracking-normal [-webkit-text-security:disc] [text-security:disc]',
            )}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            name="intigo-api-key"
            data-1p-ignore=""
            data-lpignore="true"
            data-form-type="other"
            placeholder={t('settings.integrations.intigo.keyPlaceholder')}
            aria-label={t('settings.integrations.intigo.keyLabel')}
          />
          <IconButton
            type="button"
            icon={showKey ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
            label={t(showKey ? 'settings.integrations.intigo.keyHide' : 'settings.integrations.intigo.keyShow')}
            variant="ghost"
            size="icon"
            className="absolute end-0.5 top-1/2 size-8 -translate-y-1/2 text-neutral-500"
            onClick={() => setShowKey((v) => !v)}
            aria-pressed={showKey}
          />
        </div>
        <Button
          type="button"
          size="sm"
          disabled={busy || !apiKey.trim() || !canManage}
          loading={busy}
          onClick={onTestAndSave}
        >
          {t('settings.integrations.intigo.testAndSave')}
        </Button>
      </div>
      <details>
        <summary className="cursor-pointer py-1 text-body-md text-neutral-500">
          {t('settings.integrations.intigo.advancedOptions')}
        </summary>
        <div className="pt-1.5">
          <EnvSeg
            value={env}
            onChange={(v) => {
              setEnv(v)
              setKeyError(null)
            }}
            tip={t('settings.integrations.intigo.environmentTip')}
          />
        </div>
      </details>
      {keyError ? (
        <p className="text-button text-red-600 dark:text-red-400">✕ {keyError}</p>
      ) : null}
    </div>
  )

  function pickupRowLabel(row: IntigoPickupSyncRow): string {
    const intigo = row.intigoLabel || settings?.pickupLabelByWarehouse?.[row.warehouseId] || null
    if (intigo) return `${row.warehouseName} · ${intigo}`
    if (row.summary) return `${row.warehouseName} · ${row.summary}`
    return row.warehouseName
  }

  function renderPickupStatus(row: IntigoPickupSyncRow | null, compact = false) {
    if (!row) {
      return (
        <p className="mt-0.5 text-[12.5px] text-neutral-400">
          {t('settings.integrations.intigo.pickupNoWarehouse')}
        </p>
      )
    }
    if (pickupIndexSet(row.warehouseId)) {
      return (
        <p className="mt-0.5 text-[12.5px] text-neutral-500">
          {pickupRowLabel(row)}{' '}
          <span className="font-medium text-emerald-700 dark:text-emerald-400">✓</span>
        </p>
      )
    }
    if (row.status === 'needs_address') {
      return (
        <p className="mt-0.5 text-[12.5px] text-neutral-500">
          {t('settings.integrations.intigo.pickupNeedCompany')}{' '}
          <Link
            to="/app/settings/entreprise"
            className="font-medium text-neutral-800 underline-offset-2 hover:underline dark:text-neutral-200"
          >
            {t('settings.integrations.intigo.pickupCompanyLink')}
          </Link>
        </p>
      )
    }
    if (row.status === 'needs_city') {
      return (
        <div className={cn('mt-2.5 grid gap-2', compact && 'mt-1')}>
          <p className="text-[12.5px] text-neutral-500">
            {row.warehouseName}
            {row.summary ? ` · ${row.summary}` : ''} — {t('settings.integrations.intigo.pickupPickCity')}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <select
              className={cn(inputClass, 'w-[220px]')}
              value={cityPick[row.warehouseId] ?? ''}
              onChange={(e) => setCityPick((p) => ({ ...p, [row.warehouseId]: e.target.value }))}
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
              disabled={busy || !cityPick[row.warehouseId] || !canManage}
              loading={busy}
              onClick={() => onMapPickupCity(row.warehouseId)}
            >
              {t('settings.integrations.intigo.pickupSync')}
            </Button>
          </div>
        </div>
      )
    }
    return (
      <p className="mt-0.5 text-[12.5px] text-red-600 dark:text-red-400">
        {row.error || t('settings.integrations.intigo.pickupNotSynced')}
      </p>
    )
  }

  function renderPickupRows() {
    const rows = pickupSync.length ? pickupSync : primaryPickup ? [primaryPickup] : []
    return (
      <div className="grid gap-2">
        {rows.length ? rows.map((row) => <div key={row.warehouseId}>{renderPickupStatus(row)}</div>) : renderPickupStatus(null)}
        <div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={busy || !canManage}
            loading={busy}
            onClick={onResyncPickups}
          >
            {t('settings.integrations.intigo.pickupResync')}
          </Button>
        </div>
      </div>
    )
  }

  const realtimeBlock = (
    <div className="mt-2.5 grid gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="w-12 shrink-0 text-body-sm text-neutral-400">{t('settings.integrations.intigo.webhookUrlShort')}</span>
        <input
          readOnly
          value={webhook?.url ?? ''}
          className={cn(inputClass, 'flex-1 font-mono text-label-sm')}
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
      <div className="flex flex-wrap items-center gap-2">
        <span className="w-12 shrink-0 text-body-sm text-neutral-400">{t('settings.integrations.intigo.webhookSecretShort')}</span>
        <input
          readOnly
          value={webhookSecretOnce ?? (webhook?.hasSecret ? '••••••••••••••••••••••••' : '')}
          className={cn(inputClass, 'flex-1 font-mono text-label-sm')}
          aria-label={t('settings.integrations.intigo.webhookSecret')}
        />
        {webhookSecretOnce ? (
          <Button type="button" variant="secondary" size="sm" onClick={() => copyText(webhookSecretOnce)}>
            {t('settings.integrations.intigo.copy')}
          </Button>
        ) : null}
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={!account || busy || !canManage}
          loading={busy && !webhookSecretOnce}
          onClick={onGenerateSecret}
        >
          {webhook?.hasSecret || webhookSecretOnce
            ? t('settings.integrations.intigo.webhookSecretRotate')
            : t('settings.integrations.intigo.webhookSecretGenerate')}
        </Button>
      </div>
      {webhookSecretOnce ? (
        <p className="text-button text-amber-800 dark:text-amber-300">
          {t('settings.integrations.intigo.webhookSecretOnce')}
        </p>
      ) : (
        <p className="text-body-sm text-neutral-400">{t('settings.integrations.intigo.webhookPasteLine')}</p>
      )}
      {!webhook?.hasSecret ? (
        <p className="text-body-sm text-amber-800 dark:text-amber-300">
          {t('settings.integrations.intigo.webhookTokenRequired')}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        {/* Step 3 cannot be Actif before step 1 (API key). */}
        {hasKey && webhook?.lastWebhookAt ? (
          <Chip tone="green">
            ● {t('settings.integrations.intigo.webhookLastReceived', { when: lastWebhookLabel(webhook.lastWebhookAt) })}
          </Chip>
        ) : (
          <Chip tone="neutral">○ {t('settings.integrations.intigo.webhookWaiting')}</Chip>
        )}
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={!account || busy || !canManage || !webhook?.hasSecret}
          onClick={onTestWebhook}
        >
          {t('settings.integrations.intigo.webhookTest')}
        </Button>
        <span className="flex-1" />
        {webhook?.warning === 'public_unreachable_using_tunnel' || webhook?.warning === 'public_unreachable' ? (
          <Chip tone="amber" title={t('settings.integrations.intigo.tunnelTip')}>
            {t('settings.integrations.intigo.tunnelChip')}
          </Chip>
        ) : null}
      </div>
      {webhook?.stale ? (
        <Banner tone="warning" title={t('settings.integrations.intigo.webhookStale')} />
      ) : null}
    </div>
  )

  return (
    <div className="flex flex-col gap-3">
      {/* Header — owns chips (parent page skips Intigo header) */}
      <header className="flex flex-wrap items-center gap-3">
        <IntegrationLogo provider="intigo" displayName="Intigo" logo="/apps/intigo.png" />
        <h1 className="text-settings-title text-neutral-900 dark:text-neutral-50">Intigo</h1>
        {hasKey && settings?.environment === 'staging' ? (
          <Chip tone="amber">{t('settings.integrations.intigo.stagingChip')}</Chip>
        ) : null}
        {showConnected ? (
          <>
            <IntegrationStatusPill status="connected" />
            {settings?.environment === 'staging' ? null : (
              <Chip tone="neutral">{t('settings.integrations.intigo.environmentProduction')}</Chip>
            )}
            <span className="flex-1" />
            {canManage ? (
              <Button type="button" variant="ghost" size="sm" className="text-neutral-500" disabled={busy} onClick={onDisconnect}>
                {t('settings.integrations.intigo.disconnect')}
              </Button>
            ) : null}
          </>
        ) : (
          <IntegrationStatusPill
            status={hasKey ? 'action_required' : 'disconnected'}
            label={
              hasKey
                ? t('settings.integrations.intigo.setupProgress', { done: setupDoneCount, total: 3 })
                : undefined
            }
          />
        )}
      </header>
      {forcedApiBase ? (
        <Input
          readOnly
          value={t('settings.integrations.intigo.forcedUrl', { url: forcedApiBase })}
          aria-label={t('settings.integrations.intigo.forcedUrl', { url: forcedApiBase })}
          className="h-[36px]"
        />
      ) : null}
      {hasKey && settings?.environment === 'staging' ? (
        <Banner tone="warning" title={t('settings.integrations.intigo.stagingBanner')} />
      ) : null}

      {/* ——— Setup wizard (no key yet, or editing key) ——— */}
      {showWizard ? (
        <section className="overflow-hidden rounded-xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900">
          {/* Step 1 */}
          <div className="grid grid-cols-[28px_minmax(0,1fr)_auto] items-start gap-3 border-b border-neutral-100 px-4 py-3.5 dark:border-neutral-800">
            <StepNum n={1} state={hasKey && !editingKey ? 'done' : 'now'} />
            <div className="min-w-0">
              <h3 className="text-body-md text-neutral-900 dark:text-neutral-100">
                {t('settings.integrations.intigo.keySection')}
              </h3>
              {hasKey && !editingKey ? (
                <p className="mt-0.5 text-[12.5px] text-neutral-500">
                  {keySummary}{' '}
                  <span className="font-medium text-emerald-700 dark:text-emerald-400">
                    · {t('settings.integrations.intigo.keyTested')}
                  </span>
                </p>
              ) : (
                keyForm
              )}
            </div>
            {hasKey && !editingKey ? (
              <button
                type="button"
                className="text-button text-neutral-500 underline-offset-2 hover:underline"
                onClick={() => {
                  setEditingKey(true)
                  setEditSection('key')
                }}
              >
                {t('settings.integrations.intigo.edit')}
              </button>
            ) : null}
          </div>

          {/* Step 2 — locked until API key; address comes from warehouse / company */}
          <div
            className={cn(
              'grid grid-cols-[28px_minmax(0,1fr)] items-start gap-3 border-b border-neutral-100 px-4 py-3.5 dark:border-neutral-800',
              !hasKey && 'opacity-55',
            )}
          >
            <StepNum n={2} state={pickupDone ? 'done' : hasKey ? 'now' : 'todo'} />
            <div className="min-w-0">
              <h3 className="text-body-md text-neutral-900 dark:text-neutral-100">
                {t('settings.integrations.intigo.pickupStep')}
              </h3>
              {!hasKey ? (
                <p className="mt-0.5 text-[12.5px] text-neutral-400">{t('settings.integrations.intigo.afterKey')}</p>
              ) : (
                renderPickupRows()
              )}
            </div>
          </div>

          {/* Step 3 — URL/secret available even before key (shell account) */}
          <div className="grid grid-cols-[28px_minmax(0,1fr)] items-start gap-3 px-4 py-3.5">
            <StepNum
              n={3}
              state={webhook?.lastWebhookAt ? 'done' : webhook?.url ? 'now' : 'todo'}
            />
            <div className="min-w-0">
              <h3 className="flex items-center gap-1 text-body-md text-neutral-900 dark:text-neutral-100">
                {t('settings.integrations.intigo.realtimeStep')}
                <InfoTip text={t('settings.integrations.intigo.realtimeTip')} />
              </h3>
              {webhook?.url || account ? realtimeBlock : (
                <p className="mt-0.5 text-[12.5px] text-neutral-400">{t('settings.integrations.intigo.afterKey')}</p>
              )}
            </div>
          </div>
        </section>
      ) : null}

      {/* ——— Connected summary + tabs ——— */}
      {showConnected ? (
        <>
          <section className="grid overflow-hidden rounded-xl border border-neutral-200 bg-white sm:grid-cols-3 dark:border-neutral-800 dark:bg-neutral-900">
            <div className="border-b border-neutral-100 px-4 py-3 sm:border-b-0 sm:border-e dark:border-neutral-800">
              <small className="block text-[11.5px] text-neutral-500">{t('settings.integrations.intigo.keySection')}</small>
              <div className="mt-0.5 flex flex-wrap items-baseline gap-2">
                <b className="text-body-md">••••••{settings?.apiKeyLast4 ?? '····'}</b>
                <button
                  type="button"
                  className="text-button text-neutral-500 underline-offset-2 hover:underline"
                  onClick={() => {
                    setEditingKey(true)
                    setEditSection('key')
                  }}
                >
                  {t('settings.integrations.intigo.edit')}
                </button>
              </div>
            </div>
            <div className="border-b border-neutral-100 px-4 py-3 sm:border-b-0 sm:border-e dark:border-neutral-800">
              <small className="block text-[11.5px] text-neutral-500">{t('settings.integrations.intigo.pickupShort')}</small>
              <div className="mt-0.5 flex flex-wrap items-baseline gap-2">
                {pickupIndexSet(primaryPickup?.warehouseId) ? (
                  <>
                    <b className="text-label">
                      {pickupLabel}{' '}
                      <span className="text-emerald-700 dark:text-emerald-400">✓</span>
                    </b>
                  </>
                ) : primaryPickup?.status === 'needs_city' ? (
                  <button
                    type="button"
                    className="text-button text-amber-700 underline-offset-2 hover:underline dark:text-amber-300"
                    onClick={() => setEditSection(editSection === 'pickup' ? null : 'pickup')}
                  >
                    {t('settings.integrations.intigo.pickupPickCity')}
                  </button>
                ) : primaryPickup?.status === 'needs_address' ? (
                  <Link
                    to="/app/settings/entreprise"
                    className="text-body-sm text-neutral-700 underline-offset-2 hover:underline dark:text-neutral-200"
                  >
                    {t('settings.integrations.intigo.pickupNeedCompany')}
                  </Link>
                ) : (
                  <b className="text-body-md text-neutral-400">—</b>
                )}
                <button
                  type="button"
                  className="text-button text-neutral-500 underline-offset-2 hover:underline"
                  onClick={() => setEditSection(editSection === 'pickup' ? null : 'pickup')}
                >
                  {t('settings.integrations.intigo.view')}
                </button>
              </div>
            </div>
            <div className="px-4 py-3">
              <small className="block text-[11.5px] text-neutral-500">{t('settings.integrations.intigo.realtimeShort')}</small>
              <div className="mt-0.5 flex flex-wrap items-baseline gap-2">
                {hasKey && webhook?.lastWebhookAt ? (
                  <b className="text-body-md text-emerald-700 dark:text-emerald-400">
                    ● {t('settings.integrations.intigo.webhookLastReceived', {
                      when: lastWebhookLabel(webhook.lastWebhookAt),
                    })}
                  </b>
                ) : (
                  <b className="text-body-md text-neutral-500">
                    ○ {t('settings.integrations.intigo.webhookWaiting')}
                  </b>
                )}
                {webhook?.stale ? (
                  <Banner tone="warning" title={t('settings.integrations.intigo.webhookStale')} />
                ) : null}
                <button
                  type="button"
                  className="text-button text-neutral-500 underline-offset-2 hover:underline"
                  onClick={() => setEditSection(editSection === 'realtime' ? null : 'realtime')}
                >
                  {t('settings.integrations.intigo.view')}
                </button>
              </div>
            </div>
          </section>

          {editSection === 'pickup' ? (
            <section className="rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
              <h3 className="text-body-md">{t('settings.integrations.intigo.pickupStep')}</h3>
              {renderPickupRows()}
            </section>
          ) : null}

          {editSection === 'realtime' ? (
            <section className="rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
              <h3 className="flex items-center gap-1 text-body-md">
                {t('settings.integrations.intigo.realtimeStep')}
                <InfoTip text={t('settings.integrations.intigo.realtimeTip')} />
              </h3>
              {realtimeBlock}
            </section>
          ) : null}

          <section className="overflow-hidden rounded-[12px] border border-[#e6e6e8] bg-white p-[18px] dark:border-neutral-700 dark:bg-neutral-950">
            <AnimatedTabs
              variant="track"
              ariaLabel={t('settings.integrations.intigo.tabsLabel')}
              value={tab}
              onChange={(id) => setTab(id as TabId)}
              items={[
                { id: 'settings', label: t('settings.integrations.intigo.tabSettings') },
                { id: 'tariffs', label: t('settings.integrations.intigo.tabTariffs') },
                { id: 'payments', label: t('settings.integrations.intigo.tabPayments') },
              ]}
            />

            {tab === 'settings' && settings ? (
              <div className="mt-4 flex flex-col gap-4">
                <SettingsField label={t('settings.integrations.intigo.packageSize')}>
                  <SettingsSegmented
                    ariaLabel={t('settings.integrations.intigo.packageSize')}
                    disabled={!canManage}
                    value={String(settings.packageSize)}
                    onChange={(id) => setSettings({ ...settings, packageSize: Number(id) })}
                    items={[
                      { id: '1', label: t('settings.integrations.intigo.packageSmall') },
                      { id: '4', label: t('settings.integrations.intigo.packageLarge') },
                      { id: '5', label: t('settings.integrations.intigo.packageXl') },
                    ]}
                  />
                </SettingsField>
                <SettingsToggleRow
                  label={t('settings.integrations.intigo.allowHighCodShort')}
                  tip={t('settings.integrations.intigo.allowHighCodHelp')}
                  checked={settings.allowHighCod}
                  disabled={!canManage}
                  onCheckedChange={(v) => setSettings({ ...settings, allowHighCod: v })}
                />
                <SettingsField label={t('settings.integrations.intigo.shopUrl')} tip={t('settings.integrations.intigo.shopUrlTip')}>
                  <input
                    value={settings.shopUrl ?? ''}
                    disabled={!canManage}
                    onChange={(e) => setSettings({ ...settings, shopUrl: e.target.value })}
                    className={sx.control}
                  />
                </SettingsField>
                <details>
                  <summary className="cursor-pointer py-2.5 text-body-md text-neutral-500">
                    {t('settings.integrations.intigo.advancedOptions')}
                  </summary>
                  <div className="mb-3">
                    <EnvSeg
                      value={settings.environment === 'staging' ? 'staging' : 'production'}
                      onChange={(v) => {
                        if (!canManage) return
                        setSettings({ ...settings, environment: v })
                        setEnv(v)
                      }}
                      tip={t('settings.integrations.intigo.environmentTip')}
                    />
                  </div>
                  <SettingsField label={t('settings.integrations.intigo.backupCheck')} kind="select">
                    <select
                      className={sx.control}
                      disabled={!canManage}
                      value={settings.pollingMinutes}
                      onChange={(e) => setSettings({ ...settings, pollingMinutes: Number(e.target.value) })}
                    >
                      {POLL_OPTIONS.map((o) => (
                        <option key={o.minutes} value={o.minutes}>
                          {t(o.labelKey)}
                        </option>
                      ))}
                    </select>
                  </SettingsField>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <span className={sx.help}>{t('settings.integrations.intigo.regionsLabel')}</span>
                    <span className={sx.help}>{regionsSyncLabel(settings.regionsSyncedAt)}</span>
                    <Button type="button" variant="secondary" size="sm" disabled={busy || !canManage} onClick={onSyncRegions}>
                      {t('settings.integrations.intigo.regionsResync')}
                    </Button>
                  </div>
                </details>
              </div>
            ) : null}

            {tab === 'tariffs' && account ? (
              <div className="mt-4">
                <ShippingTariffPanel
                  scope={{ carrierAccountId: account.accountId }}
                  canManage={canManage}
                  bare
                />
              </div>
            ) : null}

            {tab === 'payments' ? (
              <div className="mt-4">
                {payments.length === 0 ? (
                  <p className="py-2 text-body-md text-neutral-500">{t('settings.integrations.intigo.financeNone')}</p>
                ) : (
                  <ul className="divide-y divide-neutral-100 dark:divide-white/[0.06]">
                    {payments.slice(0, 10).map((row, i) => (
                      <li
                        key={String(row.invoice_nid ?? row.nid ?? i)}
                        className="flex flex-wrap items-center gap-3 py-2.5 text-body-md"
                      >
                        <span className="font-medium">{String(row.invoice_nid ?? row.nid ?? '—')}</span>
                        <span className="text-neutral-500">{String(row.status ?? '')}</span>
                        <span className="text-neutral-500">
                          {row.amount != null ? formatMoney(Number(row.amount)) : ''}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                {isOwner ? (
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <select
                      className={cn(inputClass, 'w-auto')}
                      value={paymentType}
                      onChange={(e) => setPaymentType(Number(e.target.value))}
                    >
                      <option value={2}>{t('settings.integrations.intigo.financeTransfer')}</option>
                      <option value={1}>{t('settings.integrations.intigo.financeCash')}</option>
                    </select>
                    <Button
                      type="button"
                      size="sm"
                      loading={busy}
                      onClick={() => {
                        if (!token || !account) return
                        void run(async () => {
                          await createIntigoPaymentRequest(token, account.accountId, {
                            payment_type: paymentType,
                          })
                          showSuccess(t('settings.integrations.intigo.financeCreated'))
                          const res = await fetchIntigoPaymentRequests(token, account.accountId)
                          setPayments(res.items)
                        })
                      }}
                    >
                      {t('settings.integrations.intigo.financeAsk')}
                    </Button>
                  </div>
                ) : null}
              </div>
            ) : null}
          </section>
        </>
      ) : null}

      {toast ? <SettingsToast message={toast.message} tone={toast.tone} onDismiss={dismiss} /> : null}
      {canManage && tab === 'settings' ? (
        <SettingsDirtyBar
          dirty={settingsDirty}
          saving={busy}
          onCancel={() => {
            setSettings(savedSettings)
            setEnv(savedSettings?.environment === 'staging' ? 'staging' : 'production')
          }}
          onSave={persistSettings}
        />
      ) : null}
    </div>
  )
}
