import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import {
  ArrowDown,
  ArrowUp,
  Building2,
  LayoutGrid,
  Rows3,
  Pencil,
  Plus,
  RotateCcw,
  Settings2,
  Star,
  Trash2,
  Warehouse,
} from 'lucide-react'

import { canManageApps } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import { Button } from '@/components/ui/button'
import {
  Modal,
  ModalBody,
  ModalContent,
  ModalFieldHelp,
  ModalFieldLabel,
  ModalFooter,
  ModalHeader,
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { DropdownMenuItem, RowActions } from '@/components/ui/dropdown-menu'
import { Switch } from '@/components/ui/switch'
import { useI18n } from '@/lib/i18n'
import { useGovernorateLabel } from '@/lib/governorate-labels'
import { queryKeys } from '@/lib/query-keys'
import { useQueryScope } from '@/lib/use-query-scope'
import {
  archiveWarehouse,
  createWarehouse,
  fetchChannelWarehouseMappings,
  fetchInventorySettings,
  fetchWarehouses,
  reorderWarehouses,
  restoreWarehouse,
  syncChannelWarehouseLocations,
  updateWarehouse,
  type ChannelWarehouseMapping,
  type WarehouseRow,
} from '@/lib/inventory-api'
import { fulfillmentProviderName, isProviderManaged } from '@/lib/wms-warehouse'
import { TN_GOVERNORATES } from '@/lib/tn-governorates'
import { IndexTable as DataTable, type DataTableColumn } from '@afterlead/ui'
import { cn } from '@/lib/utils'
import {
  ProductsEmpty,
  ProductsPageHeader,
  ProductsToast,
} from '@/pages/products/products-new-ui'
import { px, useProductsToast } from '@/pages/products/products-shared'
import { WMS_VISUAL_DESIGNER } from '@/lib/wms-features'
import { WmsLocationsPanel } from '@/pages/wms/WmsLocationsPanel'
import { DelegationCombobox } from '@/components/address/DelegationCombobox'

/** Warehouse list. `embedded` hides Products chrome when shown under Stock & entrepôts tabs. */
export function LocationsPage({ embedded = false }: { embedded?: boolean } = {}) {
  const { t } = useI18n()
  const govLabel = useGovernorateLabel()
  const { token, user } = useAuth()
  const canManage = canManageApps(user)
  const qc = useQueryClient()
  const scope = useQueryScope()
  const { toast, showSuccess, showError, dismiss } = useProductsToast()
  const [warehouses, setWarehouses] = useState<WarehouseRow[]>([])
  const [loading, setLoading] = useState(true)
  const [boutiqueMode, setBoutiqueMode] = useState(false)
  const [priorityMode, setPriorityMode] = useState(false)
  const [wmsEnabled, setWmsEnabled] = useState(false)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [mappings, setMappings] = useState<ChannelWarehouseMapping[]>([])
  const [editor, setEditor] = useState<Partial<WarehouseRow> | null>(null)
  const [edBusy, setEdBusy] = useState(false)
  const [edError, setEdError] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [syncBusy, setSyncBusy] = useState(false)
  const [defaultOpen, setDefaultOpen] = useState(false)
  const [defaultChoice, setDefaultChoice] = useState('')

  const reload = async () => {
    if (!token) return
    const [settings, whs] = await Promise.all([
      fetchInventorySettings(token),
      fetchWarehouses(token, true).catch(() => [] as WarehouseRow[]),
    ])
    setBoutiqueMode(settings.stockSourceMode === 'CHANNEL')
    setPriorityMode(settings.warehouseSelectionMode === 'PRIORITY')
    setWmsEnabled(Boolean(settings.wmsEnabled))
    setWarehouses(whs)
    if (scope) {
      void qc.invalidateQueries({ queryKey: queryKeys.config.warehouses(scope) })
      void qc.invalidateQueries({ queryKey: queryKeys.config.senderAddress(scope) })
    }
    setSelectedId((prev) => {
      if (prev && whs.some((w) => w.id === prev && !w.archivedAt)) return prev
      const def = whs.find((w) => w.isDefault && !w.archivedAt)
      return def?.id ?? whs.find((w) => !w.archivedAt)?.id ?? null
    })
    if (settings.stockSourceMode === 'CHANNEL') {
      setMappings(await fetchChannelWarehouseMappings(token).catch(() => [] as ChannelWarehouseMapping[]))
    } else {
      setMappings([])
    }
  }

  useEffect(() => {
    if (!token) return
    let cancelled = false
    Promise.all([
      fetchInventorySettings(token),
      fetchWarehouses(token, true).catch(() => [] as WarehouseRow[]),
    ])
      .then(async ([settings, whs]) => {
        if (cancelled) return
        setBoutiqueMode(settings.stockSourceMode === 'CHANNEL')
        setPriorityMode(settings.warehouseSelectionMode === 'PRIORITY')
        setWmsEnabled(Boolean(settings.wmsEnabled))
        setWarehouses(whs)
        const def = whs.find((w) => w.isDefault && !w.archivedAt)
        setSelectedId(def?.id ?? whs.find((w) => !w.archivedAt)?.id ?? null)
        if (settings.stockSourceMode === 'CHANNEL') {
          const maps = await fetchChannelWarehouseMappings(token).catch(
            () => [] as ChannelWarehouseMapping[],
          )
          if (!cancelled) setMappings(maps)
        }
      })
      .catch((e: Error) => {
        if (!cancelled) showError(e.message)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token])

  const active = useMemo(
    () =>
      [...warehouses]
        .filter((w) => !w.archivedAt)
        .sort((a, b) => {
          if (a.isDefault !== b.isDefault) return a.isDefault ? -1 : 1
          return a.priority - b.priority || a.name.localeCompare(b.name, 'fr')
        }),
    [warehouses],
  )
  const archived = useMemo(() => warehouses.filter((w) => w.archivedAt), [warehouses])
  const defaultWh = active.find((w) => w.isDefault) ?? null

  function openEditor(row?: WarehouseRow) {
    if (boutiqueMode && !row) return
    setEdError(null)
    if (row) {
      setEditor({ ...row })
    } else {
      setEditor({ name: '', governorate: '', city: '', address: '', phone: '', active: true, isDefault: false })
    }
  }

  async function submitEditor() {
    if (!token || !editor) return
    const channelLocked = Boolean(boutiqueMode && editor.externalLocationId)
    if (!channelLocked && (!editor.name?.trim() || !editor.governorate?.trim() || !editor.city?.trim())) return
    setEdBusy(true)
    setEdError(null)
    try {
      if (channelLocked && editor.id) {
        await updateWarehouse(token, editor.id, {
          active: editor.active !== false,
          isDefault: Boolean(editor.isDefault),
          useAsSender: Boolean(editor.useAsSender),
        })
      } else {
        const payload = {
          name: editor.name!.trim(),
          governorate: editor.governorate!.trim(),
          city: editor.city || null,
          address: editor.address || null,
          phone: editor.phone || null,
          active: editor.active !== false,
          isDefault: Boolean(editor.isDefault),
          useAsSender: Boolean(editor.useAsSender),
        }
        if (editor.id) await updateWarehouse(token, editor.id, payload)
        else await createWarehouse(token, payload)
      }
      setEditor(null)
      await reload()
      showSuccess(t('products.locations.saved'))
    } catch (e) {
      setEdError(e instanceof Error ? e.message : t('common.error'))
    } finally {
      setEdBusy(false)
    }
  }

  async function archive(row: WarehouseRow) {
    if (!token) return
    setBusyId(row.id)
    try {
      await archiveWarehouse(token, row.id)
      await reload()
      showSuccess(t('products.locations.archivedMsg'))
    } catch (e) {
      showError(e instanceof Error ? e.message : t('common.error'))
    } finally {
      setBusyId(null)
    }
  }

  async function restore(row: WarehouseRow) {
    if (!token) return
    setBusyId(row.id)
    try {
      await restoreWarehouse(token, row.id)
      await reload()
    } catch (e) {
      showError(e instanceof Error ? e.message : t('common.error'))
    } finally {
      setBusyId(null)
    }
  }

  async function setDefault(row: WarehouseRow) {
    if (!token) return
    setBusyId(row.id)
    try {
      await updateWarehouse(token, row.id, { isDefault: true })
      await reload()
      showSuccess(t('products.locations.defaultUpdated'))
    } catch (e) {
      showError(e instanceof Error ? e.message : t('common.error'))
    } finally {
      setBusyId(null)
    }
  }

  async function toggleOnline(row: WarehouseRow, value: boolean) {
    if (!token) return
    setBusyId(row.id)
    try {
      await updateWarehouse(token, row.id, { active: value })
      await reload()
      showSuccess(t('products.locations.onlineUpdated'))
    } catch (e) {
      showError(e instanceof Error ? e.message : t('common.error'))
    } finally {
      setBusyId(null)
    }
  }

  async function move(row: WarehouseRow, dir: -1 | 1) {
    if (!token) return
    const ids = active.map((w) => w.id)
    const idx = ids.indexOf(row.id)
    const target = idx + dir
    if (idx < 0 || target < 0 || target >= ids.length) return
    const next = [...ids]
    const [moved] = next.splice(idx, 1)
    next.splice(target, 0, moved!)
    const defaultId = active.find((w) => w.isDefault)?.id
    const ordered = defaultId ? [defaultId, ...next.filter((id) => id !== defaultId)] : next
    try {
      setWarehouses(await reorderWarehouses(token, ordered))
    } catch (e) {
      showError(e instanceof Error ? e.message : t('common.error'))
    }
  }

  async function resync() {
    if (!token || !boutiqueMode) return
    setSyncBusy(true)
    try {
      const res = await syncChannelWarehouseLocations(token)
      setMappings(res.mappings)
      await reload()
      showSuccess(t('products.locations.saved'))
    } catch (e) {
      showError(e instanceof Error ? e.message : t('common.error'))
    } finally {
      setSyncBusy(false)
    }
  }

  async function submitDefault() {
    if (!token || !defaultChoice) return
    const row = active.find((w) => w.id === defaultChoice)
    if (!row) return
    await setDefault(row)
    setDefaultOpen(false)
  }

  const channelLockedEditor = Boolean(boutiqueMode && editor?.externalLocationId)

  const selectedWh = active.find((w) => w.id === selectedId) ?? null
  const wmsSplit = wmsEnabled && WMS_VISUAL_DESIGNER

  const locationColumns = useMemo<Array<DataTableColumn<WarehouseRow>>>(
    () => [
      {
        id: 'name',
        header: t('products.locations.col.name'),
        primary: true,
        hasSubtitle: true,
        sortValue: (w) => w.name,
        cell: (w) => {
          const external = w.kind === 'EXTERNAL_FULFILLMENT'
          return (
            <span className={cn('flex items-center gap-2.5', !w.active && 'opacity-60')}>
              <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300">
                {external ? <Building2 className="size-4" /> : <Warehouse className="size-4" />}
              </span>
              <span className="min-w-0">
                <span className="flex flex-wrap items-center gap-1.5">
                  <span className="truncate font-medium">{w.name}</span>
                  {w.isDefault ? (
                    <span className="rounded bg-primary/10 px-1.5 py-0.5 text-body-xs text-primary">
                      {t('products.locations.default')}
                    </span>
                  ) : null}
                  {!w.active ? (
                    <span className="rounded bg-neutral-100 px-1.5 py-0.5 text-body-xs text-neutral-500 dark:bg-neutral-800">
                      {t('products.locations.inactive')}
                    </span>
                  ) : null}
                  {w.externalLocationMissing ? (
                    <span className="rounded bg-amber-100 px-1.5 py-0.5 text-body-xs text-amber-900 dark:bg-amber-950/50 dark:text-amber-200">
                      {t('products.locations.channelDeleted')}
                    </span>
                  ) : null}
                </span>
              </span>
            </span>
          )
        },
      },
      {
        id: 'address',
        header: t('products.locations.col.address'),
        secondary: true,
        cell: (w) => [govLabel(w.governorate), w.city, w.address].filter(Boolean).join(' · ') || '—',
      },
      {
        id: 'type',
        header: t('products.locations.col.type'),
        secondary: true,
        cell: (w) => {
          const external = w.kind === 'EXTERNAL_FULFILLMENT'
          const managed = isProviderManaged(w)
          return managed && w.fulfillmentProvider
            ? t('warehouses.managedBy', { provider: fulfillmentProviderName(w.fulfillmentProvider) })
            : external
              ? `${t('products.locations.type.external')}${w.fulfillmentOrgName || w.fulfillmentProvider ? ` · ${w.fulfillmentOrgName ?? w.fulfillmentProvider}` : ''}`
              : t('products.locations.type.warehouse')
        },
      },
      {
        id: 'online',
        header: t('products.locations.col.online'),
        cell: (w) => {
          const managed = isProviderManaged(w)
          return (
            <span onClick={(e) => e.stopPropagation()}>
              <Switch
                checked={w.active}
                disabled={!canManage || managed || busyId === w.id}
                onCheckedChange={(v) => void toggleOnline(w, v)}
                aria-label={t('products.locations.col.online')}
              />
            </span>
          )
        },
      },
      {
        id: 'units',
        header: t('products.locations.col.units'),
        align: 'end',
        sortValue: (w) => w.stockUnits ?? 0,
        cell: (w) => w.stockUnits ?? 0,
      },
      {
        id: 'actions',
        header: '',
        secondary: false,
        className: 'w-12',
        cell: (w) => {
          const managed = isProviderManaged(w)
          return canManage && !managed ? (
            <span onClick={(e) => e.stopPropagation()}>
              <RowActions label={w.name} disabled={busyId === w.id}>
                <DropdownMenuItem onSelect={() => openEditor(w)}>
                  <Pencil className="size-3.5" />
                  {t('products.locations.edit')}
                </DropdownMenuItem>
                {!w.isDefault ? (
                  <DropdownMenuItem onSelect={() => void setDefault(w)}>
                    <Star className="size-3.5" />
                    {t('products.locations.setDefault')}
                  </DropdownMenuItem>
                ) : null}
                {priorityMode ? (
                  <>
                    <DropdownMenuItem onSelect={() => void move(w, -1)}>
                      <ArrowUp className="size-3.5" />
                      {t('products.locations.moveUp')}
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => void move(w, 1)}>
                      <ArrowDown className="size-3.5" />
                      {t('products.locations.moveDown')}
                    </DropdownMenuItem>
                  </>
                ) : null}
                {!boutiqueMode || !w.externalLocationId ? (
                  <DropdownMenuItem onSelect={() => void archive(w)}>
                    <Trash2 className="size-3.5" />
                    {t('products.locations.archive')}
                  </DropdownMenuItem>
                ) : null}
              </RowActions>
            </span>
          ) : null
        },
      },
    ],
    [t, govLabel, canManage, busyId, priorityMode, boutiqueMode, toggleOnline, openEditor, setDefault, move, archive],
  )

  const actions = (
    <>
      {wmsEnabled && !WMS_VISUAL_DESIGNER ? (
        <Link
          to="/app/wms/structure"
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-neutral-300 bg-surface-2 px-3 text-body-md text-neutral-800 hover:bg-neutral-50 dark:border-neutral-600 dark:text-neutral-100 dark:hover:bg-neutral-800"
        >
          <Rows3 className="size-3.5" />
          {t('wms.structure.title')}
        </Link>
      ) : null}
      <Link
        to="/app/settings/inventaire/entrepot"
        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-neutral-300 bg-surface-2 px-3 text-body-md text-neutral-800 hover:bg-neutral-50 dark:border-neutral-600 dark:text-neutral-100 dark:hover:bg-neutral-800"
      >
        <Settings2 className="size-3.5" />
        {t('products.locations.openSettings')}
      </Link>
      {canManage && !boutiqueMode ? (
        <Button type="button" size="sm" onClick={() => openEditor()}>
          <Plus className="size-3.5" />
          {t('products.locations.new')}
        </Button>
      ) : null}
    </>
  )

  return (
    <div className={embedded ? undefined : px.page}>
      {embedded ? (
        <div className="mb-4 flex flex-wrap items-center justify-end gap-2">{actions}</div>
      ) : (
        <ProductsPageHeader
          title={wmsSplit ? t('nav.warehouse.locations') : t('nav.products.warehouses')}
          description={
            wmsSplit ? t('wms.locations.subtitle') : t('products.locations.subtitle')
          }
          action={actions}
        />
      )}

      {boutiqueMode ? (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-sky-200 bg-sky-50 px-3.5 py-2.5 text-body-md text-sky-950 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-100">
          <span className="min-w-0 flex-1">{t('products.locations.boutiqueBanner')}</span>
          {canManage ? (
            <Button type="button" variant="secondary" size="sm" loading={syncBusy} onClick={() => void resync()}>
              {t('products.locations.resync')}
            </Button>
          ) : null}
        </div>
      ) : null}

      {/* Carte emplacement par défaut */}
      <div className={cn(px.card, 'mb-4 flex flex-wrap items-center gap-3 px-4 py-3.5')}>
        <span className="flex size-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <Star className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-body-xs uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
            {t('products.locations.defaultCard')}
          </div>
          <div className="truncate text-heading-lg text-neutral-900 dark:text-neutral-50">
            {defaultWh ? defaultWh.name : '—'}
          </div>
          {defaultWh ? (
            <div className="truncate text-label-sm text-neutral-500 dark:text-neutral-400">
              {[govLabel(defaultWh.governorate), defaultWh.city, defaultWh.address].filter(Boolean).join(' · ')}
            </div>
          ) : null}
        </div>
        {canManage ? (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => {
              setDefaultChoice(defaultWh?.id ?? '')
              setDefaultOpen(true)
            }}
          >
            {t('products.locations.change')}
          </Button>
        ) : null}
      </div>

      {active.length < 2 ? (
        <p className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-body-sm text-amber-900 dark:border-amber-900/40 dark:bg-amber-950/30 dark:text-amber-100">
          {t('products.locations.transferHint')}
        </p>
      ) : null}

      {loading ? (
        <ProductsEmpty message={t('common.loading')} />
      ) : wmsSplit ? (
        <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-[minmax(260px,340px)_1fr]">
          <div className={cn(px.card, 'min-h-0 overflow-auto')}>
            <ul className="divide-y divide-neutral-100 dark:divide-neutral-800">
              {active.map((w) => {
                const external = w.kind === 'EXTERNAL_FULFILLMENT'
                const managed = isProviderManaged(w)
                return (
                  <li key={w.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedId(w.id)}
                      className={cn(
                        'flex w-full items-start gap-2.5 px-3 py-3 text-left transition-colors',
                        selectedId === w.id
                          ? 'bg-primary/5 dark:bg-primary/10'
                          : 'hover:bg-neutral-50 dark:hover:bg-neutral-800/60',
                        !w.active && 'opacity-60',
                      )}
                    >
                      <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300">
                        {external ? <Building2 className="size-4" /> : <Warehouse className="size-4" />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate text-body-md text-neutral-900 dark:text-neutral-50">
                            {w.name}
                          </span>
                          {w.isDefault ? (
                            <span className="rounded bg-primary/10 px-1.5 py-0.5 text-body-xs text-primary">
                              {t('products.locations.default')}
                            </span>
                          ) : null}
                          {external ? (
                            <span className="rounded bg-sky-100 px-1.5 py-0.5 text-body-xs text-sky-900 dark:bg-sky-950/40 dark:text-sky-200">
                              {managed && w.fulfillmentProvider
                                ? t('warehouses.managedBy', { provider: fulfillmentProviderName(w.fulfillmentProvider) })
                                : t('products.locations.type.external')}
                            </span>
                          ) : (
                            <span className="rounded bg-neutral-100 px-1.5 py-0.5 text-body-xs text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300">
                              {t('products.locations.type.warehouse')}
                            </span>
                          )}
                        </span>
                        <span className="mt-0.5 block truncate text-body-xs text-neutral-500">
                          {[govLabel(w.governorate), w.city].filter(Boolean).join(' · ') || '—'}
                        </span>
                      </span>
                      {canManage ? (
                        <span
                          className="shrink-0"
                          onClick={(e) => e.stopPropagation()}
                          onKeyDown={(e) => e.stopPropagation()}
                        >
                          <RowActions label={w.name} disabled={busyId === w.id}>
                            <DropdownMenuItem onSelect={() => openEditor(w)}>
                              <Pencil className="size-3.5" />
                              {t('products.locations.edit')}
                            </DropdownMenuItem>
                            {!w.isDefault ? (
                              <DropdownMenuItem onSelect={() => void setDefault(w)}>
                                <Star className="size-3.5" />
                                {t('products.locations.setDefault')}
                              </DropdownMenuItem>
                            ) : null}
                            {!boutiqueMode || !w.externalLocationId ? (
                              <DropdownMenuItem onSelect={() => void archive(w)}>
                                <Trash2 className="size-3.5" />
                                {t('products.locations.archive')}
                              </DropdownMenuItem>
                            ) : null}
                          </RowActions>
                        </span>
                      ) : null}
                    </button>
                  </li>
                )
              })}
            </ul>
          </div>
          <div className="min-h-0 min-w-0">
            {selectedWh && selectedWh.kind !== 'EXTERNAL_FULFILLMENT' ? (
              <div className="mb-2 flex justify-end">
                <Link
                  to={`/app/wms/warehouses/${selectedWh.id}/layout`}
                  className={cn(
                    'inline-flex h-8 items-center gap-1.5 rounded-md border border-neutral-300 px-2.5 text-body-sm',
                    'text-neutral-800 hover:bg-neutral-50 dark:border-neutral-600 dark:text-neutral-100 dark:hover:bg-neutral-800',
                  )}
                >
                  <LayoutGrid className="size-3.5" />
                  {t('wms.layout.open')}
                </Link>
              </div>
            ) : null}
            <WmsLocationsPanel warehouse={selectedWh} />
          </div>
        </div>
      ) : (
        <DataTable
          rows={active}
          columns={locationColumns}
          rowKey={(w) => w.id}
          pageSize={50}
          aria-label={t('products.locations.title')}
        />
      )}

      {archived.length && !boutiqueMode ? (
        <details className="mt-3 text-body-sm text-neutral-500 dark:text-neutral-400">
          <summary className="cursor-pointer">{t('products.locations.archivedList')}</summary>
          <ul className="mt-2 space-y-1.5">
            {archived.map((w) => (
              <li key={w.id} className="flex items-center justify-between gap-2">
                <span>{w.name}</span>
                {canManage ? (
                  <Button type="button" variant="ghost" size="sm" onClick={() => void restore(w)}>
                    <RotateCcw className="size-3.5" />
                    {t('products.locations.restore')}
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        </details>
      ) : null}

      {boutiqueMode && mappings.length ? (
        <div className={cn(px.card, 'mt-4 px-4 py-3.5')}>
          <h2 className="mb-2 text-body-md text-neutral-900 dark:text-neutral-50">
            {t('products.locations.mappingTitle')}
          </h2>
          <ul className="divide-y divide-neutral-100 dark:divide-neutral-800">
            {mappings.map((m) => (
              <li key={m.locationId} className="flex flex-wrap items-start justify-between gap-2 py-2">
                <div className="min-w-0">
                  <div className="text-body-md text-neutral-900 dark:text-neutral-100">{m.locationName}</div>
                  {m.locationAddress ? (
                    <p className="mt-0.5 text-body-sm text-neutral-500 dark:text-neutral-400">{m.locationAddress}</p>
                  ) : null}
                </div>
                <div className="text-body-sm text-neutral-600 dark:text-neutral-300">
                  {m.warehouseName ? (
                    <>
                      <span className="font-medium text-neutral-800 dark:text-neutral-100">→ {m.warehouseName}</span>
                      {m.warehouseIsDefault ? (
                        <span className="ms-1.5 text-primary">{t('products.locations.default')}</span>
                      ) : null}
                      {m.warehouseActive === false ? (
                        <span className="ms-1.5 text-neutral-400">{t('products.locations.inactive')}</span>
                      ) : null}
                      {m.externalLocationMissing ? (
                        <span className="ms-1.5 font-medium text-amber-700 dark:text-amber-300">
                          {t('products.locations.channelDeleted')}
                        </span>
                      ) : null}
                    </>
                  ) : (
                    <span className="text-amber-600">{t('products.locations.unlinked')}</span>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <p className="mt-4 text-body-sm text-neutral-500 dark:text-neutral-400">
        {t('products.locations.settingsLink')}
      </p>

      {/* Choix de l’emplacement par défaut */}
      <Modal open={defaultOpen} onOpenChange={setDefaultOpen}>
        <ModalContent size="sm">
          <ModalHeader
            icon={<Star className="size-4" strokeWidth={2} />}
            title={t('products.locations.chooseDefault')}
            description={t('products.locations.chooseDefaultDesc')}
            onClose={() => setDefaultOpen(false)}
          />
          <ModalBody>
            {active.map((w) => (
              <label
                key={w.id}
                className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-neutral-200 px-3 py-2.5 dark:border-neutral-700"
              >
                <input
                  type="radio"
                  name="default-location"
                  checked={defaultChoice === w.id}
                  onChange={() => setDefaultChoice(w.id)}
                  className="size-4 accent-neutral-900 dark:accent-white"
                />
                <span className="min-w-0">
                  <span className="block truncate text-body-md text-neutral-900 dark:text-neutral-50">
                    {w.name}
                  </span>
                  <span className="block truncate text-label-sm text-neutral-500 dark:text-neutral-400">
                    {[govLabel(w.governorate), w.city].filter(Boolean).join(' · ')}
                  </span>
                </span>
              </label>
            ))}
          </ModalBody>
          <ModalFooter
            cancelLabel={t('common.cancel')}
            onCancel={() => setDefaultOpen(false)}
            confirmLabel={t('products.locations.saveDefault')}
            confirmDisabled={!defaultChoice}
            onConfirm={() => void submitDefault()}
          />
        </ModalContent>
      </Modal>

      {/* Éditeur d’emplacement (même logique que l’ancien Réglages → Inventaire) */}
      <Modal open={editor !== null} onOpenChange={(open) => { if (!open) setEditor(null) }}>
        <ModalContent size="md">
          <ModalHeader
            icon={<Warehouse className="size-4" strokeWidth={2} />}
            title={editor?.id ? t('products.locations.edit') : t('products.locations.new')}
            description={t('products.locations.editorDesc')}
            onClose={() => setEditor(null)}
          />
          <ModalBody>
            {channelLockedEditor ? (
              <div className="rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2.5 dark:border-neutral-700 dark:bg-neutral-900/50">
                <div className="text-body-md text-neutral-900 dark:text-neutral-100">{editor?.name}</div>
                <p className="mt-0.5 text-label-sm text-neutral-500 dark:text-neutral-400">
                  {[govLabel(editor?.governorate), editor?.city, editor?.address].filter(Boolean).join(' · ')}
                </p>
              </div>
            ) : (
              <>
                <div>
                  <ModalFieldLabel htmlFor="loc-name">{t('products.locations.form.name')}</ModalFieldLabel>
                  <input
                    id="loc-name"
                    value={editor?.name ?? ''}
                    onChange={(e) => setEditor((p) => (p ? { ...p, name: e.target.value } : p))}
                    className={px.input}
                  />
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <ModalFieldLabel>{t('products.locations.form.governorate')}</ModalFieldLabel>
                    <Select
                      value={editor?.governorate || '__none__'}
                      onValueChange={(v) =>
                        setEditor((p) => (p ? { ...p, governorate: v === '__none__' ? '' : v } : p))
                      }
                    >
                      <SelectTrigger className="h-9 w-full">
                        <SelectValue placeholder={t('products.locations.form.choose')} />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__none__">{t('products.locations.form.choose')}</SelectItem>
                        {editor?.governorate &&
                        !(TN_GOVERNORATES as readonly string[]).includes(editor.governorate) ? (
                          <SelectItem value={editor.governorate}>{govLabel(editor.governorate)}</SelectItem>
                        ) : null}
                        {TN_GOVERNORATES.map((g) => (
                          <SelectItem key={g} value={g}>
                            {govLabel(g)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <ModalFieldLabel htmlFor="loc-city">{t('address.delegation')}</ModalFieldLabel>
                    <DelegationCombobox
                      id="loc-city"
                      overlay
                      governorate={editor?.governorate ?? ''}
                      value={editor?.city ?? ''}
                      onChange={(name) => setEditor((p) => (p ? { ...p, city: name } : p))}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <ModalFieldLabel htmlFor="loc-address">
                      {t('products.locations.form.address')}
                      <span className="ms-1 font-normal text-neutral-500">({t('address.optional')})</span>
                    </ModalFieldLabel>
                    <input
                      id="loc-address"
                      value={editor?.address ?? ''}
                      onChange={(e) => setEditor((p) => (p ? { ...p, address: e.target.value } : p))}
                      className={px.input}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <ModalFieldLabel htmlFor="loc-phone">{t('products.locations.form.phone')}</ModalFieldLabel>
                    <input
                      id="loc-phone"
                      value={editor?.phone ?? ''}
                      onChange={(e) => setEditor((p) => (p ? { ...p, phone: e.target.value } : p))}
                      className={px.input}
                      dir="ltr"
                    />
                  </div>
                </div>
              </>
            )}

            <div className="space-y-1 border-t border-neutral-100 pt-3 dark:border-neutral-800">
              <div className="flex items-center justify-between gap-4 py-2">
                <div className="min-w-0">
                  <div className="text-body-md text-neutral-800 dark:text-neutral-100">
                    {t('products.locations.form.useAsSender')}
                  </div>
                </div>
                <Switch
                  checked={Boolean(editor?.useAsSender)}
                  onCheckedChange={(v) => setEditor((p) => (p ? { ...p, useAsSender: v } : p))}
                  aria-label={t('products.locations.form.useAsSender')}
                />
              </div>
              <div className="flex items-center justify-between gap-4 py-2">
                <div className="min-w-0">
                  <div className="text-body-md text-neutral-800 dark:text-neutral-100">
                    {t('products.locations.form.isDefault')}
                  </div>
                </div>
                <Switch
                  checked={Boolean(editor?.isDefault)}
                  onCheckedChange={(v) => setEditor((p) => (p ? { ...p, isDefault: v } : p))}
                  aria-label={t('products.locations.form.isDefault')}
                />
              </div>
              <div className="flex items-center justify-between gap-4 py-2">
                <div className="min-w-0">
                  <div className="text-body-md text-neutral-800 dark:text-neutral-100">
                    {t('products.locations.form.active')}
                  </div>
                  <p className="mt-0.5 text-body-sm text-neutral-500 dark:text-neutral-400">
                    {t('products.locations.onlineHelp')}
                  </p>
                </div>
                <Switch
                  checked={editor?.active !== false}
                  onCheckedChange={(v) => setEditor((p) => (p ? { ...p, active: v } : p))}
                  aria-label={t('products.locations.form.active')}
                />
              </div>
            </div>

            {edError ? <ModalFieldHelp error>{edError}</ModalFieldHelp> : null}
          </ModalBody>
          <ModalFooter
            cancelLabel={t('common.cancel')}
            onCancel={() => setEditor(null)}
            confirmLabel={editor?.id ? t('products.locations.saveLocation') : t('products.locations.createLocation')}
            confirmDisabled={
              edBusy ||
              (channelLockedEditor
                ? false
                : !editor?.name?.trim() ||
                  !editor?.governorate?.trim() ||
                  !editor?.city?.trim())
            }
            confirmLoading={edBusy}
            onConfirm={() => void submitEditor()}
          />
        </ModalContent>
      </Modal>

      <ProductsToast toast={toast} onDismiss={dismiss} />
    </div>
  )
}
