import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { AlertTriangle, X } from 'lucide-react'
import { DEFAULT_COURIER_NOTE_CHIPS, sanitizeCourierNoteChips } from '@afterlead/shared'

import { AsyncBoundary, SkeletonBar } from '@afterlead/ui'

import { useAuth } from '@/auth/auth-context'
import { SenderAddressDialog } from '@/components/sender/SenderAddressDialog'
import { useSenderAddressStatus } from '@/components/sender/use-sender-address'
import { Time24Input } from '@/components/ui/time-24-input'
import { useInvalidateConfig, useInventorySettingsQuery, useShippingSettingsQuery } from '@/lib/config-queries'
import {
  EMPTY_SENDER_ADDRESS,
  formatSenderPreview,
  isSenderAddressComplete,
  senderAddressIssues,
} from '@/lib/sender-address'
import { useQueryScope } from '@/lib/use-query-scope'
import {
  fetchCarrierAccounts,
  patchShippingSettings,
  type LabelFormat,
  type ShippingSettings,
} from '@/lib/shipping-api'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { SETTINGS_SHIPPING_TABS } from '@/lib/nav-config'
import { CarrierLabelToggles } from '@/pages/settings/CarrierLabelToggles'
import { ScannerTestBox } from '@/pages/settings/ScannerTestBox'
import { ShippingCarriersTab } from '@/pages/settings/ShippingCarriersTab'
import { ShippingTariffPanel } from '@/pages/settings/ShippingTariffPanel'
import {
  SettingsDirtyBar,
  SettingsField,
  SettingsFieldGrid,
  SettingsPageHead,
  SettingsPageSkeleton,
  SettingsPageTabs,
  SettingsSections,
  SettingsReadonlyBanner,
  SettingsSection,
  SettingsSegmented,
  SettingsToast,
  SettingsToggleRow,
  sx,
  useSettingsDirty,
  useSettingsToast,
  useUnsavedGuard,
} from '@/pages/settings/settings-ui'

const MANAGERS = new Set(['OWNER', 'TENANT_ADMIN'])

const SCHEDULE_LEAD_DAYS_MAX = 7

const LABEL_FORMATS: Array<{ value: LabelFormat; label: MessageKey }> = [
  { value: 'A6_THERMAL', label: 'shippingUi.settings.format.a6' },
  { value: 'A4_1', label: 'shippingUi.settings.format.a4one' },
  { value: 'A4_4', label: 'shippingUi.settings.format.a4four' },
  { value: 'ZPL', label: 'shippingUi.settings.format.zpl' },
]

function normalizeSettings(s: ShippingSettings): ShippingSettings {
  return {
    ...s,
    printMode: s.printMode === 'PDF' ? 'PDF' : 'BROWSER',
    showHtVat: s.showHtVat === true,
    showTaxIdOnLabel: s.showTaxIdOnLabel === true,
    packageOpenDefault: s.packageOpenDefault !== false,
    labelDecimals: s.labelDecimals === 2 ? 2 : 3,
    costDiscrepancyThresholdTnd:
      s.costDiscrepancyThresholdTnd != null && Number.isFinite(s.costDiscrepancyThresholdTnd)
        ? s.costDiscrepancyThresholdTnd
        : 1,
    verifyLabelsByScan: s.verifyLabelsByScan !== false,
    scheduledPrepLeadDays: Number.isInteger(s.scheduledPrepLeadDays)
      ? Math.min(SCHEDULE_LEAD_DAYS_MAX, Math.max(0, s.scheduledPrepLeadDays!))
      : 1,
    courierNoteChips: Array.isArray(s.courierNoteChips)
      ? sanitizeCourierNoteChips(s.courierNoteChips, false)
      : [...DEFAULT_COURIER_NOTE_CHIPS],
  }
}

export function SettingsShippingPage() {
  const { t } = useI18n()
  const { token, user } = useAuth()
  const queryScope = useQueryScope()
  const shippingQ = useShippingSettingsQuery(token, queryScope)
  const inventoryQ = useInventorySettingsQuery(token, queryScope)
  const parcelOnly = inventoryQ.data?.reservationMode === 'PARCEL_ONLY'
  const invalidateConfig = useInvalidateConfig()
  const canManage = MANAGERS.has(user?.membershipRole ?? '')
  const dirtyCtx = useSettingsDirty()
  const { toast, showSuccess, showError, dismiss } = useSettingsToast()

  const [searchParams, setSearchParams] = useSearchParams()
  const tab = searchParams.get('tab') === 'transporteurs' ? 'transporteurs' : 'options'
  const [settings, setSettings] = useState<ShippingSettings | null>(null)
  const [baseline, setBaseline] = useState<ShippingSettings | null>(null)
  const senderQ = useSenderAddressStatus()
  const [senderOpen, setSenderOpen] = useState(false)
  const [intigoStaging, setIntigoStaging] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [chipDraft, setChipDraft] = useState('')
  const loading = shippingQ.isPending && !shippingQ.data && !settings

  const dirty = useMemo(() => {
    if (!settings || !baseline) return false
    return JSON.stringify(settings) !== JSON.stringify(baseline)
  }, [settings, baseline])

  useUnsavedGuard(dirty && canManage)
  useEffect(() => {
    dirtyCtx?.setDirty(dirty && canManage)
    return () => dirtyCtx?.setDirty(false)
  }, [dirty, canManage, dirtyCtx])

  useEffect(() => {
    if (!shippingQ.data) return
    const norm = normalizeSettings(shippingQ.data)
    setSettings((prev) => prev ?? norm)
    setBaseline((prev) => prev ?? norm)
    setLoadError(null)
  }, [shippingQ.data])

  useEffect(() => {
    if (!token) return
    let cancelled = false
    void fetchCarrierAccounts(token)
      .then((res) => {
        if (cancelled) return
        setIntigoStaging(res.items.some((a) => a.carrierKey === 'intigo' && a.intigoEnvironment === 'staging'))
      })
      .catch(() => {
        if (!cancelled) setIntigoStaging(false)
      })
    return () => {
      cancelled = true
    }
  }, [token])

  useEffect(() => {
    if (shippingQ.isError) {
      setLoadError(
        shippingQ.error instanceof Error ? shippingQ.error.message : t('shippingUi.settings.loadError'),
      )
    }
  }, [shippingQ.isError, shippingQ.error, t])

  const load = useCallback(async () => {
    if (!token) return
    setLoadError(null)
    setSettings(null)
    setBaseline(null)
    try {
      const res = await shippingQ.refetch()
      void senderQ.refetch()
      if (res.data) {
        const norm = normalizeSettings(res.data)
        setSettings(norm)
        setBaseline(norm)
      }
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : t('shippingUi.settings.loadError'))
    }
  }, [token, shippingQ, senderQ, t])

  async function save() {
    if (!token || !settings || !canManage) return
    setSaving(true)
    try {
      const next = normalizeSettings(await patchShippingSettings(token, settings))
      setSettings(next)
      setBaseline(next)
      if (queryScope) invalidateConfig(queryScope)
      showSuccess(t('shippingUi.settings.saved'))
    } catch (e) {
      showError(e instanceof Error ? e.message : t('shippingUi.settings.saveError'))
    } finally {
      setSaving(false)
    }
  }

  if (!settings) {
    return (
      <AsyncBoundary
        loading={loading}
        error={loadError}
        onRetry={() => void load()}
        skeleton={<SettingsPageSkeleton withHeader withTabs />}
        errorTitle={t('shippingUi.settings.loadFailedTitle')}
        errorMessage={loadError ?? undefined}
        retryLabel={t('shippingUi.settings.retry')}
      >
        <SettingsPageSkeleton withHeader withTabs />
      </AsyncBoundary>
    )
  }

  const warehouse = senderQ.data?.warehouse ?? null
  const senderDraft = warehouse
    ? {
        name: warehouse.name ?? '',
        phone: warehouse.phone ?? '',
        address: warehouse.address ?? '',
        city: warehouse.city ?? '',
        governorate: warehouse.governorate ?? '',
        postalCode: '',
      }
    : EMPTY_SENDER_ADDRESS
  const senderSummary = formatSenderPreview(senderDraft) || '—'
  const senderReady = isSenderAddressComplete(warehouse)
  const senderIssues = senderAddressIssues(senderDraft)
  const missingSender = [
    senderIssues.address ? t('sender.address') : null,
    senderIssues.city ? t('sender.city') : null,
    senderIssues.governorate ? t('sender.governorate') : null,
  ].filter((label): label is string => Boolean(label))
  const senderPending = senderQ.isPending && !senderQ.data

  return (
    <div className={sx.page}>
      <SettingsPageHead
        title={t('settings.nav.shipping')}
        subtitle={t('shippingUi.settings.description')}
        tabs={
          <SettingsPageTabs
            flush
            ariaLabel={t('settings.nav.shipping')}
            items={SETTINGS_SHIPPING_TABS.map((item) => ({ id: item.id, label: t(item.labelKey) }))}
            value={tab}
            onChange={(id) => setSearchParams(id === 'transporteurs' ? { tab: 'transporteurs' } : {}, { replace: true })}
          />
        }
      />
      {!canManage ? <SettingsReadonlyBanner /> : null}
      {intigoStaging ? (
        <p
          role="status"
          className="inline-flex items-center rounded-full bg-amber-50 px-2.5 py-0.5 text-[11.5px] font-medium text-amber-800 dark:bg-amber-500/10 dark:text-amber-300"
        >
          {t('settings.integrations.intigo.stagingChip')}
        </p>
      ) : null}

      {tab === 'transporteurs' ? (
        <ShippingCarriersTab />
      ) : (
      <SettingsSections>
        <SettingsSection span="2"
          title={t('shippingUi.settings.cutoffSection')}
          tip={t('shippingUi.settings.cutoffSectionHelp')}
        >
          <SettingsFieldGrid>
          <SettingsField
            label={t('shippingUi.settings.cutoff')}
            tip={t('shippingUi.settings.cutoffHelp', { time: settings.dailyCutoffTime })}
            kind="time"
          >
            <Time24Input
              className={sx.control}
              disabled={!canManage}
              value={settings.dailyCutoffTime}
              onChange={(v) =>
                setSettings((s) => (s ? { ...s, dailyCutoffTime: v } : s))
              }
            />
          </SettingsField>
          <SettingsField
            label={t('scheduledDelivery.settings.leadDays')}
            tip={t('scheduledDelivery.settings.leadDaysHelp')}
            kind="select"
          >
            <select
              className={sx.control}
              disabled={!canManage}
              value={settings.scheduledPrepLeadDays ?? 1}
              data-testid="scheduled-lead-days"
              onChange={(e) =>
                setSettings((s) => (s ? { ...s, scheduledPrepLeadDays: Number(e.target.value) } : s))
              }
            >
              {Array.from({ length: SCHEDULE_LEAD_DAYS_MAX + 1 }, (_, n) => (
                <option key={n} value={n}>
                  {n === 0
                    ? t('scheduledDelivery.settings.leadDaysSame')
                    : n === 1
                      ? t('scheduledDelivery.settings.leadDaysOne')
                      : t('scheduledDelivery.settings.leadDaysMany', { n })}
                </option>
              ))}
            </select>
          </SettingsField>
          <SettingsField
            label={t('shippingUi.settings.labelFormat')}
            tip={t('shippingUi.settings.labelFormatHelp')}
            kind="select"
            span={2}
          >
            <SettingsSegmented
              ariaLabel={t('shippingUi.settings.labelFormat')}
              disabled={!canManage}
              value={settings.labelFormat}
              onChange={(id) =>
                setSettings((s) => (s ? { ...s, labelFormat: id as LabelFormat } : s))
              }
              items={LABEL_FORMATS.map((f) => ({ id: f.value, label: t(f.label) }))}
            />
          </SettingsField>
          </SettingsFieldGrid>
          {parcelOnly ? (
            <SettingsToggleRow
              label={t('scanDispatch.settings.requireScan')}
              tip={t('scanDispatch.settings.requireScanHint')}
              checked={settings.verifyLabelsByScan !== false}
              disabled={!canManage}
              onCheckedChange={(v) => setSettings((s) => (s ? { ...s, verifyLabelsByScan: v } : s))}
            />
          ) : null}
          {parcelOnly ? (
            <CarrierLabelToggles token={token} canManage={canManage} onSaved={showSuccess} onError={showError} />
          ) : null}
          <div className="mt-4 space-y-2">
            <p className="text-body-sm font-medium text-content">{t('shippingUi.settings.courierChips')}</p>
            <p className="text-body-xs text-content-secondary">{t('shippingUi.settings.courierChipsHelp')}</p>
            <div className="flex flex-wrap gap-1.5">
              {(settings.courierNoteChips ?? []).map((chip) => (
                <span
                  key={chip}
                  className="inline-flex items-center gap-1 rounded-full border border-surface-border px-2 py-0.5 text-body-xs"
                >
                  {chip}
                  {canManage ? (
                    <button
                      type="button"
                      className="text-content-secondary hover:text-content"
                      aria-label={t('shippingUi.settings.courierChipRemove', { chip })}
                      onClick={() =>
                        setSettings((s) =>
                          s
                            ? { ...s, courierNoteChips: (s.courierNoteChips ?? []).filter((c) => c !== chip) }
                            : s,
                        )
                      }
                    >
                      <X className="size-3" aria-hidden />
                    </button>
                  ) : null}
                </span>
              ))}
            </div>
            {canManage ? (
              <div className="flex gap-2">
                <input
                  className={sx.control}
                  value={chipDraft}
                  placeholder={t('shippingUi.settings.courierChipPlaceholder')}
                  onChange={(e) => setChipDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key !== 'Enter') return
                    e.preventDefault()
                    const next = chipDraft.trim()
                    if (!next) return
                    setSettings((s) =>
                      s
                        ? { ...s, courierNoteChips: sanitizeCourierNoteChips([...(s.courierNoteChips ?? []), next], false) }
                        : s,
                    )
                    setChipDraft('')
                  }}
                />
                <button
                  type="button"
                  className="text-body-sm font-medium text-primary"
                  onClick={() => {
                    const next = chipDraft.trim()
                    if (!next) return
                    setSettings((s) =>
                      s
                        ? { ...s, courierNoteChips: sanitizeCourierNoteChips([...(s.courierNoteChips ?? []), next], false) }
                        : s,
                    )
                    setChipDraft('')
                  }}
                >
                  {t('shippingUi.settings.courierChipAdd')}
                </button>
              </div>
            ) : null}
          </div>
        </SettingsSection>

        <SettingsSection span="1"
          title={t('shippingUi.settings.scanTest.title')}
          tip={t('shippingUi.settings.scanTest.help')}
        >
          <ScannerTestBox />
        </SettingsSection>

        <SettingsSection span="1"
          title={t('shippingUi.settings.sender')}
          tip={t('shippingUi.settings.senderHelp')}
        >
          <div className="rounded-lg border border-neutral-200 bg-neutral-50 px-3.5 py-3 dark:border-neutral-700 dark:bg-neutral-950/60">
            {senderPending ? (
              <div className="grid gap-2" aria-hidden>
                <SkeletonBar width="88%" />
                <SkeletonBar width={120} />
              </div>
            ) : (
              <>
                <p className="text-body-md text-neutral-800 dark:text-neutral-100">
                  {t('shippingUi.settings.senderLine', { sender: senderSummary })}
                </p>
                {canManage && token ? (
                  <button
                    type="button"
                    className="mt-1.5 inline-block text-body-md text-primary hover:underline"
                    onClick={() => setSenderOpen(true)}
                  >
                    {t('shippingUi.settings.editSender')}
                  </button>
                ) : null}
              </>
            )}
          </div>
          {!senderPending && !senderReady ? (
            <div
              role="status"
              className="mt-3 flex gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-body-md text-amber-950 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100"
            >
              <AlertTriangle className="mt-0.5 size-4 shrink-0" />
              <div>
                {t('shippingUi.settings.senderIncomplete')}
                {missingSender.length ? ` (${missingSender.join(', ')})` : ''}
                . {t('shippingUi.settings.printBlocked')}{' '}
                {canManage && token ? (
                  <button
                    type="button"
                    className="font-medium underline"
                    onClick={() => setSenderOpen(true)}
                  >
                    {t('shippingUi.settings.completeSender')}
                  </button>
                ) : null}
              </div>
            </div>
          ) : null}
        </SettingsSection>

        <SettingsSection span="2"
          title={t('shippingUi.settings.labelOptions')}
          tip={t('shippingUi.settings.labelOptionsHelp')}
        >
          <SettingsFieldGrid>
          <SettingsField
            label={t('shippingUi.settings.packageOpen')}
            tip={t('shippingUi.settings.packageOpenHelp')}
          >
            <SettingsSegmented
              ariaLabel={t('shippingUi.settings.packageOpen')}
              disabled={!canManage}
              value={settings.packageOpenDefault !== false ? 'oui' : 'non'}
              onChange={(id) =>
                setSettings((s) => (s ? { ...s, packageOpenDefault: id === 'oui' } : s))
              }
              items={[
                { id: 'oui', label: t('shippingUi.settings.yes') },
                { id: 'non', label: t('shippingUi.settings.no') },
              ]}
            />
          </SettingsField>
          <SettingsField label={t('shippingUi.settings.decimals')}>
            <SettingsSegmented
              ariaLabel={t('shippingUi.settings.decimals')}
              disabled={!canManage}
              value={settings.labelDecimals === 2 ? '2' : '3'}
              onChange={(id) =>
                setSettings((s) => (s ? { ...s, labelDecimals: id === '2' ? 2 : 3 } : s))
              }
              items={[
                { id: '3', label: t('shippingUi.settings.decimalsExample', { n: 3, sample: '79.000' }) },
                { id: '2', label: t('shippingUi.settings.decimalsExample', { n: 2, sample: '79.00' }) },
              ]}
            />
          </SettingsField>
          </SettingsFieldGrid>
          <SettingsToggleRow
            label={t('shippingUi.settings.showHtVat')}
            tip={t('shippingUi.settings.showHtVatHelp')}
            checked={settings.showHtVat === true}
            disabled={!canManage}
            onCheckedChange={(v) => setSettings((s) => (s ? { ...s, showHtVat: v } : s))}
          />
          <SettingsToggleRow
            label={t('shippingUi.settings.showTaxId')}
            tip={t('shippingUi.settings.showTaxIdHelp')}
            checked={settings.showTaxIdOnLabel === true}
            disabled={!canManage}
            onCheckedChange={(v) => setSettings((s) => (s ? { ...s, showTaxIdOnLabel: v } : s))}
          />
          <SettingsField
            label={t('settings.shipping.tariff.discrepancyThreshold')}
            tip={t('settings.shipping.tariff.discrepancyThresholdHelp')}
            kind="number"
          >
            <input
              className={sx.control}
              disabled={!canManage}
              inputMode="decimal"
              value={
                settings.costDiscrepancyThresholdTnd != null
                  ? String(settings.costDiscrepancyThresholdTnd)
                  : '1'
              }
              onChange={(e) =>
                setSettings((s) =>
                  s
                    ? {
                        ...s,
                        costDiscrepancyThresholdTnd: Number(e.target.value),
                      }
                    : s,
                )
              }
            />
          </SettingsField>
        </SettingsSection>

        <ShippingTariffPanel
          scope={{ scopeKey: 'internal' }}
          title={t('settings.shipping.tariff.internalTitle')}
          canManage={canManage}
        />
      </SettingsSections>
      )}

      {toast ? (
        <SettingsToast message={toast.message} tone={toast.tone} onDismiss={dismiss} />
      ) : null}
      {canManage && tab === 'options' ? (
        <SettingsDirtyBar
          dirty={dirty}
          saving={saving}
          onSave={() => void save()}
          onCancel={() => setSettings(baseline)}
        />
      ) : null}
      {token ? (
        <SenderAddressDialog token={token} open={senderOpen} onOpenChange={setSenderOpen} />
      ) : null}
    </div>
  )
}
