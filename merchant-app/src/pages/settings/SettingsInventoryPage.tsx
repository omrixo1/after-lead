import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { ArrowLeftRight, ArrowRight, Check, Loader2, ShoppingBag } from 'lucide-react'

import { Link } from 'react-router-dom'

import { canManageApps } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import { AfterLeadLogo } from '@/components/layout/after-lead-logo'
import { Dialog } from '@/components/ui/dialog'
import {
  fetchInventorySettings,
  patchInventorySettings,
  switchStockSource,
  type InventorySettings,
  type WarehouseSelectionMode,
} from '@/lib/inventory-api'
import { fetchOrderSources } from '@/lib/orders-api'
import { cn } from '@/lib/utils'
import {
  SettingsChoiceCard,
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
import { useI18n } from '@/lib/i18n'
import { WMS_HOME_PATH } from '@/lib/wms-features'
import { NamingRuleInline } from '@/pages/wms/structure/NamingRuleEditor'
import { appDateLocale } from '@/lib/date-format'

type Draft = {
  allowConfirmUnmapped: boolean
  lowStockNotify: boolean
  defaultReorderPoint: number
  qcAlertHours: number
  channelInventoryLocationId: string | null
  warehouseSelectionMode: WarehouseSelectionMode
  wmsEnabled: boolean
  wmsPackVerify: boolean
  wmsWavePicking: boolean
  wmsIssueRule: 'FIFO' | 'FEFO'
}

function toDraft(s: InventorySettings): Draft {
  return {
    allowConfirmUnmapped: s.allowConfirmUnmapped,
    lowStockNotify: s.lowStockNotify,
    defaultReorderPoint: s.defaultReorderPoint ?? 0,
    qcAlertHours: s.qcAlertHours ?? 48,
    channelInventoryLocationId: s.channelInventoryLocationId,
    warehouseSelectionMode: s.warehouseSelectionMode ?? 'DEFAULT',
    wmsEnabled: s.wmsEnabled === true,
    wmsPackVerify: s.wmsPackVerify === true,
    wmsWavePicking: s.wmsWavePicking === true,
    wmsIssueRule: s.wmsIssueRule === 'FEFO' ? 'FEFO' : 'FIFO',
  }
}

function draftsEqual(a: Draft, b: Draft) {
  return (
    a.allowConfirmUnmapped === b.allowConfirmUnmapped &&
    a.lowStockNotify === b.lowStockNotify &&
    a.defaultReorderPoint === b.defaultReorderPoint &&
    a.qcAlertHours === b.qcAlertHours &&
    a.channelInventoryLocationId === b.channelInventoryLocationId &&
    a.warehouseSelectionMode === b.warehouseSelectionMode &&
    a.wmsEnabled === b.wmsEnabled &&
    a.wmsPackVerify === b.wmsPackVerify &&
    a.wmsWavePicking === b.wmsWavePicking &&
    a.wmsIssueRule === b.wmsIssueRule
  )
}

export function SettingsInventoryPage() {
  const { token, user } = useAuth()
  const { t } = useI18n()
  const canManage = canManageApps(user)
  const dirtyCtx = useSettingsDirty()
  const { toast, showSuccess, showError, dismiss } = useSettingsToast()

  const [settings, setSettings] = useState<InventorySettings | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [baseline, setBaseline] = useState<Draft | null>(null)
  const [connections, setConnections] = useState<
    Array<{ id: string; name: string; provider: string; externalAccountId?: string }>
  >([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [switchOpen, setSwitchOpen] = useState(false)
  const [pendingMode, setPendingMode] = useState<'AFTER_LEAD' | 'CHANNEL' | null>(null)
  const [masterId, setMasterId] = useState('')
  const [afterLeadSeed, setAfterLeadSeed] = useState<'copy' | 'zero'>('copy')

  const dirty = Boolean(draft && baseline && !draftsEqual(draft, baseline))
  useUnsavedGuard(dirty)

  useEffect(() => {
    dirtyCtx?.setDirty(dirty)
    return () => dirtyCtx?.setDirty(false)
  }, [dirty, dirtyCtx])

  async function reload() {
    if (!token) return
    setLoading(true)
    setError(null)
    try {
      const [s, sources] = await Promise.all([
        fetchInventorySettings(token),
        fetchOrderSources(token).catch(() => ({
          connections: [] as Array<{
            id: string
            name: string
            provider: string
            externalAccountId?: string
          }>,
        })),
      ])
      setSettings(s)
      const d = toDraft(s)
      setDraft(d)
      setBaseline(d)
      const eligible = (sources.connections ?? [])
        .filter((c) => c.provider === 'shopify' || c.provider === 'woocommerce')
        .map((c) => ({
          id: c.id,
          name: c.name,
          provider: c.provider,
          externalAccountId: c.externalAccountId,
        }))
      setConnections(eligible)
      if (!masterId && (s.masterConnectionId || eligible[0]?.id)) {
        setMasterId(s.masterConnectionId || eligible[0]!.id)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void reload()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token])

  function patchDraft(partial: Partial<Draft>) {
    if (!canManage) return
    setDraft((prev) => (prev ? { ...prev, ...partial } : prev))
  }

  async function save() {
    if (!token || !draft || !canManage) return
    setSaving(true)
    setError(null)
    try {
      const s = await patchInventorySettings(token, {
        allowConfirmUnmapped: draft.allowConfirmUnmapped,
        lowStockNotify: draft.lowStockNotify,
        defaultReorderPoint: Math.max(0, Math.floor(draft.defaultReorderPoint || 0)),
        qcAlertHours: Math.min(720, Math.max(1, Math.floor(draft.qcAlertHours || 48))),
        channelInventoryLocationId: draft.channelInventoryLocationId,
        warehouseSelectionMode: draft.warehouseSelectionMode,
        wmsEnabled: draft.wmsEnabled,
        wmsPackVerify: draft.wmsPackVerify,
        wmsWavePicking: draft.wmsWavePicking,
        wmsIssueRule: draft.wmsIssueRule,
      })
      setSettings(s)
      const next = toDraft(s)
      setDraft(next)
      setBaseline(next)
      showSuccess('Réglages inventaire enregistrés')
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erreur'
      setError(msg)
      showError(msg)
    } finally {
      setSaving(false)
    }
  }

  function cancel() {
    if (baseline) setDraft({ ...baseline })
    setError(null)
  }

  function requestSwitch(mode: 'AFTER_LEAD' | 'CHANNEL') {
    if (!canManage || !settings) return
    if (mode === settings.stockSourceMode && mode === 'AFTER_LEAD') return
    if (mode === 'CHANNEL' && settings.stockSourceMode === 'CHANNEL') {
      // Changement de boutique maître uniquement
      setPendingMode('CHANNEL')
      setSwitchOpen(true)
      return
    }
    setPendingMode(mode)
    setSwitchOpen(true)
  }

  async function confirmSwitch() {
    if (!token || !pendingMode) return
    setSaving(true)
    setError(null)
    try {
      const res = await switchStockSource(token, {
        toMode: pendingMode,
        masterConnectionId: pendingMode === 'CHANNEL' ? masterId : undefined,
        afterLeadSeed: pendingMode === 'AFTER_LEAD' ? afterLeadSeed : undefined,
      })
      setSettings(res.settings)
      const d = toDraft(res.settings)
      setDraft(d)
      setBaseline(d)
      setSwitchOpen(false)
      setPendingMode(null)
      if (res.reservedWarnings?.length) {
        showSuccess(
          `Source basculée — ${res.reservedWarnings.length} variante(s) avec réservé > stock`,
        )
      } else {
        showSuccess('Source du stock mise à jour')
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Échec bascule'
      setError(msg)
      showError(msg)
    } finally {
      setSaving(false)
    }
  }

  const storeName = useMemo(() => {
    return (
      connections.find((c) => c.id === (masterId || settings?.masterConnectionId))?.name ??
      settings?.masterConnection?.name ??
      'la boutique'
    )
  }, [connections, masterId, settings])

  const modeSummary = useMemo(() => {
    if (!settings) return null
    const modeLabel = settings.stockSourceMode === 'CHANNEL' ? `${storeName}` : 'After Lead'
    if (!settings.lastSourceSwitchAt) {
      return `Actuellement : ${modeLabel}`
    }
    const since = new Date(settings.lastSourceSwitchAt).toLocaleDateString(appDateLocale('fr'), {
      day: 'numeric',
      month: 'short',
    })
    const by =
      settings.lastSourceSwitchByUserId && user?.id === settings.lastSourceSwitchByUserId
        ? user.fullName || user.email || 'vous'
        : settings.lastSourceSwitchByUserId
          ? `utilisateur`
          : null
    return `Actuellement : ${modeLabel} · depuis le ${since}${by ? ` par ${by}` : ''}`
  }, [settings, storeName, user])

  if (loading || !settings || !draft) {
    return <SettingsPageSkeleton variant="inventory" />
  }

  return (
    <>
      {canManage ? (
        <SettingsDirtyBar
          dirty={dirty}
          saving={saving}
          onCancel={cancel}
          onSave={() => void save()}
          error={error}
        />
      ) : null}
      <div className={sx.page}>
        <SettingsPageHeader
          title="Inventaire"
          description="Choisissez la source de vérité du stock pour cet espace."
        />

        {!canManage ? <SettingsReadonlyBanner /> : null}

        <div className="space-y-5">
        <SettingsSection
          title="Source du stock"
          description="After Lead gère le stock en local, ou une boutique connectée devient le maître."
        >
          <div className="grid auto-rows-fr gap-3 sm:grid-cols-2">
            <SourceCard
              selected={settings.stockSourceMode === 'AFTER_LEAD'}
              disabled={!canManage || saving}
              recommended
              icon={<AfterLeadLogo markOnly className="h-5 w-auto" />}
              title="After Lead"
              description="Stock géré ici : réceptions, ajustements, réservation à la confirmation. Les quantités de la boutique sont ignorées."
              onSelect={() => requestSwitch('AFTER_LEAD')}
            />
            <SourceCard
              selected={settings.stockSourceMode === 'CHANNEL'}
              disabled={!canManage || saving || !connections.length}
              icon={<ShoppingBag className="size-5 text-[#96bf48]" strokeWidth={1.75} />}
              title="Boutique"
              description="Une boutique connectée est maître. After Lead miroir le stock via webhooks et sync catalogue."
              onSelect={() => requestSwitch('CHANNEL')}
            >
              {settings.stockSourceMode === 'CHANNEL' ? (
                <div
                  className="mt-auto space-y-2.5 border-t border-neutral-200 pt-3 dark:border-neutral-700"
                  onClick={(e) => e.stopPropagation()}
                  onKeyDown={(e) => e.stopPropagation()}
                >
                  <label className="block">
                    <span className={sx.label}>Boutique maître</span>
                    <select
                      className={cn(sx.control, 'mt-1.5')}
                      disabled={!canManage}
                      value={settings.masterConnectionId ?? masterId}
                      onChange={(e) => {
                        setMasterId(e.target.value)
                        if (canManage && e.target.value !== settings.masterConnectionId) {
                          requestSwitch('CHANNEL')
                        }
                      }}
                    >
                      {connections.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                          {c.externalAccountId ? ` · ${c.externalAccountId}` : ''}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block">
                    <span className={sx.label}>Emplacement</span>
                    <select
                      className={cn(sx.control, 'mt-1.5')}
                      disabled={!canManage}
                      value={draft.channelInventoryLocationId ?? ''}
                      onChange={(e) =>
                        patchDraft({
                          channelInventoryLocationId: e.target.value || null,
                        })
                      }
                    >
                      <option value="">Toutes les locations</option>
                      {draft.channelInventoryLocationId ? (
                        <option value={draft.channelInventoryLocationId}>
                          Location {draft.channelInventoryLocationId}
                        </option>
                      ) : null}
                    </select>
                    <p className={sx.help}>Somme des locations actives, ou une location précise.</p>
                  </label>
                </div>
              ) : null}
            </SourceCard>
          </div>

          {modeSummary ? (
            <p className="mt-3 text-[13px] text-neutral-600 dark:text-neutral-300">{modeSummary}</p>
          ) : null}

          {settings.stockMutationsLocked ? (
            <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-[12.5px] text-amber-800 dark:bg-amber-500/10 dark:text-amber-200">
              {settings.stockMutationsLockReason ??
                'Stock géré par la boutique : les réceptions et ajustements manuels sont désactivés dans After Lead. Modifiez les quantités dans la boutique maître, elles seront recopiées ici.'}
            </p>
          ) : null}

          <div className="mt-3">
            <Link
              to="/app/products/stock-sync"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3.5 text-[13px] font-medium text-neutral-800 hover:bg-neutral-100 dark:border-neutral-600 dark:bg-neutral-900 dark:text-neutral-100 dark:hover:bg-neutral-800"
            >
              Régler l’envoi par boutique → Produits → Synchronisation du stock
              <ArrowRight className="size-4" />
            </Link>
          </div>
        </SettingsSection>

        <SettingsSection
          title="Entrepôt (WMS)"
          description="Réception → Rangement → Préparation → Colisage → Lot → Expédition. Emplacements uniquement en mode stock After Lead."
        >
          {!draft.wmsEnabled ? (
            <div className="mb-3 rounded-xl border border-amber-200 bg-amber-50 p-4 dark:border-amber-900/50 dark:bg-amber-950/30">
              <p className="text-[14px] font-semibold text-amber-950 dark:text-amber-50">
                Enable WMS
              </p>
              <p className="mt-1 text-[13px] text-amber-900/80 dark:text-amber-100/80">
                Turn on warehouse locations to unlock the Warehouse sidebar (live map, layout
                designer, putaway, picking, packing). Requires After Lead stock mode — not available
                while stock is driven by a sales channel.
              </p>
              <button
                type="button"
                disabled={!canManage || settings.stockSourceMode === 'CHANNEL' || saving}
                className="mt-3 inline-flex h-9 items-center rounded-lg bg-[var(--brand-accent,#f05a28)] px-3.5 text-[13px] font-semibold text-white disabled:opacity-50"
                onClick={() => patchDraft({ wmsEnabled: true })}
              >
                Enable WMS
              </button>
              {settings.stockSourceMode === 'CHANNEL' ? (
                <p className="mt-2 text-[12px] text-amber-800 dark:text-amber-200">
                  Switch stock source to After Lead first (section above), then enable WMS.
                </p>
              ) : null}
            </div>
          ) : null}
          <SettingsToggleRow
            label="Activer les emplacements (WMS)"
            help="Zones et casiers par entrepôt. Désactivé : tout le stock reste sur STOCK-GENERAL. Path: Settings → Inventory → Entrepôt (WMS)."
            checked={draft.wmsEnabled}
            disabled={!canManage || settings.stockSourceMode === 'CHANNEL'}
            onCheckedChange={(v) => patchDraft({ wmsEnabled: v })}
          />
          <SettingsToggleRow
            label="Vérifier les articles au colisage"
            help="Phase 3 — scan de chaque produit avant validation du colis."
            checked={draft.wmsPackVerify}
            disabled={!canManage || !draft.wmsEnabled}
            onCheckedChange={(v) => patchDraft({ wmsPackVerify: v })}
          />
          <SettingsToggleRow
            label="Vagues de préparation"
            help="Phase 2 — regrouper N commandes en une vague de picking."
            checked={draft.wmsWavePicking}
            disabled={!canManage || !draft.wmsEnabled}
            onCheckedChange={(v) => patchDraft({ wmsWavePicking: v })}
          />
          <SettingsField label="Règle de sortie">
            <select
              className={sx.control}
              disabled={!canManage || !draft.wmsEnabled}
              value={draft.wmsIssueRule}
              onChange={(e) =>
                patchDraft({ wmsIssueRule: e.target.value === 'FEFO' ? 'FIFO' : 'FIFO' })
              }
            >
              <option value="FIFO">FIFO (premier entré, premier sorti)</option>
              <option value="FEFO" disabled>
                FEFO (Phase 5 — bientôt)
              </option>
            </select>
          </SettingsField>
          <Link
            to={draft.wmsEnabled ? WMS_HOME_PATH : '/app/products/locations'}
            className="mt-2 inline-flex h-9 items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3.5 text-[13px] font-medium text-neutral-800 hover:bg-neutral-100 dark:border-neutral-600 dark:bg-neutral-900 dark:text-neutral-100 dark:hover:bg-neutral-800"
          >
            {draft.wmsEnabled ? t('wms.structure.settings.open') : t('wms.structure.settings.openWarehouses')}
            <ArrowRight className="size-4 rtl:-scale-x-100" />
          </Link>
        </SettingsSection>

        {baseline?.wmsEnabled ? (
          <SettingsSection
            title={t('wms.structure.rule.title')}
            description={t('wms.structure.settings.ruleDescription')}
          >
            <NamingRuleInline canEdit={canManage} />
          </SettingsSection>
        ) : null}

        <SettingsSection
          title="Choix de l’entrepôt"
          description="Règle utilisée à la confirmation / gate stock (une commande = un entrepôt)."
        >
          <SettingsField label="Règle">
            <select
              className={sx.control}
              disabled={!canManage}
              value={draft.warehouseSelectionMode}
              onChange={(e) =>
                patchDraft({
                  warehouseSelectionMode: e.target.value as WarehouseSelectionMode,
                })
              }
            >
              <option value="DEFAULT">Entrepôt par défaut</option>
              <option value="PRIORITY">Par priorité (premier qui peut tout servir)</option>
              <option value="PROXIMITY">Par proximité (gouvernorat puis priorité)</option>
            </select>
          </SettingsField>
          <div className="flex items-center justify-between gap-3 rounded-lg border border-dashed border-neutral-200 px-3 py-2.5 dark:border-neutral-600">
            <div className="min-w-0">
              <div className={sx.label}>Autoriser l’expédition fractionnée</div>
              <p className={sx.help}>Plusieurs entrepôts pour une même commande.</p>
            </div>
            <SettingsSoonPill />
          </div>
        </SettingsSection>

        <SettingsSection
          title="Règles de stock"
          description="Ce que chaque étape fait au stock (réserve, sortie, retour, contrôle qualité) se règle maintenant dans le workflow des commandes."
        >
          <Link
            to="/app/settings/workflow/regles-stock"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3.5 text-[13px] font-medium text-neutral-800 hover:bg-neutral-100 dark:border-neutral-600 dark:bg-neutral-900 dark:text-neutral-100 dark:hover:bg-neutral-800"
          >
            Ouvrir les règles de stock
            <ArrowRight className="size-4" />
          </Link>
        </SettingsSection>

        <SettingsSection
          title="Options"
          description="Comportement de confirmation et alertes stock."
        >
          <SettingsToggleRow
            label="Confirmer avec produits non liés"
            help="Autorise la confirmation si des lignes ne sont pas mappées au catalogue."
            checked={draft.allowConfirmUnmapped}
            disabled={!canManage}
            onCheckedChange={(v) => patchDraft({ allowConfirmUnmapped: v })}
          />
          <SettingsToggleRow
            label="Notification stock bas"
            help="Alerte in-app lorsque le stock passe sous le seuil."
            checked={draft.lowStockNotify}
            disabled={!canManage}
            onCheckedChange={(v) => patchDraft({ lowStockNotify: v })}
          />
          <div className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div className="min-w-0">
              <p className="text-[13.5px] font-medium text-neutral-800 dark:text-neutral-100">
                Seuil de stock bas par défaut
              </p>
              <p className="mt-0.5 text-[12.5px] text-neutral-500 dark:text-neutral-400">
                Quand le stock disponible passe sous ce seuil, le produit est signalé bas.
                0 désactive le signal. Chaque produit ou variante peut avoir son propre seuil
                dans l’Inventaire.
              </p>
            </div>
            <span className="relative block w-[150px] shrink-0">
              <input
                type="number"
                min={0}
                aria-label="Seuil de stock bas par défaut"
                disabled={!canManage}
                value={draft.defaultReorderPoint}
                onChange={(e) =>
                  patchDraft({ defaultReorderPoint: Math.max(0, Math.floor(Number(e.target.value) || 0)) })
                }
                className={cn(sx.control, 'pe-14')}
              />
              <span className="pointer-events-none absolute inset-y-0 end-3 flex items-center text-[12px] text-neutral-500">
                unités
              </span>
            </span>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div className="min-w-0">
              <p className="text-[13.5px] font-medium text-neutral-800 dark:text-neutral-100">
                {t('settings.inventory.qcAlertHours')}
              </p>
              <p className="mt-0.5 text-[12.5px] text-neutral-500 dark:text-neutral-400">
                {t('settings.inventory.qcAlertHoursHelp')}
              </p>
            </div>
            <span className="relative block w-[150px] shrink-0">
              <input
                type="number"
                min={1}
                max={720}
                aria-label={t('settings.inventory.qcAlertHours')}
                disabled={!canManage}
                value={draft.qcAlertHours}
                onChange={(e) =>
                  patchDraft({ qcAlertHours: Math.min(720, Math.max(1, Math.floor(Number(e.target.value) || 48))) })
                }
                className={cn(sx.control, 'pe-14')}
              />
              <span className="pointer-events-none absolute inset-y-0 end-3 flex items-center text-[12px] text-neutral-500">
                {t('settings.inventory.qcAlertHoursUnit')}
              </span>
            </span>
          </div>


        </SettingsSection>
      </div>
    </div>

      {toast ? (
        <SettingsToast message={toast.message} tone={toast.tone} onDismiss={dismiss} />
      ) : null}


      <Dialog open={switchOpen} onOpenChange={setSwitchOpen}>
        <SettingsModalContent size="md">
          <SettingsModalHeader
            tone={
              pendingMode === 'AFTER_LEAD' && afterLeadSeed === 'zero' ? 'danger' : 'warning'
            }
            icon={<ArrowLeftRight className="size-5" strokeWidth={1.75} />}
            title="Changer la source du stock"
            description={
              pendingMode === 'CHANNEL'
                ? `Le stock After Lead sera remplacé par celui de ${storeName}. Un snapshot est conservé.`
                : 'After Lead reprend la main. Les webhooks inventaire de la boutique ne mettront plus à jour le stock.'
            }
          />
          <SettingsModalBody className="space-y-4">
            {pendingMode === 'CHANNEL' ? (
              <label className="block">
                <span className={sx.label}>Boutique maître</span>
                <select
                  className={cn(sx.control, 'mt-1.5')}
                  value={masterId}
                  onChange={(e) => setMasterId(e.target.value)}
                >
                  {connections.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                      {c.externalAccountId ? ` · ${c.externalAccountId}` : ''}
                    </option>
                  ))}
                </select>
                <p className={sx.help}>
                  Les niveaux locaux seront écrasés par les quantités disponibles de cette boutique.
                </p>
              </label>
            ) : (
              <div className="space-y-2.5">
                <p className="text-[12px] font-medium uppercase tracking-wide text-neutral-500">
                  Point de départ
                </p>
                <SettingsChoiceCard
                  selected={afterLeadSeed === 'copy'}
                  onSelect={() => setAfterLeadSeed('copy')}
                  title="Partir du stock actuel"
                  description={`Copie de ${storeName} — conserve les quantités miroir.`}
                />
                <SettingsChoiceCard
                  selected={afterLeadSeed === 'zero'}
                  onSelect={() => setAfterLeadSeed('zero')}
                  tone="danger"
                  title="Remettre à zéro"
                  description="Tous les niveaux onHand passent à 0 (irréversible sans snapshot)."
                />
              </div>
            )}
          </SettingsModalBody>
          <SettingsModalFooter>
            <button type="button" className={sx.btnSecondary} onClick={() => setSwitchOpen(false)}>
              Annuler
            </button>
            <button
              type="button"
              className={cn(
                sx.btnPrimary,
                pendingMode === 'AFTER_LEAD' &&
                  afterLeadSeed === 'zero' &&
                  'bg-red-600 hover:bg-red-600',
              )}
              disabled={saving || (pendingMode === 'CHANNEL' && !masterId)}
              onClick={() => void confirmSwitch()}
            >
              {saving ? <Loader2 className="size-3.5 animate-spin" /> : null}
              Confirmer la bascule
            </button>
          </SettingsModalFooter>
        </SettingsModalContent>
      </Dialog>
    </>
  )
}

function SourceCard({
  selected,
  disabled,
  recommended,
  icon,
  title,
  description,
  onSelect,
  children,
}: {
  selected: boolean
  disabled?: boolean
  recommended?: boolean
  icon: ReactNode
  title: string
  description: string
  onSelect: () => void
  children?: ReactNode
}) {
  return (
    <div
      role="radio"
      aria-checked={selected}
      tabIndex={disabled ? -1 : 0}
      aria-disabled={disabled || undefined}
      onClick={() => {
        if (!disabled) onSelect()
      }}
      onKeyDown={(e) => {
        if (disabled) return
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onSelect()
        }
      }}
      className={cn(
        'relative flex h-full min-h-[140px] flex-col rounded-xl p-3.5 text-start transition-colors',
        disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer',
        selected
          ? 'border-2 border-primary bg-orange-50 dark:bg-primary/15'
          : 'border border-neutral-200 hover:bg-neutral-50 dark:border-neutral-600 dark:hover:bg-neutral-800/60',
      )}
    >
      <span
        className={cn(
          'absolute end-3 top-3 flex size-5 items-center justify-center rounded-full border',
          selected
            ? 'border-primary bg-primary text-white'
            : 'border-neutral-300 bg-white dark:border-neutral-500 dark:bg-neutral-900',
        )}
      >
        {selected ? <Check className="size-3" strokeWidth={3} /> : null}
      </span>
      <div className="flex items-start gap-2.5 pe-7">
        <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg bg-white shadow-sm ring-1 ring-black/5 dark:bg-neutral-950 dark:ring-white/10">
          {icon}
        </span>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[14px] font-semibold leading-5 text-neutral-900 dark:text-neutral-50">
              {title}
            </span>
            {recommended ? (
              <span className="inline-flex items-center rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary dark:bg-primary/20">
                Recommandé
              </span>
            ) : null}
          </div>
          <p className="mt-1 text-[13px] leading-5 text-neutral-600 dark:text-neutral-300">
            {description}
          </p>
        </div>
      </div>
      {children}
    </div>
  )
}
