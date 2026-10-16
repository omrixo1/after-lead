import { useEffect, useMemo, useState } from 'react'

import { useAuth } from '@/auth/auth-context'
import { fetchWarehouses } from '@/lib/inventory-api'
import {
  createCarrierAccount,
  ensureInternalCarrier,
  fetchCarrierAccounts,
  fetchCarrierAdapters,
  fetchShippingSettings,
  patchCarrierAccount,
  patchShippingSettings,
  type CarrierAccount,
  type LabelFormat,
  type ShippingMode,
  type ShippingSettings,
} from '@/lib/shipping-api'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import {
  SettingsDirtyBar,
  SettingsField,
  SettingsPageHeader,
  SettingsPageSkeleton,
  SettingsReadonlyBanner,
  SettingsSection,
  SettingsToast,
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

export function SettingsShippingPage() {
  const { t } = useI18n()
  const { token, user } = useAuth()
  const canManage = MANAGERS.has(user?.membershipRole ?? '')
  const dirtyCtx = useSettingsDirty()
  const { toast, showSuccess, showError, dismiss } = useSettingsToast()

  const [settings, setSettings] = useState<ShippingSettings | null>(null)
  const [baseline, setBaseline] = useState<ShippingSettings | null>(null)
  const [accounts, setAccounts] = useState<CarrierAccount[]>([])
  const [adapters, setAdapters] = useState<Array<{ key: string; displayName: string }>>([])
  const [warehouses, setWarehouses] = useState<Array<{ id: string; name: string }>>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [newName, setNewName] = useState('Livraison interne')
  const [newKey, setNewKey] = useState('internal')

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
    if (!token) return
    let cancelled = false
    ;(async () => {
      try {
        setLoading(true)
        const [s, a, ad, wh] = await Promise.all([
          fetchShippingSettings(token),
          fetchCarrierAccounts(token),
          fetchCarrierAdapters(token),
          fetchWarehouses(token).catch(() => [] as Array<{ id: string; name: string }>),
        ])
        if (cancelled) return
        setSettings(s)
        setBaseline(s)
        setAccounts(a.items)
        setAdapters(ad.adapters)
        setWarehouses(wh.map((w) => ({ id: w.id, name: w.name })))
      } catch (e) {
        if (!cancelled) showError(e instanceof Error ? e.message : 'Erreur chargement')
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [token])

  async function save() {
    if (!token || !settings || !canManage) return
    setSaving(true)
    try {
      const next = await patchShippingSettings(token, settings)
      setSettings(next)
      setBaseline(next)
      showSuccess('Réglages livraison enregistrés')
    } catch (e) {
      showError(e instanceof Error ? e.message : 'Erreur sauvegarde')
    } finally {
      setSaving(false)
    }
  }

  async function addAccount() {
    if (!token || !canManage) return
    try {
      const acc = await createCarrierAccount(token, {
        carrierKey: newKey,
        name: newName,
        isDefault: accounts.length === 0,
      })
      setAccounts((prev) => [...prev, acc])
      showSuccess('Compte transporteur ajouté')
    } catch (e) {
      showError(e instanceof Error ? e.message : 'Erreur')
    }
  }

  async function ensureInternal() {
    if (!token || !canManage) return
    try {
      await ensureInternalCarrier(token)
      const a = await fetchCarrierAccounts(token)
      setAccounts(a.items)
      showSuccess('Livraison interne prête')
    } catch (e) {
      showError(e instanceof Error ? e.message : 'Erreur')
    }
  }

  if (loading || !settings) return <SettingsPageSkeleton />

  return (
    <div className="mx-auto max-w-3xl space-y-6 pb-24">
      <SettingsPageHeader
        title={t('settings.nav.shipping')}
        description="Comptes transporteurs, mode Simple / Entrepôt, cutoff et format des bordereaux."
      />
      {!canManage ? <SettingsReadonlyBanner /> : null}

      <SettingsSection title="Mode d’expédition">
        <div className="flex flex-wrap gap-2">
          {(['SIMPLE', 'WAREHOUSE'] as ShippingMode[]).map((mode) => (
            <button
              key={mode}
              type="button"
              disabled={!canManage}
              onClick={() => setSettings((s) => (s ? { ...s, mode } : s))}
              className={cn(
                'rounded-lg border px-3 py-2 text-[13px] font-medium transition-colors',
                settings.mode === mode
                  ? 'border-neutral-900 bg-neutral-900 text-white dark:border-white dark:bg-white dark:text-neutral-900'
                  : 'border-neutral-200 bg-white text-neutral-700 dark:border-white/10 dark:bg-transparent',
              )}
            >
              {mode === 'SIMPLE' ? 'Simple' : 'Entrepôt'}
            </button>
          ))}
        </div>
        <p className={cn('mt-2 text-[12px]', sx.muted)}>
          {settings.mode === 'SIMPLE'
            ? 'Prêt à expédier → sync livreur → manifeste → expédié.'
            : 'Mode Entrepôt (picking / emballage) — Phase 3.'}
        </p>
      </SettingsSection>

      <SettingsSection title="Cutoff & bordereaux">
        <SettingsField label="Heure de cutoff (enlèvement)">
          <input
            type="time"
            className={sx.input}
            disabled={!canManage}
            value={settings.dailyCutoffTime}
            onChange={(e) =>
              setSettings((s) => (s ? { ...s, dailyCutoffTime: e.target.value } : s))
            }
          />
          <p className={cn('mt-1 text-[12px]', sx.muted)}>
            Commandes prêtes après {settings.dailyCutoffTime} → enlèvement le lendemain.
          </p>
        </SettingsField>
        <SettingsField label="Format bordereau">
          <select
            className={sx.input}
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
      </SettingsSection>

      <SettingsSection title="Expéditeur (bordereaux internes)">
        <div className="grid gap-3 sm:grid-cols-2">
          {(
            [
              ['senderName', 'Nom'],
              ['senderPhone', 'Téléphone'],
              ['senderAddress', 'Adresse'],
              ['senderCity', 'Ville'],
              ['senderGov', 'Gouvernorat'],
            ] as const
          ).map(([key, label]) => (
            <SettingsField key={key} label={label}>
              <input
                className={sx.input}
                disabled={!canManage}
                value={settings[key] ?? ''}
                onChange={(e) =>
                  setSettings((s) => (s ? { ...s, [key]: e.target.value || null } : s))
                }
              />
            </SettingsField>
          ))}
        </div>
      </SettingsSection>

      <SettingsSection title="Comptes transporteurs">
        <div className="mb-3 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={!canManage}
            onClick={() => void ensureInternal()}
            className={sx.btnSecondary}
          >
            Activer Livraison interne
          </button>
        </div>
        <ul className="divide-y divide-neutral-200 rounded-lg border border-neutral-200 dark:divide-white/10 dark:border-white/10">
          {accounts.length === 0 ? (
            <li className={cn('px-3 py-4 text-[13px]', sx.muted)}>Aucun compte — activez Livraison interne.</li>
          ) : (
            accounts.map((acc) => (
              <li key={acc.id} className="flex flex-wrap items-center gap-2 px-3 py-2.5 text-[13px]">
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-neutral-900 dark:text-neutral-50">
                    {acc.name}
                    {acc.isDefault ? (
                      <span className="ms-2 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">
                        Défaut
                      </span>
                    ) : null}
                  </p>
                  <p className={sx.muted}>
                    {acc.displayName}
                    {acc.warehouseName ? ` · ${acc.warehouseName}` : ''}
                  </p>
                </div>
                {canManage && !acc.isDefault ? (
                  <button
                    type="button"
                    className={sx.btnSecondary}
                    onClick={() =>
                      void patchCarrierAccount(token!, acc.id, { isDefault: true }).then(async () => {
                        const a = await fetchCarrierAccounts(token!)
                        setAccounts(a.items)
                        showSuccess('Transporteur par défaut mis à jour')
                      })
                    }
                  >
                    Définir par défaut
                  </button>
                ) : null}
              </li>
            ))
          )}
        </ul>

        {canManage ? (
          <div className="mt-4 flex flex-wrap items-end gap-2">
            <SettingsField label="Adaptateur">
              <select
                className={sx.input}
                value={newKey}
                onChange={(e) => {
                  setNewKey(e.target.value)
                  const ad = adapters.find((a) => a.key === e.target.value)
                  if (ad) setNewName(ad.displayName)
                }}
              >
                {(adapters.length ? adapters : [{ key: 'internal', displayName: 'Livraison interne' }]).map(
                  (a) => (
                    <option key={a.key} value={a.key}>
                      {a.displayName}
                    </option>
                  ),
                )}
              </select>
            </SettingsField>
            <SettingsField label="Nom du compte">
              <input className={sx.input} value={newName} onChange={(e) => setNewName(e.target.value)} />
            </SettingsField>
            <button type="button" className={sx.btnPrimary} onClick={() => void addAccount()}>
              Ajouter
            </button>
          </div>
        ) : null}

        {warehouses.length > 0 ? (
          <p className={cn('mt-3 text-[12px]', sx.muted)}>
            Un compte peut être lié à un entrepôt (optionnel) — à configurer plus tard par compte.
          </p>
        ) : null}
      </SettingsSection>

      <SettingsSection title="Transporteur par défaut">
        <SettingsField label="Compte">
          <select
            className={sx.input}
            disabled={!canManage}
            value={settings.defaultCarrierAccountId ?? ''}
            onChange={(e) =>
              setSettings((s) =>
                s
                  ? { ...s, defaultCarrierAccountId: e.target.value || null }
                  : s,
              )
            }
          >
            <option value="">—</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </SettingsField>
      </SettingsSection>

      {canManage ? (
        <SettingsDirtyBar
          dirty={dirty}
          saving={saving}
          onSave={() => void save()}
          onCancel={() => setSettings(baseline)}
        />
      ) : null}
      <SettingsToast toast={toast} onDismiss={dismiss} />
    </div>
  )
}
