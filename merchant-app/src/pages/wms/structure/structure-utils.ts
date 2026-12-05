import { useEffect, useState, useSyncExternalStore, type ComponentType } from 'react'
import { Archive, Boxes, Grid3x3, Layers, Lock, Shapes, Shirt, Snowflake, Square, Undo2 } from 'lucide-react'
import type { StructureBinFill, StructureRowFill, WarehouseRackType } from '@afterlead/shared'
import { toast } from '@afterlead/ui'

import { useAuth } from '@/auth/auth-context'
import { ApiError } from '@/lib/api'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { printWmsLocationLabels } from '@/lib/inventory-api'
import { downloadPdfBlob } from '@/lib/shipping-api'
import { useMyAccess } from '@/lib/use-my-access'

/** Managers (owner / admin) with the structure or adjust permission. */
export function useCanEditStructure() {
  const { token, user } = useAuth()
  const { access, can } = useMyAccess(token)
  const manager = user?.membershipRole === 'OWNER' || user?.membershipRole === 'TENANT_ADMIN'
  return Boolean(manager && (!access || access.isAdmin || can('wms.layout') || can('inventory.adjust')))
}

export { useWmsWarehouse } from '@/lib/use-wms-warehouse'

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
  CLOTHING_RAIL: {
    icon: Shirt,
    label: 'wms.structure.rackType.CLOTHING_RAIL',
    hint: 'wms.structure.rackType.CLOTHING_RAIL.hint',
  },
  DRAWER_CABINET: {
    icon: Archive,
    label: 'wms.structure.rackType.DRAWER_CABINET',
    hint: 'wms.structure.rackType.DRAWER_CABINET.hint',
  },
  COLD_STORAGE: {
    icon: Snowflake,
    label: 'wms.structure.rackType.COLD_STORAGE',
    hint: 'wms.structure.rackType.COLD_STORAGE.hint',
  },
  SECURE_CAGE: {
    icon: Lock,
    label: 'wms.structure.rackType.SECURE_CAGE',
    hint: 'wms.structure.rackType.SECURE_CAGE.hint',
  },
  RETURNS_AREA: {
    icon: Undo2,
    label: 'wms.structure.rackType.RETURNS_AREA',
    hint: 'wms.structure.rackType.RETURNS_AREA.hint',
  },
  CUSTOM: { icon: Shapes, label: 'wms.structure.rackType.CUSTOM', hint: 'wms.structure.rackType.CUSTOM.hint' },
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
  'ORGANIZE_CONFLICT',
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

const LABEL_FORMAT_EVENT = 'erp:wms-label-format'

function readLabelFormat(): LabelFormat {
  try {
    const v = localStorage.getItem(LABEL_FORMAT_KEY)
    return v && (LABEL_FORMATS as readonly string[]).includes(v) ? (v as LabelFormat) : '50x30'
  } catch {
    return '50x30'
  }
}

function subscribeLabelFormat(cb: () => void) {
  window.addEventListener(LABEL_FORMAT_EVENT, cb)
  window.addEventListener('storage', cb)
  return () => {
    window.removeEventListener(LABEL_FORMAT_EVENT, cb)
    window.removeEventListener('storage', cb)
  }
}

/** Default location label size, shared by the print dialog and the page menu. */
export function useLabelFormat() {
  const format = useSyncExternalStore(subscribeLabelFormat, readLabelFormat, (): LabelFormat => '50x30')
  const update = (next: LabelFormat) => {
    try {
      localStorage.setItem(LABEL_FORMAT_KEY, next)
    } catch {
      /* private mode */
    }
    window.dispatchEvent(new Event(LABEL_FORMAT_EVENT))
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
