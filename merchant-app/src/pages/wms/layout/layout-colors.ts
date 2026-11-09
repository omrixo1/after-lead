import type { LayoutElementKind } from '@afterlead/shared'

/** Pastel / solid fills for the redesigned designer (CSS vars preferred on canvas via hex). */
export const ZONE_FILL: Record<string, string> = {
  RECEIVING: 'rgba(59, 130, 246, 0.14)',
  QUALITY_CHECK: 'rgba(168, 85, 247, 0.14)',
  STORAGE: 'rgba(16, 185, 129, 0.14)',
  PICKING: 'rgba(34, 197, 94, 0.14)',
  PACKING: 'rgba(245, 158, 11, 0.14)',
  SHIPPING: 'rgba(249, 115, 22, 0.14)',
  RETURNS_QC: 'rgba(236, 72, 153, 0.12)',
  QUARANTINE: 'rgba(239, 68, 68, 0.12)',
  STAGING: 'rgba(100, 116, 139, 0.12)',
  SCRAP: 'rgba(113, 113, 122, 0.14)',
}

export const KIND_FILL: Partial<Record<LayoutElementKind, string>> = {
  WALL: '#2f3540',
  DOOR: 'rgba(120, 113, 108, 0.55)',
  COLUMN: 'rgba(82, 82, 91, 0.65)',
  NO_GO: 'rgba(244, 63, 94, 0.18)',
  RACK: '#5b8def',
  PALLET_RACK: '#4f6fd8',
  FLOOR_BULK: '#2aa89a',
  BIN_WALL: '#0e9bb5',
}

export const KIND_FILL_BOTTOM: Partial<Record<LayoutElementKind, string>> = {
  RACK: '#3b6fd4',
  PALLET_RACK: '#3a55b8',
  FLOOR_BULK: '#1f8a7e',
  BIN_WALL: '#0a7d93',
}

export const LEGEND_SWATCHES: Array<{ id: string; color: string; labelKey: string }> = [
  { id: 'storage', color: 'rgba(16, 185, 129, 0.55)', labelKey: 'wms.layout.group.areas' },
  { id: 'rack', color: '#5b8def', labelKey: 'wms.layout.tool.rack' },
  { id: 'pallet', color: '#4f6fd8', labelKey: 'wms.layout.tool.pallet' },
  { id: 'bulk', color: '#2aa89a', labelKey: 'wms.layout.tool.bulk' },
  { id: 'bin', color: '#0e9bb5', labelKey: 'wms.layout.tool.binWall' },
  { id: 'structure', color: '#64748b', labelKey: 'wms.layout.group.structure' },
]

export function fillFor(el: {
  kind: string
  zoneType?: string | null
  config?: Record<string, unknown> | null
}) {
  if (el.kind === 'ZONE') {
    const custom = el.config?.color
    if (typeof custom === 'string' && custom) return custom
    return ZONE_FILL[el.zoneType ?? 'STORAGE'] ?? ZONE_FILL.STORAGE!
  }
  const cfg = el.config ?? {}
  if (el.kind === 'DOOR' && cfg.role === 'ENTRANCE') {
    return 'rgba(240, 90, 40, 0.92)'
  }
  return KIND_FILL[el.kind as LayoutElementKind] ?? 'rgba(100, 116, 139, 0.4)'
}

export function fillBottomFor(kind: string): string | null {
  return KIND_FILL_BOTTOM[kind as LayoutElementKind] ?? null
}
