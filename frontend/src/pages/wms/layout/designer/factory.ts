import {
  LAYOUT_ENTRANCE_ROLE,
  LAYOUT_STORAGE_KINDS,
  type LayoutElementDto,
} from '@afterlead/shared'

import type { MessageKey } from '@/lib/i18n'
import { DESIGNER_ZONE_TYPE } from '@/pages/wms/layout/layout-palette-items'
import { ensureZonePoints } from '@/pages/wms/layout/layout-geo'
import { toolById, type DesignerTool } from '@/pages/wms/layout/designer/tools'
import { nextFreeAisleLetter, rackDisplayName } from '@/pages/wms/layout/designer/rackNaming'

type TFn = (key: MessageKey, vars?: Record<string, string | number>) => string

export function newClientKey(prefix = 'el') {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
}

function defaultNameForTool(tool: DesignerTool, t?: TFn): string {
  if (!t) {
    const fallback: Record<string, string> = {
      area_rect: 'Storage area',
      area_poly: 'Storage area',
      entrance: 'Entrance / dock',
      wall: 'Wall',
      door: 'Door',
      column: 'Column',
      bulk: 'Bulk',
      bin_wall: 'Bin wall',
      pallet_rack: 'Pallet rack',
      rack: 'Rack',
    }
    return fallback[tool] ?? tool
  }
  if (tool === 'area_rect' || tool === 'area_poly') return t('wms.layout.name.storage')
  if (tool === 'entrance') return t('wms.layout.name.entrance')
  if (tool === 'wall') return t('wms.layout.name.wall')
  if (tool === 'door') return t('wms.layout.name.door')
  if (tool === 'column') return t('wms.layout.name.column')
  if (tool === 'bulk') return t('wms.layout.name.bulk')
  if (tool === 'bin_wall') return t('wms.layout.name.binWall')
  if (tool === 'pallet_rack') return t('wms.layout.name.pallet')
  if (tool === 'rack') return t('wms.layout.name.rack', { letter: 'A' })
  return t(toolById(tool).labelKey)
}

export function createElementFromTool(
  tool: DesignerTool,
  at: { x: number; y: number },
  opts?: {
    defaultBinCapacity?: number
    name?: string
    existing?: LayoutElementDto[]
    t?: TFn
  },
): LayoutElementDto | null {
  const def = toolById(tool)
  if (!def.kind && tool !== 'area_rect' && tool !== 'area_poly') return null
  const w = def.defaultW ?? 2
  const h = def.defaultH ?? 1
  const kind = def.kind ?? 'ZONE'
  let el: LayoutElementDto = {
    clientKey: newClientKey(),
    kind,
    zoneType: kind === 'ZONE' ? DESIGNER_ZONE_TYPE : null,
    name: opts?.name ?? defaultNameForTool(tool, opts?.t),
    x: at.x,
    y: at.y,
    width: w,
    height: h,
    rotationDeg: 0,
    zIndex: kind === 'ZONE' ? 0 : def.entrance ? 3 : 2,
    config: {},
  }
  if (LAYOUT_STORAGE_KINDS.includes(kind as (typeof LAYOUT_STORAGE_KINDS)[number])) {
    const aisle = nextFreeAisleLetter(opts?.existing ?? [])
    el.name = opts?.name ?? rackDisplayName(aisle, opts?.t)
    el.config = {
      aisle,
      bayCount: kind === 'FLOOR_BULK' ? 1 : 4,
      levelCount: kind === 'FLOOR_BULK' ? 1 : 3,
      positionsPerLevel: 1,
      pickable: true,
      capacity: opts?.defaultBinCapacity ?? 10,
    }
  } else if (def.entrance) {
    el.config = { role: LAYOUT_ENTRANCE_ROLE }
  } else if (kind === 'ZONE') {
    el.config = { color: 'rgba(16, 185, 129, 0.2)' }
    el = ensureZonePoints(el)
  }
  return el
}

export function nextLetter(letter: string, offset: number): string {
  const base = (letter || 'A').toUpperCase()
  const code = base.charCodeAt(0)
  if (code >= 65 && code <= 90) return String.fromCharCode(65 + ((code - 65 + offset) % 26))
  return `${base}${offset + 1}`
}
