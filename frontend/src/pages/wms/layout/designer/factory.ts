import {
  LAYOUT_ENTRANCE_ROLE,
  LAYOUT_STORAGE_KINDS,
  type LayoutElementDto,
} from '@afterlead/shared'

import { DESIGNER_ZONE_TYPE } from '@/pages/wms/layout/layout-palette-items'
import { ensureZonePoints } from '@/pages/wms/layout/layout-geo'
import { toolById, type DesignerTool } from '@/pages/wms/layout/designer/tools'

export function newClientKey(prefix = 'el') {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
}

export function createElementFromTool(
  tool: DesignerTool,
  at: { x: number; y: number },
  opts?: { defaultBinCapacity?: number; name?: string },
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
    name: opts?.name ?? def.label,
    x: at.x,
    y: at.y,
    width: w,
    height: h,
    rotationDeg: 0,
    zIndex: kind === 'ZONE' ? 0 : def.entrance ? 3 : 2,
    config: {},
  }
  if (LAYOUT_STORAGE_KINDS.includes(kind as (typeof LAYOUT_STORAGE_KINDS)[number])) {
    el.config = {
      aisle: 'A',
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
