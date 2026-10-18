import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, MoreHorizontal, Truck } from 'lucide-react'

import { useAuth } from '@/auth/auth-context'
import { Input } from '@/components/ui/input'
import { Dialog } from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  companySenderSummary,
  fetchCompany,
  type TenantCompany,
} from '@/lib/company-api'
import { fetchWarehouses } from '@/lib/inventory-api'
import {
  createCarrierAccount,
  fetchCarrierAccounts,
  fetchCarrierAdapters,
  fetchShippingSettings,
  patchCarrierAccount,
  patchShippingSettings,
  type CarrierAccount,
  type LabelFormat,
  type ShippingSettings,
} from '@/lib/shipping-api'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { LabelPreviewCard } from '@/print/PrintDocuments'
import { buildSampleLabelPayload } from '@/print/sample-label'
import {
  SettingsDirtyBar,
  SettingsField,
  SettingsModalBody,
  SettingsModalContent,
  SettingsModalFooter,
  SettingsModalHeader,
  SettingsPageHeader,
  SettingsPageSkeleton,
  SettingsReadonlyBanner,
  SettingsSection,
  SettingsSoonPill,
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

const EXTERNAL_CARRIERS: Array<{
  key: string
  name: string
  blurb: string
  soon: boolean
}> = [
  {
    key: 'first_delivery',
    name: 'First Delivery',
    blurb: 'Livraison nationale — connexion API à venir',
    soon: true,
  },
  {
    key: 'tunisia_express',
    name: 'Tunisia Express',
    blurb: 'Réseau express Tunisie — connexion API à venir',
    soon: true,
  },
  {
    key: 'aramex',
    name: 'Aramex',
    blurb: 'Livraison internationale et locale — connexion API à venir',
    soon: true,
  },
]

function normalizeSettings(s: ShippingSettings): ShippingSettings {
  return {
    ...s,
    showHtVat: s.showHtVat !== false,
    packageOpenDefault: s.packageOpenDefault !== false,
    labelDecimals: s.labelDecimals === 2 ? 2 : 3,
  }
}

export function SettingsShippingPage() {
  const { t } = useI18n()
  const { token, user } = useAuth()
  const canManage = MANAGERS.has(user?.membershipRole ?? '')
  const dirtyCtx = useSettingsDirty()
  const { toast, showSuccess, showError, dismiss } = useSettingsToast()

  const [settings, setSettings] = useState<ShippingSettings | null>(null)
  const [baseline, setBaseline] = useState<ShippingSettings | null>(null)
  const [company, setCompany] = useState<TenantCompany | null>(null)
  const [accounts, setAccounts] = useState<CarrierAccount[]>([])
  const [adapters, setAdapters] = useState<Array<{ key: string; displayName: string }>>([])
  const [warehouses, setWarehouses] = useState<Array<{ id: string; name: string }>>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [addOpen, setAddOpen] = useState(false)
  const [linkWhId, setLinkWhId] = useState<string | null>(null)

  const dirty = useMemo(() => {
    if (!settings || !baseline) return false
    return JSON.stringify(settings) !== JSON.stringify(baseline)
  }, [settings, baseline])

  useUnsavedGuard(dirty && canManage)
  useEffect(() => {
    dirtyCtx?.setDirty(dirty && canManage)
    return () => dirtyCtx?.setDirty(false)
  }, [dirty, canManage, dirtyCtx])

  async function reloadAccounts() {
    if (!token) return
    const a = await fetchCarrierAccounts(token)
    setAccounts(a.items.filter((x) => x.carrierKey !== 'internal'))
  }

  useEffect(() => {
    if (!token) return
    let cancelled = false
    ;(async () => {
      try {
        setLoading(true)
        const [s, a, ad, wh, co] = await Promise.all([
          fetchShippingSettings(token),
          fetchCarrierAccounts(token),
          fetchCarrierAdapters(token).catch(() => ({ adapters: [] as Array<{ key: string; displayName: string }> })),
          fetchWarehouses(token).catch(() => [] as Array<{ id: string; name: string }>),
          fetchCompany(token).catch(() => null),
        ])
        if (cancelled) return
        const norm = normalizeSettings(s)
        setSettings(norm)
        setBaseline(norm)
        setAccounts(a.items.filter((x) => x.carrierKey !== 'internal'))
        setAdapters(ad.adapters.filter((x) => x.key !== 'internal'))
        setWarehouses(wh.map((w) => ({ id: w.id, name: w.name })))
        setCompany(co)
      } catch (e) {
        if (!cancelled) showError(e instanceof Error ? e.message : 'Erreur chargement')
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token])

  async function save() {
    if (!token || !settings || !canManage) return
    setSaving(true)
    try {
      const next = normalizeSettings(await patchShippingSettings(token, settings))
      setSettings(next)
      setBaseline(next)
      showSuccess('Réglages livraison enregistrés')
    } catch (e) {
      showError(e instanceof Error ? e.message : 'Erreur sauvegarde')
    } finally {
      setSaving(false)
    }
  }

  if (loading || !settings) return <SettingsPageSkeleton />

  const senderSummary = companySenderSummary(company)
  const senderReady = company?.senderReady === true

  return (
    <div className={cn(sx.page, 'mx-auto')}>
      {canManage ? (
        <SettingsDirtyBar
          dirty={dirty}
          saving={saving}
          onSave={() => void save()}
          onCancel={() => setSettings(baseline)}
        />
      ) : null}
      <SettingsPageHeader
        title={t('settings.nav.shipping')}
        description="Cutoff, bordereaux 100×150 mm et comptes transporteurs."
      />
      {!canManage ? <SettingsReadonlyBanner /> : null}

      <div className="space-y-5">
        <SettingsSection
          title="Cutoff & format"
          description="Heure d’enlèvement et format d’impression thermique."
        >
          <SettingsField
            label="Heure de cutoff (enlèvement)"
            help={`Commandes prêtes après ${settings.dailyCutoffTime} → enlèvement le lendemain.`}
          >
            <Input
              type="time"
              className={sx.control}
              disabled={!canManage}
              value={settings.dailyCutoffTime}
              onChange={(e) =>
                setSettings((s) => (s ? { ...s, dailyCutoffTime: e.target.value } : s))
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
        </SettingsSection>

        <SettingsSection
          title="Aperçu bordereau"
          description="Rendu réel 100×150 mm — mise à jour live."
        >
          <LabelPreviewCard
            data={buildSampleLabelPayload({
              labelFormat: settings.labelFormat,
              senderName: company?.tradeName || company?.legalName || null,
              senderPhone: company?.phone ?? null,
              senderAddress: company?.address ?? null,
              senderCity: company?.city ?? null,
              senderGov: company?.governorate ?? null,
              senderMf: company?.taxId ?? null,
              vatRate: company?.vatRate ?? 19,
              showHtVat: settings.showHtVat,
              labelDecimals: settings.labelDecimals,
              packageOpenDefault: settings.packageOpenDefault,
              sampleRemark: 'livraison sauf week-end',
              carrierName: '—',
              storeName: company?.tradeName || company?.legalName || undefined,
            })}
          />
        </SettingsSection>

        <SettingsSection
          title="Comptes transporteurs"
          description="Sans transporteur connecté, After Lead génère les bordereaux."
        >
          {/* Livraison interne — coming soon */}
          <div className="mb-3 flex items-start gap-3 rounded-xl border border-dashed border-neutral-300 bg-neutral-50/80 px-3.5 py-3 opacity-80 dark:border-neutral-600 dark:bg-neutral-950/40">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-neutral-200/80 dark:bg-neutral-800">
              <Truck className="size-5 text-neutral-500" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-[14px] font-semibold text-neutral-800 dark:text-neutral-100">
                  Livraison interne
                </p>
                <SettingsSoonPill />
              </div>
              <p className="mt-1 text-[12px] leading-snug text-neutral-600 dark:text-neutral-400">
                Gérez vos propres livreurs : application mobile, statuts de livraison, encaissement
                COD
              </p>
            </div>
          </div>

          {accounts.length === 0 ? (
            <p className="rounded-lg border border-neutral-200 px-3.5 py-3 text-[13px] text-neutral-600 dark:border-neutral-700 dark:text-neutral-300">
              Aucun transporteur connecté — les bordereaux sont générés par After Lead.
            </p>
          ) : (
            <div className="space-y-3">
              {accounts.map((acc) => (
                <div
                  key={acc.id}
                  className={cn(
                    'flex items-center gap-3 rounded-xl border border-neutral-200 bg-white px-3.5 py-3',
                    'dark:border-neutral-700 dark:bg-neutral-950',
                    !acc.active && 'opacity-60',
                  )}
                >
                  <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-neutral-100 dark:bg-neutral-800">
                    <Truck className="size-5 text-neutral-700 dark:text-neutral-200" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate text-[14px] font-semibold text-neutral-900 dark:text-neutral-50">
                        {acc.name}
                      </p>
                      {acc.isDefault ? (
                        <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200">
                          Par défaut
                        </span>
                      ) : null}
                      <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-[10px] font-medium text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300">
                        {acc.active ? 'Actif' : 'Inactif'}
                      </span>
                    </div>
                    <p className="truncate text-[12px] text-neutral-500 dark:text-neutral-400">
                      {acc.displayName}
                      {acc.warehouseName ? ` · ${acc.warehouseName}` : ''}
                    </p>
                  </div>
                  {canManage ? (
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <button
                          type="button"
                          className={cn(sx.btnSecondary, 'size-8 shrink-0 p-0')}
                          aria-label="Actions"
                        >
                          <MoreHorizontal className="size-4" />
                        </button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="min-w-[11rem]">
                        {!acc.isDefault ? (
                          <DropdownMenuItem
                            onSelect={() => {
                              void patchCarrierAccount(token!, acc.id, { isDefault: true })
                                .then(() => reloadAccounts())
                                .then(() => showSuccess('Transporteur par défaut mis à jour'))
                                .catch((e) =>
                                  showError(e instanceof Error ? e.message : 'Erreur'),
                                )
                            }}
                          >
                            Définir par défaut
                          </DropdownMenuItem>
                        ) : null}
                        <DropdownMenuItem
                          onSelect={() => {
                            void patchCarrierAccount(token!, acc.id, {
                              active: !acc.active,
                            })
                              .then(() => reloadAccounts())
                              .then(() =>
                                showSuccess(acc.active ? 'Compte désactivé' : 'Compte activé'),
                              )
                              .catch((e) =>
                                showError(e instanceof Error ? e.message : 'Erreur'),
                              )
                          }}
                        >
                          {acc.active ? 'Désactiver' : 'Activer'}
                        </DropdownMenuItem>
                        {warehouses.length > 0 ? (
                          <>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem onSelect={() => setLinkWhId(acc.id)}>
                              Lier à un entrepôt…
                            </DropdownMenuItem>
                          </>
                        ) : null}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  ) : null}
                </div>
              ))}
            </div>
          )}

          {canManage ? (
            <button
              type="button"
              className={cn(sx.btnSecondary, 'mt-4')}
              onClick={() => setAddOpen(true)}
            >
              Ajouter un transporteur
            </button>
          ) : null}
        </SettingsSection>
      </div>

      {toast ? (
        <SettingsToast message={toast.message} tone={toast.tone} onDismiss={dismiss} />
      ) : null}

      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <SettingsModalContent size="md">
          <SettingsModalHeader
            icon={<Truck className="size-5" />}
            title="Ajouter un transporteur"
            description="Sans compte connecté, After Lead génère les bordereaux. Les partenaires ci-dessous arrivent bientôt."
          />
          <SettingsModalBody className="space-y-2.5">
            {EXTERNAL_CARRIERS.map((c) => (
              <div
                key={c.key}
                className={cn(
                  'flex items-start gap-3 rounded-xl border px-3.5 py-3',
                  c.soon
                    ? 'border-dashed border-neutral-300 bg-neutral-50/80 opacity-90 dark:border-neutral-600 dark:bg-neutral-950/40'
                    : 'border-neutral-200 bg-white dark:border-neutral-700 dark:bg-neutral-950',
                )}
              >
                <div
                  className={cn(
                    'flex size-10 shrink-0 items-center justify-center rounded-lg',
                    c.soon
                      ? 'bg-neutral-200/80 dark:bg-neutral-800'
                      : 'bg-neutral-100 dark:bg-neutral-800',
                  )}
                >
                  <Truck
                    className={cn(
                      'size-5',
                      c.soon
                        ? 'text-neutral-500'
                        : 'text-neutral-700 dark:text-neutral-200',
                    )}
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-[14px] font-semibold text-neutral-900 dark:text-neutral-50">
                      {c.name}
                    </p>
                    {c.soon ? <SettingsSoonPill /> : null}
                  </div>
                  <p className="mt-1 text-[12px] leading-snug text-neutral-600 dark:text-neutral-400">
                    {c.blurb}
                  </p>
                </div>
                {!c.soon ? (
                  <button
                    type="button"
                    className={cn(sx.btnPrimary, 'shrink-0 self-center')}
                    onClick={() => {
                      void createCarrierAccount(token!, {
                        carrierKey: c.key,
                        name: c.name,
                        isDefault: false,
                      })
                        .then(() => reloadAccounts())
                        .then(() => {
                          setAddOpen(false)
                          showSuccess('Transporteur ajouté')
                        })
                        .catch((e) => showError(e instanceof Error ? e.message : 'Erreur'))
                    }}
                  >
                    Ajouter
                  </button>
                ) : null}
              </div>
            ))}
            {adapters
              .filter((a) => !EXTERNAL_CARRIERS.some((e) => e.key === a.key))
              .map((a) => (
                <div
                  key={a.key}
                  className="flex items-start gap-3 rounded-xl border border-dashed border-neutral-300 bg-neutral-50/80 px-3.5 py-3 opacity-90 dark:border-neutral-600 dark:bg-neutral-950/40"
                >
                  <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-neutral-200/80 dark:bg-neutral-800">
                    <Truck className="size-5 text-neutral-500" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-[14px] font-semibold text-neutral-800 dark:text-neutral-100">
                        {a.displayName}
                      </p>
                      <SettingsSoonPill />
                    </div>
                    <p className="mt-1 text-[12px] leading-snug text-neutral-600 dark:text-neutral-400">
                      Connexion API à venir
                    </p>
                  </div>
                </div>
              ))}
          </SettingsModalBody>
          <SettingsModalFooter>
            <button type="button" className={sx.btnSecondary} onClick={() => setAddOpen(false)}>
              Fermer
            </button>
          </SettingsModalFooter>
        </SettingsModalContent>
      </Dialog>

      <Dialog open={Boolean(linkWhId)} onOpenChange={(o) => !o && setLinkWhId(null)}>
        <SettingsModalContent size="sm">
          <SettingsModalHeader
            title="Lier à un entrepôt"
            description="Optionnel — compte dédié à un entrepôt."
          />
          <SettingsModalBody>
            <SettingsField label="Entrepôt">
              <select
                className={sx.control}
                defaultValue=""
                onChange={(e) => {
                  const wh = e.target.value || null
                  if (!linkWhId || !token) return
                  void patchCarrierAccount(token, linkWhId, { warehouseId: wh })
                    .then(() => reloadAccounts())
                    .then(() => {
                      setLinkWhId(null)
                      showSuccess(wh ? 'Entrepôt lié' : 'Lien entrepôt retiré')
                    })
                    .catch((err) => showError(err instanceof Error ? err.message : 'Erreur'))
                }}
              >
                <option value="">Aucun (tous entrepôts)</option>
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
              Fermer
            </button>
          </SettingsModalFooter>
        </SettingsModalContent>
      </Dialog>
    </div>
  )
}
