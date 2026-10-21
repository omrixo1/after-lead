import { useEffect, useMemo, useState, type ReactNode } from 'react'
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  type DragEndEvent,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { ArrowLeftRight, ArrowRight, Check, GripVertical, Loader2, ShoppingBag } from 'lucide-react'

import { Link } from 'react-router-dom'

import { canManageApps } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import { AfterLeadLogo } from '@/components/layout/after-lead-logo'
import { Dialog } from '@/components/ui/dialog'
import { Switch } from '@/components/ui/switch'
import {
  archiveWarehouse,
  createWarehouse,
  fetchInventorySettings,
  fetchChannelWarehouseMappings,
  fetchWarehouses,
  patchInventorySettings,
  reorderWarehouses,
  restoreWarehouse,
  switchStockSource,
  syncChannelWarehouseLocations,
  updateWarehouse,
  type InventorySettings,
  type ChannelWarehouseMapping,
  type WarehouseRow,
  type WarehouseSelectionMode,
} from '@/lib/inventory-api'
import { fetchOrderSources } from '@/lib/orders-api'
import { TN_GOVERNORATES } from '@/lib/tn-governorates'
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
import { appDateLocale } from '@/lib/date-format'

type Draft = {
  allowConfirmUnmapped: boolean
  lowStockNotify: boolean
  defaultReorderPoint: number
  qcAlertHours: number
  channelInventoryLocationId: string | null
  warehouseSelectionMode: WarehouseSelectionMode
}

function toDraft(s: InventorySettings): Draft {
  return {
    allowConfirmUnmapped: s.allowConfirmUnmapped,
    lowStockNotify: s.lowStockNotify,
    defaultReorderPoint: s.defaultReorderPoint ?? 0,
    qcAlertHours: s.qcAlertHours ?? 48,
    channelInventoryLocationId: s.channelInventoryLocationId,
    warehouseSelectionMode: s.warehouseSelectionMode ?? 'DEFAULT',
  }
}

function draftsEqual(a: Draft, b: Draft) {
  return (
    a.allowConfirmUnmapped === b.allowConfirmUnmapped &&
    a.lowStockNotify === b.lowStockNotify &&
    a.defaultReorderPoint === b.defaultReorderPoint &&
    a.qcAlertHours === b.qcAlertHours &&
    a.channelInventoryLocationId === b.channelInventoryLocationId &&
    a.warehouseSelectionMode === b.warehouseSelectionMode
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
  const [warehouses, setWarehouses] = useState<WarehouseRow[]>([])
  const [whEditor, setWhEditor] = useState<Partial<WarehouseRow> | null>(null)
  const [whBusy, setWhBusy] = useState(false)
  const [whError, setWhError] = useState<string | null>(null)
  const [channelMappings, setChannelMappings] = useState<ChannelWarehouseMapping[]>([])
  const [syncBusy, setSyncBusy] = useState(false)

  const priorityMode = draft?.warehouseSelectionMode === 'PRIORITY'
  const boutiqueMode = settings?.stockSourceMode === 'CHANNEL'

  const activeWarehouses = useMemo(
    () =>
      [...warehouses]
        .filter((w) => !w.archivedAt)
        .sort((a, b) => {
          if (a.isDefault !== b.isDefault) return a.isDefault ? -1 : 1
          return a.priority - b.priority || a.name.localeCompare(b.name, 'fr')
        }),
    [warehouses],
  )

  const dndSensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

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
      const [s, sources, whs] = await Promise.all([
        fetchInventorySettings(token),
        fetchOrderSources(token).catch(() => ({
          connections: [] as Array<{
            id: string
            name: string
            provider: string
            externalAccountId?: string
          }>,
        })),
        fetchWarehouses(token, true).catch(() => [] as WarehouseRow[]),
      ])
      setWarehouses(whs)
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
      if (s.stockSourceMode === 'CHANNEL') {
        const maps = await fetchChannelWarehouseMappings(token).catch(
          () => [] as ChannelWarehouseMapping[],
        )
        setChannelMappings(maps)
      } else {
        setChannelMappings([])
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

  function openWarehouseEditor(row?: WarehouseRow) {
    if (boutiqueMode && !row) return
    setWhError(null)
    if (row) {
      setWhEditor({ ...row })
    } else {
      setWhEditor({
        name: '',
        governorate: '',
        city: '',
        address: '',
        phone: '',
        active: true,
        isDefault: false,
      })
    }
  }

  async function resyncChannelLocations() {
    if (!token || !canManage || !boutiqueMode) return
    setSyncBusy(true)
    setWhError(null)
    try {
      const res = await syncChannelWarehouseLocations(token)
      setChannelMappings(res.mappings)
      await reload()
      showSuccess(
        `Emplacements synchronisés (${res.created} créés, ${res.updated} mis à jour)`,
      )
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erreur'
      setWhError(msg)
      showError(msg)
    } finally {
      setSyncBusy(false)
    }
  }

  async function onWarehouseDragEnd(event: DragEndEvent) {
    if (!token || !canManage || !priorityMode) return
    const { active, over } = event
    if (!over || active.id === over.id) return
    const ids = activeWarehouses.map((w) => w.id)
    const oldIndex = ids.indexOf(String(active.id))
    const newIndex = ids.indexOf(String(over.id))
    if (oldIndex < 0 || newIndex < 0) return
    const defaultId = activeWarehouses.find((w) => w.isDefault)?.id
    let next = arrayMove(ids, oldIndex, newIndex)
    if (defaultId) {
      next = [defaultId, ...next.filter((id) => id !== defaultId)]
    }
    const prev = warehouses
    setWarehouses((list) => {
      const byId = new Map(list.map((w) => [w.id, w]))
      return next.map((id, i) => {
        const w = byId.get(id)!
        return { ...w, priority: i }
      }).concat(list.filter((w) => w.archivedAt))
    })
    try {
      const updated = await reorderWarehouses(token, next)
      setWarehouses(updated)
      showSuccess('Ordre des entrepôts mis à jour')
    } catch (err) {
      setWarehouses(prev)
      showError(err instanceof Error ? err.message : 'Erreur')
    }
  }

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

          <div className="mt-4 flex items-center justify-between gap-3 rounded-lg border border-dashed border-neutral-200 px-3 py-2.5 dark:border-neutral-600">
            <div className="min-w-0">
              <div className={sx.label}>Envoyer le stock After Lead vers la boutique</div>
            </div>
            <SettingsSoonPill />
          </div>
        </SettingsSection>

        {boutiqueMode ? (
          <SettingsSection
            title="Emplacements boutique → Entrepôts"
            description="Un entrepôt par emplacement actif de la boutique. Mapping interne automatique."
          >
            <div className="space-y-2">
              {channelMappings.length === 0 ? (
                <p className="text-[13px] text-neutral-500">
                  Aucun emplacement. Resynchronisez ou vérifiez la connexion boutique.
                </p>
              ) : (
                <ul className="divide-y divide-neutral-100 rounded-lg border border-neutral-200 dark:divide-neutral-800 dark:border-neutral-700">
                  {channelMappings.map((m) => (
                    <li
                      key={m.locationId}
                      className="flex flex-wrap items-start justify-between gap-2 px-3 py-2.5"
                    >
                      <div className="min-w-0">
                        <div className="text-[13px] font-medium text-neutral-900 dark:text-neutral-100">
                          {m.locationName}
                        </div>
                        {m.locationAddress ? (
                          <p className="mt-0.5 text-[12px] text-neutral-500">{m.locationAddress}</p>
                        ) : null}
                      </div>
                      <div className="text-end text-[12px] text-neutral-600 dark:text-neutral-300">
                        {m.warehouseName ? (
                          <>
                            <span className="font-medium text-neutral-800 dark:text-neutral-100">
                              → {m.warehouseName}
                            </span>
                            {m.warehouseIsDefault ? (
                              <span className="ms-1.5 text-primary">Défaut</span>
                            ) : null}
                            {m.warehouseActive === false ? (
                              <span className="ms-1.5 text-neutral-400">Inactif</span>
                            ) : null}
                            {m.externalLocationMissing ? (
                              <span className="ms-1.5 font-medium text-amber-700 dark:text-amber-300">
                                Emplacement boutique supprimé
                              </span>
                            ) : null}
                          </>
                        ) : (
                          <span className="text-amber-600">Non lié</span>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              {canManage ? (
                <button
                  type="button"
                  className={cn(sx.btnSecondary, 'mt-1')}
                  disabled={syncBusy}
                  onClick={() => void resyncChannelLocations()}
                >
                  {syncBusy ? <Loader2 className="size-3.5 animate-spin" /> : null}
                  Resynchroniser les emplacements
                </button>
              ) : null}
              {whError ? <p className="text-[12px] text-red-600">{whError}</p> : null}
            </div>
          </SettingsSection>
        ) : null}

        <SettingsSection
          title="Entrepôts"
          description={
            boutiqueMode
              ? priorityMode
                ? 'Entrepôts miroir boutique. Glissez pour l’ordre de fulfillment (1 = premier).'
                : 'Entrepôts miroir boutique. Défaut / actif / ordre gérés ici.'
              : priorityMode
                ? 'Glissez pour définir l’ordre de fulfillment (1 = premier). L’entrepôt par défaut reste en tête.'
                : 'Liste, création, archivage. Un seul entrepôt par défaut.'
          }
        >
          {activeWarehouses.length < 2 ? (
            <p className="mb-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] text-amber-900 dark:border-amber-900/40 dark:bg-amber-950/30 dark:text-amber-100">
              Créez un 2ᵉ entrepôt pour transférer du stock.
            </p>
          ) : null}
          <div className="space-y-2">
            {priorityMode && canManage ? (
              <DndContext
                sensors={dndSensors}
                collisionDetection={closestCenter}
                onDragEnd={(e) => void onWarehouseDragEnd(e)}
              >
                <SortableContext
                  items={activeWarehouses.map((w) => w.id)}
                  strategy={verticalListSortingStrategy}
                >
                  {activeWarehouses.map((w, index) => (
                    <SortableWarehouseRow
                      key={w.id}
                      warehouse={w}
                      rank={index + 1}
                      canManage={canManage}
                      canArchive={!boutiqueMode || !w.externalLocationId}
                      onEdit={() => openWarehouseEditor(w)}
                      onArchive={() => {
                        void (async () => {
                          if (!token) return
                          setWhBusy(true)
                          setWhError(null)
                          try {
                            await archiveWarehouse(token, w.id)
                            await reload()
                            showSuccess('Entrepôt archivé')
                          } catch (err) {
                            setWhError(err instanceof Error ? err.message : 'Erreur')
                          } finally {
                            setWhBusy(false)
                          }
                        })()
                      }}
                    />
                  ))}
                </SortableContext>
              </DndContext>
            ) : (
              activeWarehouses.map((w) => (
                <WarehouseListRow
                  key={w.id}
                  warehouse={w}
                  canManage={canManage}
                  canArchive={!boutiqueMode || !w.externalLocationId}
                  showRank={false}
                  onEdit={() => openWarehouseEditor(w)}
                  onArchive={() => {
                    void (async () => {
                      if (!token) return
                      setWhBusy(true)
                      setWhError(null)
                      try {
                        await archiveWarehouse(token, w.id)
                        await reload()
                        showSuccess('Entrepôt archivé')
                      } catch (err) {
                        setWhError(err instanceof Error ? err.message : 'Erreur')
                      } finally {
                        setWhBusy(false)
                      }
                    })()
                  }}
                />
              ))
            )}
            {!boutiqueMode && warehouses.some((w) => w.archivedAt) ? (
              <details className="text-[12px] text-neutral-500">
                <summary className="cursor-pointer">Archivés</summary>
                <ul className="mt-1 space-y-1">
                  {warehouses
                    .filter((w) => w.archivedAt)
                    .map((w) => (
                      <li key={w.id} className="flex justify-between gap-2">
                        <span>{w.name}</span>
                        {canManage ? (
                          <button
                            type="button"
                            className="underline"
                            onClick={() => {
                              void (async () => {
                                if (!token) return
                                await restoreWarehouse(token, w.id)
                                await reload()
                              })()
                            }}
                          >
                            Restaurer
                          </button>
                        ) : null}
                      </li>
                    ))}
                </ul>
              </details>
            ) : null}
            {whError && !boutiqueMode ? (
              <p className="text-[12px] text-red-600">{whError}</p>
            ) : null}
            {canManage && !boutiqueMode ? (
              <button
                type="button"
                className="text-[13px] font-medium text-neutral-800 underline dark:text-neutral-100"
                disabled={whBusy}
                onClick={() => openWarehouseEditor()}
              >
                + Nouvel entrepôt
              </button>
            ) : null}
          </div>
        </SettingsSection>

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

      <Dialog
        open={Boolean(whEditor)}
        onOpenChange={(o) => {
          if (!o) setWhEditor(null)
        }}
      >
        <SettingsModalContent size="xl">
          <SettingsModalHeader
            title={whEditor?.id ? 'Modifier l’entrepôt' : 'Nouvel entrepôt'}
            description={
              boutiqueMode && whEditor?.externalLocationId
                ? 'Nom et adresse viennent de la boutique. Ajustez défaut et actif ici.'
                : 'Identité et adresse. L’ordre de priorité se règle dans la liste.'
            }
          />
          <SettingsModalBody className="space-y-5">
            {whEditor ? (
              <>
                {boutiqueMode && whEditor.externalLocationId ? (
                  <div className="rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2.5 dark:border-neutral-700 dark:bg-neutral-900/50">
                    <div className="text-[13px] font-medium text-neutral-900 dark:text-neutral-100">
                      {whEditor.name}
                    </div>
                    <p className="mt-0.5 text-[12px] text-neutral-500">
                      {[whEditor.governorate, whEditor.city, whEditor.address]
                        .filter(Boolean)
                        .join(' · ') || 'Adresse synchronisée depuis la boutique'}
                    </p>
                  </div>
                ) : (
                  <>
                    <section className="space-y-3">
                      <h3 className="text-[12px] font-semibold uppercase tracking-wide text-neutral-500">
                        Identité
                      </h3>
                      <label className="block">
                        <span className={sx.label}>Nom</span>
                        <input
                          className={cn(sx.control, 'mt-1.5')}
                          placeholder="Ex. Entrepôt Tunis"
                          value={whEditor.name ?? ''}
                          onChange={(e) =>
                            setWhEditor((prev) =>
                              prev ? { ...prev, name: e.target.value } : prev,
                            )
                          }
                        />
                      </label>
                    </section>

                    <section className="space-y-3 border-t border-neutral-100 pt-4 dark:border-neutral-800">
                      <h3 className="text-[12px] font-semibold uppercase tracking-wide text-neutral-500">
                        Adresse
                      </h3>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <label className="block">
                          <span className={sx.label}>Gouvernorat</span>
                          <select
                            className={cn(sx.control, 'mt-1.5')}
                            value={whEditor.governorate ?? ''}
                            onChange={(e) =>
                              setWhEditor((prev) =>
                                prev ? { ...prev, governorate: e.target.value } : prev,
                              )
                            }
                          >
                            <option value="">Choisir…</option>
                            {whEditor.governorate &&
                            !(TN_GOVERNORATES as readonly string[]).includes(
                              whEditor.governorate,
                            ) ? (
                              <option value={whEditor.governorate}>
                                {whEditor.governorate}
                              </option>
                            ) : null}
                            {TN_GOVERNORATES.map((g) => (
                              <option key={g} value={g}>
                                {g}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="block">
                          <span className={sx.label}>Ville</span>
                          <input
                            className={cn(sx.control, 'mt-1.5')}
                            value={whEditor.city ?? ''}
                            onChange={(e) =>
                              setWhEditor((prev) =>
                                prev ? { ...prev, city: e.target.value } : prev,
                              )
                            }
                          />
                        </label>
                        <label className="block sm:col-span-2">
                          <span className={sx.label}>Adresse</span>
                          <input
                            className={cn(sx.control, 'mt-1.5')}
                            value={whEditor.address ?? ''}
                            onChange={(e) =>
                              setWhEditor((prev) =>
                                prev ? { ...prev, address: e.target.value } : prev,
                              )
                            }
                          />
                        </label>
                        <label className="block sm:col-span-2">
                          <span className={sx.label}>Téléphone</span>
                          <input
                            className={cn(sx.control, 'mt-1.5')}
                            placeholder="+216 …"
                            value={whEditor.phone ?? ''}
                            onChange={(e) =>
                              setWhEditor((prev) =>
                                prev ? { ...prev, phone: e.target.value } : prev,
                              )
                            }
                          />
                        </label>
                      </div>
                    </section>
                  </>
                )}

                <section className="space-y-1 border-t border-neutral-100 pt-3 dark:border-neutral-800">
                  <div className="flex items-center justify-between gap-4 py-2.5">
                    <div className="min-w-0">
                      <div className={sx.label}>Utiliser l’adresse de l’entrepôt comme expéditeur</div>
                      <p className={sx.help}>
                        Sur les bordereaux de cet entrepôt, remplace l’adresse Entreprise.
                      </p>
                    </div>
                    <Switch
                      checked={Boolean(whEditor.useAsSender)}
                      onCheckedChange={(v) =>
                        setWhEditor((prev) => (prev ? { ...prev, useAsSender: v } : prev))
                      }
                      aria-label="Utiliser adresse entrepôt comme expéditeur"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-4 py-2.5">
                    <div className="min-w-0">
                      <div className={sx.label}>Entrepôt par défaut</div>
                      <p className={sx.help}>Premier servi · règle « par défaut » / priorité.</p>
                    </div>
                    <Switch
                      checked={Boolean(whEditor.isDefault)}
                      onCheckedChange={(v) =>
                        setWhEditor((prev) => (prev ? { ...prev, isDefault: v } : prev))
                      }
                      aria-label="Entrepôt par défaut"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-4 border-t border-neutral-100 py-2.5 dark:border-neutral-800">
                    <div className="min-w-0">
                      <div className={sx.label}>Actif</div>
                      <p className={sx.help}>Inclus dans le choix d’entrepôt à la confirmation.</p>
                    </div>
                    <Switch
                      checked={whEditor.active !== false}
                      onCheckedChange={(v) =>
                        setWhEditor((prev) => (prev ? { ...prev, active: v } : prev))
                      }
                      aria-label="Actif"
                    />
                  </div>
                </section>

                {whError ? <p className="text-[12px] text-red-600">{whError}</p> : null}
              </>
            ) : null}
          </SettingsModalBody>
          <SettingsModalFooter>
            <button type="button" className={sx.btnSecondary} onClick={() => setWhEditor(null)}>
              Annuler
            </button>
            <button
              type="button"
              className={sx.btnPrimary}
              disabled={
                whBusy ||
                (boutiqueMode && whEditor?.externalLocationId
                  ? false
                  : !whEditor?.name?.trim() || !whEditor?.governorate?.trim())
              }
              onClick={() => {
                void (async () => {
                  if (!token || !whEditor) return
                  const channelLockedWh = Boolean(
                    boutiqueMode && whEditor.externalLocationId,
                  )
                  if (
                    !channelLockedWh &&
                    (!whEditor.name?.trim() || !whEditor.governorate?.trim())
                  ) {
                    return
                  }
                  setWhBusy(true)
                  setWhError(null)
                  try {
                    if (channelLockedWh && whEditor.id) {
                      await updateWarehouse(token, whEditor.id, {
                        active: whEditor.active !== false,
                        isDefault: Boolean(whEditor.isDefault),
                        useAsSender: Boolean(whEditor.useAsSender),
                      })
                    } else {
                      const payload = {
                        name: whEditor.name!.trim(),
                        governorate: whEditor.governorate!.trim(),
                        city: whEditor.city || null,
                        address: whEditor.address || null,
                        phone: whEditor.phone || null,
                        active: whEditor.active !== false,
                        isDefault: Boolean(whEditor.isDefault),
                        useAsSender: Boolean(whEditor.useAsSender),
                      }
                      if (whEditor.id) {
                        await updateWarehouse(token, whEditor.id, payload)
                      } else {
                        await createWarehouse(token, payload)
                      }
                    }
                    setWhEditor(null)
                    await reload()
                    showSuccess('Entrepôt enregistré')
                  } catch (err) {
                    setWhError(err instanceof Error ? err.message : 'Erreur')
                  } finally {
                    setWhBusy(false)
                  }
                })()
              }}
            >
              {whBusy ? <Loader2 className="size-3.5 animate-spin" /> : null}
              Enregistrer
            </button>
          </SettingsModalFooter>
        </SettingsModalContent>
      </Dialog>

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
              disabled={saving}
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

function SortableWarehouseRow({
  warehouse,
  rank,
  canManage,
  canArchive = true,
  onEdit,
  onArchive,
}: {
  warehouse: WarehouseRow
  rank: number
  canManage: boolean
  canArchive?: boolean
  onEdit: () => void
  onArchive: () => void
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: warehouse.id })
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  }
  return (
    <div ref={setNodeRef} style={style} className={cn(isDragging && 'z-10 opacity-90')}>
      <WarehouseListRow
        warehouse={warehouse}
        canManage={canManage}
        canArchive={canArchive}
        showRank
        rank={rank}
        dragHandleProps={{ attributes, listeners }}
        onEdit={onEdit}
        onArchive={onArchive}
      />
    </div>
  )
}

function WarehouseListRow({
  warehouse,
  canManage,
  canArchive = true,
  showRank,
  rank,
  dragHandleProps,
  onEdit,
  onArchive,
}: {
  warehouse: WarehouseRow
  canManage: boolean
  canArchive?: boolean
  showRank: boolean
  rank?: number
  dragHandleProps?: {
    attributes: ReturnType<typeof useSortable>['attributes']
    listeners: ReturnType<typeof useSortable>['listeners']
  }
  onEdit: () => void
  onArchive: () => void
}) {
  const locationBits = [warehouse.governorate, warehouse.city].filter(Boolean).join(' · ')
  return (
    <div
      className={cn(
        'flex items-center gap-2 rounded-lg border border-neutral-200 bg-white px-2.5 py-2 dark:border-neutral-700 dark:bg-neutral-900',
        !warehouse.active && 'opacity-60',
      )}
    >
      {showRank ? (
        <button
          type="button"
          className="flex shrink-0 cursor-grab touch-none items-center gap-1 rounded px-1 py-0.5 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-600 active:cursor-grabbing dark:hover:bg-neutral-800"
          aria-label="Réordonner"
          {...(dragHandleProps?.attributes ?? {})}
          {...(dragHandleProps?.listeners ?? {})}
        >
          <GripVertical className="size-4" strokeWidth={1.75} />
          <span className="min-w-[1.25rem] text-center text-[12px] font-semibold tabular-nums text-neutral-500">
            {rank}
          </span>
        </button>
      ) : null}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="truncate text-[13px] font-medium text-neutral-900 dark:text-neutral-100">
            {warehouse.name}
          </span>
          {warehouse.isDefault ? (
            <span className="rounded bg-primary/10 px-1.5 py-0.5 text-[11px] font-medium text-primary">
              Défaut
            </span>
          ) : null}
          {warehouse.externalLocationMissing ? (
            <span
              className="rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-medium text-amber-900 dark:bg-amber-950/50 dark:text-amber-200"
              title="Réassignez les commandes ouvertes avant de désactiver"
            >
              Emplacement boutique supprimé
            </span>
          ) : null}
          {!warehouse.active ? (
            <span className="rounded bg-neutral-100 px-1.5 py-0.5 text-[11px] text-neutral-500 dark:bg-neutral-800">
              Inactif
            </span>
          ) : null}
        </div>
        {locationBits ? (
          <p className="mt-0.5 truncate text-[12px] text-neutral-500">{locationBits}</p>
        ) : null}
      </div>
      {canManage ? (
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            className="rounded px-2 py-1 text-[12px] font-medium text-neutral-700 hover:bg-neutral-100 dark:text-neutral-200 dark:hover:bg-neutral-800"
            onClick={onEdit}
          >
            Modifier
          </button>
          {canArchive ? (
            <button
              type="button"
              className="rounded px-2 py-1 text-[12px] font-medium text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
              onClick={onArchive}
            >
              Archiver
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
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
