import { useEffect, useMemo, useState, type ComponentType } from 'react'
import { Boxes, Grid3x3, Layers, Square } from 'lucide-react'
import type { StructureBinFill, StructureRowFill, WarehouseRackType } from '@afterlead/shared'
import { toast } from '@afterlead/ui'

import { useAuth } from '@/auth/auth-context'
import { ApiError } from '@/lib/api'
import { useWarehousesQuery } from '@/lib/config-queries'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { printWmsLocationLabels } from '@/lib/inventory-api'
import { downloadPdfBlob } from '@/lib/shipping-api'
import { useMyAccess } from '@/lib/use-my-access'
import { useQueryScope } from '@/lib/use-query-scope'
import { isWmsWarehouse, pickDefaultWarehouseId, WMS_WAREHOUSE_EVENT } from '@/lib/wms-warehouse'

/** Managers (owner / admin) with the structure or adjust permission. */
export function useCanEditStructure() {
  const { token, user } = useAuth()
  const { access, can } = useMyAccess(token)
  const manager = user?.membershipRole === 'OWNER' || user?.membershipRole === 'TENANT_ADMIN'
  return Boolean(manager && (!access || access.isAdmin || can('wms.layout') || can('inventory.adjust')))
}

/** Selected WMS warehouse (sidebar switcher), kept in sync across pages. */
export function useWmsWarehouse() {
  const { token } = useAuth()
  const scope = useQueryScope()
  const query = useWarehousesQuery(token, scope)
  const warehouses = useMemo(() => (query.data ?? []).filter(isWmsWarehouse), [query.data])
  const [picked, setPicked] = useState<string | null>(null)

  useEffect(() => {
    const onChange = (e: Event) => {
      const id = (e as CustomEvent<string>).detail
      if (id) setPicked(id)
    }
    window.addEventListener(WMS_WAREHOUSE_EVENT, onChange)
    return () => window.removeEventListener(WMS_WAREHOUSE_EVENT, onChange)
  }, [])

  const warehouseId =
    picked && warehouses.some((w) => w.id === picked) ? picked : pickDefaultWarehouseId(warehouses)

  return {
    warehouseId,
    warehouse: warehouses.find((w) => w.id === warehouseId) ?? null,
    warehouses,
    loading: query.isLoading,
  }
}

export function useDebounced<T>(value: T, ms = 250): T {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const id = window.setTimeout(() => setDebounced(value), ms)
    return () => window.clearTimeout(id)
  }, [value, ms])
  return debounced
}

export const RACK_TYPE_META: Record<
  WarehouseRackType,
  { icon: ComponentType<{ className?: string }>; label: MessageKey; hint: MessageKey }
> = {
  SHELVING: { icon: Layers, label: 'wms.structure.rackType.SHELVING', hint: 'wms.structure.rackType.SHELVING.hint' },
  PALLET_RACK: {
    icon: Boxes,
    label: 'wms.structure.rackType.PALLET_RACK',
    hint: 'wms.structure.rackType.PALLET_RACK.hint',
  },
  FLOOR_AREA: {
    icon: Square,
    label: 'wms.structure.rackType.FLOOR_AREA',
    hint: 'wms.structure.rackType.FLOOR_AREA.hint',
  },
  BIN_WALL: { icon: Grid3x3, label: 'wms.structure.rackType.BIN_WALL', hint: 'wms.structure.rackType.BIN_WALL.hint' },
}

export const FILL_BAR: Record<StructureRowFill | 'over', string> = {
  empty: 'bg-neutral-300 dark:bg-white/20',
  partial: 'bg-emerald-500',
  full: 'bg-amber-500',
  over: 'bg-rose-500',
}

export const FILL_LABEL: Record<StructureBinFill, MessageKey> = {
  empty: 'wms.structure.fill.empty',
  partial: 'wms.structure.fill.partial',
  full: 'wms.structure.fill.full',
  over: 'wms.structure.fill.over',
}

const KNOWN_ERRORS = new Set([
  'NAMING_RULE_EMPTY',
  'NAMING_RULE_TOO_LONG',
  'NAMING_RULE_UNKNOWN_TOKEN',
  'NAMING_RULE_MISSING_TOKEN',
  'NAMING_RULE_INVALID_CHARS',
  'ZONE_EXISTS',
  'ZONE_NAME_INVALID',
  'AISLE_REQUIRED',
  'AISLE_EXISTS',
  'RACKS_RANGE',
  'LEVELS_RANGE',
  'BINS_RANGE',
  'TOO_MANY',
  'CAPACITY_RANGE',
  'CODE_CONFLICT',
  'CODE_INVALID',
  'SYSTEM_LOCATION',
  'STRUCTURE_REMOVAL_BLOCKED',
  'WAREHOUSE_NOT_WMS',
])

/** Maps API error codes (`RACKS_RANGE`, `CODE_CONFLICT A-01-1-01`) to translated text. */
export function structureErrorMessage(err: unknown, t: (k: MessageKey, v?: Record<string, string | number>) => string) {
  const raw = err instanceof ApiError || err instanceof Error ? err.message : ''
  const [code, ...rest] = raw.trim().split(' ')
  if (code && KNOWN_ERRORS.has(code)) {
    return t(`wms.structure.err.${code}` as MessageKey, { detail: rest.join(' ') })
  }
  return t('wms.structure.err.generic')
}

export const LABEL_FORMATS = ['50x30', '50x25', '100x50', 'A4'] as const
export type LabelFormat = (typeof LABEL_FORMATS)[number]
const LABEL_FORMAT_KEY = 'erp_wms_label_format'

export function useLabelFormat() {
  const [format, setFormat] = useState<LabelFormat>(() => {
    try {
      const v = localStorage.getItem(LABEL_FORMAT_KEY) as LabelFormat | null
      return v && (LABEL_FORMATS as readonly string[]).includes(v) ? v : '50x30'
    } catch {
      return '50x30'
    }
  })
  const update = (next: LabelFormat) => {
    setFormat(next)
    try {
      localStorage.setItem(LABEL_FORMAT_KEY, next)
    } catch {
      /* private mode */
    }
  }
  return [format, update] as const
}

export function usePrintLabels() {
  const { token } = useAuth()
  const { t } = useI18n()
  const [busy, setBusy] = useState(false)
  const print = async (ids: string[], format: LabelFormat, name: string) => {
    if (!token || !ids.length || busy) return
    setBusy(true)
    const id = toast.loading(t('wms.structure.labels.printing', { n: ids.length }))
    try {
      const blob = await printWmsLocationLabels(token, ids, format)
      downloadPdfBlob(blob, `labels-${name}.pdf`)
      toast.update(id, { tone: 'success', message: t('wms.structure.labels.ready', { n: ids.length }) })
    } catch (e) {
      toast.update(id, { tone: 'error', message: structureErrorMessage(e, t) })
    } finally {
      setBusy(false)
    }
  }
  return { print, busy }
}
