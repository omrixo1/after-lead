import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { AlertTriangle } from 'lucide-react'

import { AsyncBoundary } from '@afterlead/ui'

import { useAuth } from '@/auth/auth-context'
import { Time24Input } from '@/components/ui/time-24-input'
import {
  companySenderSummary,
  fetchCompany,
  type TenantCompany,
} from '@/lib/company-api'
import { useInvalidateConfig, useShippingSettingsQuery } from '@/lib/config-queries'
import { useQueryScope } from '@/lib/use-query-scope'
import {
  patchShippingSettings,
  type LabelFormat,
  type PrintMode,
  type ShippingSettings,
} from '@/lib/shipping-api'
import { useI18n } from '@/lib/i18n'
import { ShippingCarriersTab } from '@/pages/settings/ShippingCarriersTab'
import { ShippingTariffPanel } from '@/pages/settings/ShippingTariffPanel'
import { cn } from '@/lib/utils'
import {
  SettingsDirtyBar,
  SettingsField,
  SettingsPageHeader,
  SettingsPageSkeleton,
  SettingsReadonlyBanner,
  SettingsSection,
  SettingsToast,
  SettingsToggleRow,
  sx,
  useSettingsDirty,
  useSettingsToast,
  useUnsavedGuard,
} from '@/pages/settings/settings-ui'

const MANAGERS = new Set(['OWNER', 'TENANT_ADMIN'])

const LABEL_FORMATS: Array<{ value: LabelFormat; label: string }> = [
  { value: 'A6_THERMAL', label: 'A6 thermique 100×150' },
  { value: 'A4_1', label: 'A4 — 1 / page' },
  { value: 'A4_4', label: 'A4 — 4 / page' },
]

function normalizeSettings(s: ShippingSettings): ShippingSettings {
  return {
    ...s,
    printMode: s.printMode === 'PDF' ? 'PDF' : 'BROWSER',
    showHtVat: s.showHtVat !== false,
    packageOpenDefault: s.packageOpenDefault !== false,
    labelDecimals: s.labelDecimals === 2 ? 2 : 3,
    costDiscrepancyThresholdTnd:
      s.costDiscrepancyThresholdTnd != null && Number.isFinite(s.costDiscrepancyThresholdTnd)
        ? s.costDiscrepancyThresholdTnd
        : 1,
    lotsEnabled: s.lotsEnabled === true,
    lotsCapacityLimited: s.lotsCapacityLimited !== false,
    lotsDefaultCapacity:
      s.lotsDefaultCapacity != null && Number.isFinite(s.lotsDefaultCapacity)
        ? Math.max(1, Math.min(500, s.lotsDefaultCapacity))
        : 30,
    lotsGroupByGovernorate: s.lotsGroupByGovernorate === true,
    lotsAutoPrintOnClose: s.lotsAutoPrintOnClose !== false,
    lotsVerifyRequiredOnPickup: s.lotsVerifyRequiredOnPickup === true,
    lotsAllowManualAttachForAgents: s.lotsAllowManualAttachForAgents === true,
  }
}

export function SettingsShippingPage() {
  const { t } = useI18n()
  const { token, user } = useAuth()
  const queryScope = useQueryScope()
  const shippingQ = useShippingSettingsQuery(token, queryScope)
  const invalidateConfig = useInvalidateConfig()
  const canManage = MANAGERS.has(user?.membershipRole ?? '')
  const dirtyCtx = useSettingsDirty()
  const { toast, showSuccess, showError, dismiss } = useSettingsToast()

  const [searchParams, setSearchParams] = useSearchParams()
  const tab = searchParams.get('tab') === 'transporteurs' ? 'transporteurs' : 'options'
  const [settings, setSettings] = useState<ShippingSettings | null>(null)
  const [baseline, setBaseline] = useState<ShippingSettings | null>(null)
  const [company, setCompany] = useState<TenantCompany | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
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
    if (shippingQ.isError) {
      setLoadError(
        shippingQ.error instanceof Error ? shippingQ.error.message : 'Erreur chargement',
      )
    }
  }, [shippingQ.isError, shippingQ.error])

  const load = useCallback(async () => {
    if (!token) return
    setLoadError(null)
    setSettings(null)
    setBaseline(null)
    try {
      const [res, co] = await Promise.all([
        shippingQ.refetch(),
        fetchCompany(token).catch(() => null),
      ])
      setCompany(co)
      if (res.data) {
        const norm = normalizeSettings(res.data)
        setSettings(norm)
        setBaseline(norm)
      }
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : 'Erreur chargement')
    }
  }, [token, shippingQ])

  useEffect(() => {
    if (!token) return
    void fetchCompany(token)
      .then(setCompany)
      .catch(() => setCompany(null))
  }, [token])

  async function save() {
    if (!token || !settings || !canManage) return
    setSaving(true)
    try {
      const next = normalizeSettings(await patchShippingSettings(token, settings))
      setSettings(next)
      setBaseline(next)
      if (queryScope) invalidateConfig(queryScope)
      showSuccess('Réglages livraison enregistrés')
    } catch (e) {
      showError(e instanceof Error ? e.message : 'Erreur sauvegarde')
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
        skeleton={<SettingsPageSkeleton />}
        errorTitle="Impossible de charger les réglages de livraison."
        errorMessage={loadError ?? undefined}
        retryLabel="Réessayer"
      >
        <SettingsPageSkeleton />
      </AsyncBoundary>
    )
  }

  const senderSummary = companySenderSummary(company)
  const senderReady = company?.senderReady === true

  return (
    <div className={cn(sx.page, 'mx-auto')}>
      {canManage && tab === 'options' ? (
        <SettingsDirtyBar
          dirty={dirty}
          saving={saving}
          onSave={() => void save()}
          onCancel={() => setSettings(baseline)}
        />
      ) : null}
      <SettingsPageHeader
        title={t('settings.nav.shipping')}
        description="Heure de cutoff et options du bordereau."
      />
      {!canManage ? <SettingsReadonlyBanner /> : null}

      <div
        role="tablist"
        aria-label={t('settings.nav.shipping')}
        className="mb-6 flex gap-1 overflow-x-auto border-b border-neutral-200 dark:border-neutral-700"
      >
        {(
          [
            { id: 'options', label: t('settings.shipping.tab.options') },
            { id: 'transporteurs', label: t('settings.shipping.tab.carriers') },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            onClick={() =>
              setSearchParams(
                item.id === 'transporteurs' ? { tab: 'transporteurs' } : {},
                { replace: true },
              )
            }
            className={cn(
              '-mb-px shrink-0 whitespace-nowrap border-b-2 px-3 py-2 text-[13.5px] font-medium transition-colors',
              tab === item.id
                ? 'border-primary text-neutral-900 dark:text-neutral-50'
                : 'border-transparent text-neutral-500 hover:text-neutral-800 dark:text-neutral-400 dark:hover:text-neutral-100',
            )}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === 'transporteurs' ? (
        <ShippingCarriersTab />
      ) : (
      <div className="space-y-5">
        <SettingsSection
          title="Cutoff & format"
          description="Heure d’enlèvement et format d’impression thermique."
        >
          <SettingsField
            label="Heure de cutoff (enlèvement)"
            help={`Commandes prêtes après ${settings.dailyCutoffTime} → enlèvement le lendemain.`}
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
            label="Format bordereau"
            help="Imprimante thermique : choisissez 100×150 mm dans le dialogue d’impression."
          >
            <select
              className={sx.control}
              disabled={!canManage}
              value={settings.labelFormat}
              onChange={(e) =>
                setSettings((s) =>
                  s ? { ...s, labelFormat: e.target.value as LabelFormat } : s,
                )
              }
            >
              {LABEL_FORMATS.map((f) => (
                <option key={f.value} value={f.value}>
                  {f.label}
                </option>
              ))}
            </select>
          </SettingsField>
          <SettingsField
            label="Mode d’impression"
            help="Navigateur : dialogue d’impression (défaut). PDF : génère un fichier via le serveur (gros lots / partage)."
          >
            <select
              className={sx.control}
              disabled={!canManage}
              value={settings.printMode === 'PDF' ? 'PDF' : 'BROWSER'}
              onChange={(e) =>
                setSettings((s) =>
                  s ? { ...s, printMode: e.target.value as PrintMode } : s,
                )
              }
            >
              <option value="BROWSER">Navigateur</option>
              <option value="PDF">PDF</option>
            </select>
          </SettingsField>
        </SettingsSection>

        <SettingsSection
          title="Expéditeur"
          description="Provenance des infos affichées sur le bordereau."
        >
          <div className="rounded-lg border border-neutral-200 bg-neutral-50 px-3.5 py-3 dark:border-neutral-700 dark:bg-neutral-950/60">
            <p className="text-[13px] text-neutral-800 dark:text-neutral-100">
              Expéditeur : {senderSummary}
            </p>
            <Link
              to="/app/settings/entreprise"
              className="mt-1.5 inline-block text-[13px] font-medium text-primary hover:underline"
            >
              Modifier dans Entreprise
            </Link>
          </div>
          {!senderReady ? (
            <div
              role="status"
              className="mt-3 flex gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-[13px] text-amber-950 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100"
            >
              <AlertTriangle className="mt-0.5 size-4 shrink-0" />
              <div>
                Infos Entreprise incomplètes
                {company?.missingSenderFields?.length
                  ? ` (${company.missingSenderFields.join(', ')})`
                  : ''}
                . L’impression des bordereaux est bloquée.{' '}
                <Link to="/app/settings/entreprise" className="font-medium underline">
                  Compléter dans Entreprise
                </Link>
              </div>
            </div>
          ) : null}
        </SettingsSection>

        <SettingsSection
          title="Bordereau — Options"
          description="Affichage HT/TVA, ouverture du colis (défaut) et décimales. La remarque livreur se saisit par commande."
        >
          <SettingsToggleRow
            label="Afficher HT / TVA"
            help="Affiche la ligne T.HT et le taux TVA sur le bordereau."
            checked={settings.showHtVat !== false}
            disabled={!canManage}
            onCheckedChange={(v) =>
              setSettings((s) => (s ? { ...s, showHtVat: v } : s))
            }
          />
          <SettingsField
            label="Ouverture du colis (par défaut)"
            help="Surchargeable par l’agent sur chaque commande."
          >
            <select
              className={sx.control}
              disabled={!canManage}
              value={settings.packageOpenDefault !== false ? 'oui' : 'non'}
              onChange={(e) =>
                setSettings((s) =>
                  s ? { ...s, packageOpenDefault: e.target.value === 'oui' } : s,
                )
              }
            >
              <option value="oui">Oui</option>
              <option value="non">Non</option>
            </select>
          </SettingsField>
          <SettingsField label="Décimales">
            <select
              className={sx.control}
              disabled={!canManage}
              value={settings.labelDecimals === 2 ? 2 : 3}
              onChange={(e) =>
                setSettings((s) =>
                  s ? { ...s, labelDecimals: Number(e.target.value) === 2 ? 2 : 3 } : s,
                )
              }
            >
              <option value={3}>3 (ex. 79.000)</option>
              <option value={2}>2 (ex. 79.00)</option>
            </select>
          </SettingsField>
          <SettingsField
            label={t('settings.shipping.tariff.discrepancyThreshold')}
            help={t('settings.shipping.tariff.discrepancyThresholdHelp')}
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

        <SettingsSection
          title={t('lots.settingsTitle')}
          description={t('lots.settingsHelp')}
        >
          <SettingsToggleRow
            label={t('lots.settingsEnabled')}
            help={t('lots.settingsEnabledHelp')}
            checked={settings.lotsEnabled === true}
            disabled={!canManage}
            onCheckedChange={(v) =>
              setSettings((s) => (s ? { ...s, lotsEnabled: v } : s))
            }
          />
          <SettingsToggleRow
            label={t('lots.settingsCapacityLimited')}
            help={t('lots.settingsCapacityLimitedHelp')}
            checked={settings.lotsCapacityLimited !== false}
            disabled={!canManage || !settings.lotsEnabled}
            onCheckedChange={(v) =>
              setSettings((s) => (s ? { ...s, lotsCapacityLimited: v } : s))
            }
          />
          {settings.lotsCapacityLimited !== false ? (
            <SettingsField label={t('lots.settingsCapacity')} help={t('lots.settingsCapacityHelp')}>
              <input
                className={sx.control}
                disabled={!canManage || !settings.lotsEnabled}
                inputMode="numeric"
                value={String(settings.lotsDefaultCapacity ?? 30)}
                onChange={(e) =>
                  setSettings((s) =>
                    s
                      ? {
                          ...s,
                          lotsDefaultCapacity: Math.max(
                            1,
                            Math.min(500, Number(e.target.value) || 30),
                          ),
                        }
                      : s,
                  )
                }
              />
            </SettingsField>
          ) : null}
          <SettingsToggleRow
            label={t('lots.settingsGroupByGov')}
            help={t('lots.settingsGroupByGovHelp')}
            checked={settings.lotsGroupByGovernorate === true}
            disabled={!canManage || !settings.lotsEnabled}
            onCheckedChange={(v) =>
              setSettings((s) => (s ? { ...s, lotsGroupByGovernorate: v } : s))
            }
          />
          <SettingsToggleRow
            label={t('lots.settingsAutoPrint')}
            help={t('lots.settingsAutoPrintHelp')}
            checked={settings.lotsAutoPrintOnClose !== false}
            disabled={!canManage || !settings.lotsEnabled}
            onCheckedChange={(v) =>
              setSettings((s) => (s ? { ...s, lotsAutoPrintOnClose: v } : s))
            }
          />
          <SettingsToggleRow
            label={t('lots.settingsVerifyRequired')}
            help={t('lots.settingsVerifyRequiredHelp')}
            checked={settings.lotsVerifyRequiredOnPickup === true}
            disabled={!canManage || !settings.lotsEnabled}
            onCheckedChange={(v) =>
              setSettings((s) => (s ? { ...s, lotsVerifyRequiredOnPickup: v } : s))
            }
          />
          <SettingsToggleRow
            label={t('lots.settingsAllowManualAgents')}
            help={t('lots.settingsAllowManualAgentsHelp')}
            checked={settings.lotsAllowManualAttachForAgents === true}
            disabled={!canManage || !settings.lotsEnabled}
            onCheckedChange={(v) =>
              setSettings((s) =>
                s ? { ...s, lotsAllowManualAttachForAgents: v } : s,
              )
            }
          />
        </SettingsSection>

        <ShippingTariffPanel
          scope={{ scopeKey: 'internal' }}
          title={t('settings.shipping.tariff.internalTitle')}
          canManage={canManage}
        />
      </div>
      )}

      {toast ? (
        <SettingsToast message={toast.message} tone={toast.tone} onDismiss={dismiss} />
      ) : null}
    </div>
  )
}
