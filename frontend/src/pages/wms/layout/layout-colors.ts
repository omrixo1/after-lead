import type { LayoutElementKind } from '@afterlead/shared'

export const ZONE_FILL: Record<string, string> = {
  RECEIVING: 'rgba(59, 130, 246, 0.18)',
  QUALITY_CHECK: 'rgba(168, 85, 247, 0.18)',
  STORAGE: 'rgba(16, 185, 129, 0.16)',
  PICKING: 'rgba(34, 197, 94, 0.18)',
  PACKING: 'rgba(245, 158, 11, 0.18)',
  SHIPPING: 'rgba(249, 115, 22, 0.18)',
  RETURNS_QC: 'rgba(236, 72, 153, 0.16)',
  QUARANTINE: 'rgba(239, 68, 68, 0.16)',
  STAGING: 'rgba(100, 116, 139, 0.16)',
  SCRAP: 'rgba(113, 113, 122, 0.2)',
}

export const KIND_FILL: Partial<Record<LayoutElementKind, string>> = {
  WALL: 'rgba(64, 64, 64, 0.85)',
  DOOR: 'rgba(120, 113, 108, 0.55)',
  COLUMN: 'rgba(82, 82, 91, 0.7)',
  NO_GO: 'rgba(244, 63, 94, 0.25)',
  RACK: 'rgba(37, 99, 235, 0.55)',
  PALLET_RACK: 'rgba(29, 78, 216, 0.6)',
  FLOOR_BULK: 'rgba(13, 148, 136, 0.45)',
  BIN_WALL: 'rgba(8, 145, 178, 0.5)',
}

export function fillFor(el: {
  kind: string
  zoneType?: string | null
  config?: Record<string, unknown> | null
}) {
  if (el.kind === 'ZONE') {
    const custom = el.config?.color
    if (typeof custom === 'string' && custom) return custom
    return ZONE_FILL[el.zoneType ?? 'STORAGE'] ?? 'rgba(16, 185, 129, 0.16)'
  }
  const cfg = el.config ?? {}
  if (el.kind === 'DOOR' && cfg.role === 'ENTRANCE') {
    return 'rgba(249, 115, 22, 0.85)'
  }
  return KIND_FILL[el.kind as LayoutElementKind] ?? 'rgba(100, 116, 139, 0.4)'
}
