import type { LayoutElementKind } from '@afterlead/shared'

export type DesignerTool =
  | 'select'
  | 'pan'
  | 'room'
  | 'wall'
  | 'area_rect'
  | 'area_poly'
  | 'rack'
  | 'pallet_rack'
  | 'bulk'
  | 'bin_wall'
  | 'door'
  | 'column'
  | 'entrance'
  | 'measure'

export type ToolDef = {
  id: DesignerTool
  label: string
  shortcut: string
  group: 'nav' | 'draw' | 'storage' | 'structure' | 'measure'
  kind?: LayoutElementKind
  entrance?: boolean
  zoneRect?: boolean
  zonePoly?: boolean
  defaultW?: number
  defaultH?: number
}

export const DESIGNER_TOOLS: ToolDef[] = [
  { id: 'select', label: 'Select', shortcut: 'V', group: 'nav' },
  { id: 'pan', label: 'Pan', shortcut: 'H', group: 'nav' },
  { id: 'room', label: 'Room outline', shortcut: 'O', group: 'draw' },
  { id: 'wall', label: 'Wall', shortcut: 'W', group: 'structure', kind: 'WALL', defaultW: 4, defaultH: 0.2 },
  {
    id: 'area_rect',
    label: 'Storage area',
    shortcut: 'A',
    group: 'draw',
    kind: 'ZONE',
    zoneRect: true,
    defaultW: 6,
    defaultH: 4,
  },
  {
    id: 'area_poly',
    label: 'Storage polygon',
    shortcut: 'P',
    group: 'draw',
    kind: 'ZONE',
    zonePoly: true,
  },
  { id: 'rack', label: 'Rack', shortcut: 'R', group: 'storage', kind: 'RACK', defaultW: 5, defaultH: 0.9 },
  {
    id: 'pallet_rack',
    label: 'Pallet rack',
    shortcut: '',
    group: 'storage',
    kind: 'PALLET_RACK',
    defaultW: 5.5,
    defaultH: 1.1,
  },
  {
    id: 'bulk',
    label: 'Bulk',
    shortcut: '',
    group: 'storage',
    kind: 'FLOOR_BULK',
    defaultW: 3,
    defaultH: 3,
  },
  {
    id: 'bin_wall',
    label: 'Bin wall',
    shortcut: '',
    group: 'storage',
    kind: 'BIN_WALL',
    defaultW: 3,
    defaultH: 0.6,
  },
  { id: 'door', label: 'Door', shortcut: 'D', group: 'structure', kind: 'DOOR', defaultW: 1.2, defaultH: 0.4 },
  {
    id: 'column',
    label: 'Column',
    shortcut: 'C',
    group: 'structure',
    kind: 'COLUMN',
    defaultW: 0.6,
    defaultH: 0.6,
  },
  {
    id: 'entrance',
    label: 'Entrance / dock',
    shortcut: 'E',
    group: 'structure',
    kind: 'DOOR',
    entrance: true,
    defaultW: 0.8,
    defaultH: 0.8,
  },
  { id: 'measure', label: 'Measure', shortcut: 'M', group: 'measure' },
]

export function toolByShortcut(key: string): ToolDef | undefined {
  const k = key.toUpperCase()
  return DESIGNER_TOOLS.find((t) => t.shortcut === k)
}

export function toolById(id: DesignerTool): ToolDef {
  return DESIGNER_TOOLS.find((t) => t.id === id) ?? DESIGNER_TOOLS[0]!
}

/** Placement tools that create one element then (usually) return to Select. */
export function isPlacementTool(tool: DesignerTool): boolean {
  return ![
    'select',
    'pan',
    'room',
    'area_poly',
    'measure',
  ].includes(tool)
}
