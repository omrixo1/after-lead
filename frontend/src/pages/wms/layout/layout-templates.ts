import type { LayoutElementDto, LayoutSnapshotDto } from '@afterlead/shared'
import { DEFAULT_LAYOUT_NAMING_RULE } from '@afterlead/shared'

function key(prefix: string) {
  return `${prefix}-${Math.random().toString(36).slice(2, 9)}`
}

export type LayoutTemplateId =
  | 'blank'
  | 'stockroom'
  | 'l_shape'
  | 'ecommerce_300'
  | 'fulfillment_900'

export type LayoutTemplate = {
  id: LayoutTemplateId
  widthM: number
  heightM: number
  namingRule: string
  snapshot: LayoutSnapshotDto
}

function zone(
  partial: Omit<LayoutElementDto, 'kind' | 'clientKey'> & { clientKey?: string },
): LayoutElementDto {
  return { kind: 'ZONE', clientKey: partial.clientKey ?? key('z'), ...partial }
}

function rack(
  partial: Partial<LayoutElementDto> &
    Pick<LayoutElementDto, 'x' | 'y' | 'width' | 'height'> & {
      zoneType?: string
      name?: string
      config?: LayoutElementDto['config']
    },
): LayoutElementDto {
  return {
    kind: partial.kind ?? 'RACK',
    clientKey: partial.clientKey ?? key('r'),
    x: partial.x,
    y: partial.y,
    width: partial.width,
    height: partial.height,
    zoneType: partial.zoneType,
    name: partial.name,
    config: partial.config,
    rotationDeg: partial.rotationDeg,
    zIndex: partial.zIndex,
    locationMap: partial.locationMap,
  }
}

/** Small stockroom ~12×8 m */
export const TEMPLATE_STOCKROOM: LayoutTemplate = {
  id: 'stockroom',
  widthM: 12,
  heightM: 8,
  namingRule: DEFAULT_LAYOUT_NAMING_RULE,
  snapshot: {
    elements: [
      zone({ zoneType: 'RECEIVING', name: 'Receiving', x: 0.2, y: 0.2, width: 3.5, height: 2.5 }),
      zone({ zoneType: 'PACKING', name: 'Packing', x: 4, y: 0.2, width: 3.5, height: 2.5 }),
      zone({ zoneType: 'SHIPPING', name: 'Shipping', x: 8, y: 0.2, width: 3.6, height: 2.5 }),
      zone({ zoneType: 'STORAGE', name: 'Storage', x: 0.2, y: 3, width: 11.4, height: 4.6 }),
      rack({
        zoneType: 'STORAGE',
        name: 'Rack A',
        x: 0.5,
        y: 3.5,
        width: 5,
        height: 0.9,
        config: { aisle: 'A', bayCount: 5, levelCount: 3, positionsPerLevel: 1, pickable: true },
      }),
      rack({
        zoneType: 'STORAGE',
        name: 'Rack B',
        x: 6,
        y: 3.5,
        width: 5,
        height: 0.9,
        config: { aisle: 'B', bayCount: 5, levelCount: 3, positionsPerLevel: 1, pickable: true },
      }),
    ],
    meta: {
      template: 'stockroom',
      room: {
        points: [
          { x: 0, y: 0 },
          { x: 12, y: 0 },
          { x: 12, y: 8 },
          { x: 0, y: 8 },
        ],
      },
    },
  },
}

/** L-shaped warehouse demo */
export const TEMPLATE_L_SHAPE: LayoutTemplate = {
  id: 'l_shape',
  widthM: 20,
  heightM: 15,
  namingRule: DEFAULT_LAYOUT_NAMING_RULE,
  snapshot: {
    elements: [
      {
        ...zone({
          zoneType: 'RECEIVING',
          name: 'Receiving',
          x: 0.3,
          y: 0.3,
          width: 6,
          height: 4,
        }),
        points: [
          { x: 0.3, y: 0.3 },
          { x: 6.3, y: 0.3 },
          { x: 6.3, y: 4.3 },
          { x: 0.3, y: 4.3 },
        ],
      },
      {
        clientKey: 'z-tri',
        kind: 'ZONE',
        zoneType: 'PACKING',
        name: 'Pack triangle',
        x: 11,
        y: 0.5,
        width: 8,
        height: 6,
        points: [
          { x: 15, y: 0.5 },
          { x: 19, y: 6.5 },
          { x: 11, y: 6.5 },
        ],
      },
      zone({ zoneType: 'SHIPPING', name: 'Shipping', x: 0.3, y: 9, width: 5, height: 5 }),
      zone({ zoneType: 'STORAGE', name: 'Storage', x: 0.5, y: 5, width: 9, height: 2.5 }),
      rack({
        zoneType: 'STORAGE',
        name: 'Rack A',
        x: 1,
        y: 5.5,
        width: 4,
        height: 0.9,
        rotationDeg: 15,
        config: { aisle: 'A', bayCount: 4, levelCount: 3, positionsPerLevel: 1, pickable: true },
      }),
      rack({
        zoneType: 'STORAGE',
        name: 'Rack B',
        x: 5.5,
        y: 5.4,
        width: 3.5,
        height: 0.9,
        rotationDeg: -20,
        config: { aisle: 'B', bayCount: 3, levelCount: 3, positionsPerLevel: 1, pickable: true },
      }),
    ],
    meta: {
      template: 'l_shape',
      room: {
        points: [
          { x: 0, y: 0 },
          { x: 20, y: 0 },
          { x: 20, y: 8 },
          { x: 10, y: 8 },
          { x: 10, y: 15 },
          { x: 0, y: 15 },
        ],
      },
    },
  },
}

/** ~300 m² e-commerce (~20×15) */
export const TEMPLATE_ECOM_300: LayoutTemplate = {
  id: 'ecommerce_300',
  widthM: 20,
  heightM: 15,
  namingRule: DEFAULT_LAYOUT_NAMING_RULE,
  snapshot: {
    elements: [
      zone({ zoneType: 'RECEIVING', name: 'Receiving', x: 0.3, y: 0.3, width: 5, height: 4 }),
      zone({ zoneType: 'QUALITY_CHECK', name: 'QC', x: 5.5, y: 0.3, width: 3, height: 4 }),
      zone({ zoneType: 'PACKING', name: 'Packing', x: 9, y: 0.3, width: 5, height: 4 }),
      zone({ zoneType: 'SHIPPING', name: 'Dispatch', x: 14.5, y: 0.3, width: 5.2, height: 4 }),
      zone({ zoneType: 'STORAGE', name: 'Storage', x: 0.3, y: 4.8, width: 19.4, height: 9.8 }),
      ...[0, 1, 2, 3].flatMap((row) =>
        [0, 1, 2].map((col) =>
          rack({
            zoneType: 'STORAGE',
            name: `R${row + 1}${col + 1}`,
            x: 0.8 + col * 6.2,
            y: 5.4 + row * 2.2,
            width: 5.5,
            height: 0.85,
            config: {
              aisle: String.fromCharCode(65 + row * 3 + col),
              bayCount: 6,
              levelCount: 4,
              positionsPerLevel: 1,
              pickable: true,
            },
          }),
        ),
      ),
    ],
    meta: { template: 'ecommerce_300' },
  },
}

/** ~900 m² FC (~36×25) */
export const TEMPLATE_FC_900: LayoutTemplate = {
  id: 'fulfillment_900',
  widthM: 36,
  heightM: 25,
  namingRule: DEFAULT_LAYOUT_NAMING_RULE,
  snapshot: {
    elements: [
      zone({ zoneType: 'RECEIVING', name: 'Receiving', x: 0.5, y: 0.5, width: 8, height: 5 }),
      zone({ zoneType: 'QUALITY_CHECK', name: 'QC', x: 9, y: 0.5, width: 4, height: 5 }),
      zone({ zoneType: 'PACKING', name: 'Packing', x: 14, y: 0.5, width: 10, height: 5 }),
      zone({ zoneType: 'SHIPPING', name: 'Shipping dock', x: 25, y: 0.5, width: 10.5, height: 5 }),
      zone({ zoneType: 'RETURNS_QC', name: 'Returns', x: 0.5, y: 6, width: 5, height: 4 }),
      zone({ zoneType: 'QUARANTINE', name: 'Quarantine', x: 6, y: 6, width: 4, height: 4 }),
      zone({ zoneType: 'STORAGE', name: 'Storage', x: 0.5, y: 10.5, width: 35, height: 14 }),
      ...Array.from({ length: 5 }, (_, row) =>
        Array.from({ length: 5 }, (_, col) =>
          rack({
            kind: col % 2 === 0 ? 'PALLET_RACK' : 'RACK',
            zoneType: 'STORAGE',
            name: `Aisle ${String.fromCharCode(65 + row)}${col + 1}`,
            x: 1 + col * 7,
            y: 11.2 + row * 2.5,
            width: 6.2,
            height: col % 2 === 0 ? 1.1 : 0.85,
            config: {
              aisle: `${String.fromCharCode(65 + row)}${col + 1}`,
              bayCount: col % 2 === 0 ? 4 : 8,
              levelCount: col % 2 === 0 ? 3 : 5,
              positionsPerLevel: 1,
              pickable: true,
            },
          }),
        ),
      ).flat(),
    ],
    meta: { template: 'fulfillment_900' },
  },
}

export const TEMPLATE_BLANK: LayoutTemplate = {
  id: 'blank',
  widthM: 20,
  heightM: 15,
  namingRule: DEFAULT_LAYOUT_NAMING_RULE,
  snapshot: { elements: [], meta: { template: 'blank' } },
}

export const LAYOUT_TEMPLATES: LayoutTemplate[] = [
  TEMPLATE_BLANK,
  TEMPLATE_STOCKROOM,
  TEMPLATE_L_SHAPE,
  TEMPLATE_ECOM_300,
  TEMPLATE_FC_900,
]
