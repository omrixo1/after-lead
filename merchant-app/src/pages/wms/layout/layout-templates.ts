import type { LayoutElementDto, LayoutSnapshotDto } from '@afterlead/shared'
import { DEFAULT_LAYOUT_NAMING_RULE, LAYOUT_ENTRANCE_ROLE } from '@afterlead/shared'

import type { MessageKey } from '@/lib/i18n'

type TFn = (key: MessageKey, vars?: Record<string, string | number>) => string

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
  return {
    kind: 'ZONE',
    clientKey: partial.clientKey ?? key('z'),
    zoneType: 'STORAGE',
    ...partial,
    config: {
      color: 'rgba(16, 185, 129, 0.2)',
      ...(partial.config ?? {}),
    },
  }
}

function entrance(x: number, y: number, name: string): LayoutElementDto {
  return {
    kind: 'DOOR',
    clientKey: key('ent'),
    name,
    x,
    y,
    width: 0.8,
    height: 0.8,
    zIndex: 3,
    config: { role: LAYOUT_ENTRANCE_ROLE },
  }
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
    zoneType: partial.zoneType ?? 'STORAGE',
    name: partial.name,
    config: partial.config,
    rotationDeg: partial.rotationDeg,
    zIndex: partial.zIndex,
    locationMap: partial.locationMap,
  }
}

/** Small stockroom ~12×8 m — clean racks, 1.2 m aisles, no overlaps */
const stockroom = (t: TFn): LayoutTemplate => ({
  id: 'stockroom',
  widthM: 12,
  heightM: 8,
  namingRule: DEFAULT_LAYOUT_NAMING_RULE,
  snapshot: {
    elements: [
      zone({ name: t('wms.layout.name.storageShort'), x: 0.3, y: 0.3, width: 11.4, height: 7.4 }),
      entrance(0.2, 3.6, t('wms.layout.name.entrance')),
      rack({
        name: t('wms.layout.name.rack', { letter: 'A' }),
        x: 1,
        y: 1.0,
        width: 10,
        height: 0.9,
        config: { aisle: 'A', bayCount: 5, levelCount: 3, positionsPerLevel: 1, pickable: true },
      }),
      rack({
        name: t('wms.layout.name.rack', { letter: 'B' }),
        x: 1,
        y: 3.1, // 1.0 + 0.9 + 1.2 aisle
        width: 10,
        height: 0.9,
        config: { aisle: 'B', bayCount: 5, levelCount: 3, positionsPerLevel: 1, pickable: true },
      }),
      rack({
        name: t('wms.layout.name.rack', { letter: 'C' }),
        x: 1,
        y: 5.2, // 3.1 + 0.9 + 1.2 aisle
        width: 10,
        height: 0.9,
        config: { aisle: 'C', bayCount: 5, levelCount: 3, positionsPerLevel: 1, pickable: true },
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
})

/** L-shaped warehouse demo */
const lShape = (t: TFn): LayoutTemplate => ({
  id: 'l_shape',
  widthM: 20,
  heightM: 15,
  namingRule: DEFAULT_LAYOUT_NAMING_RULE,
  snapshot: {
    elements: [
      {
        ...zone({
          name: t('wms.layout.name.storageLetter', { letter: 'A' }),
          x: 0.5,
          y: 0.5,
          width: 9,
          height: 7,
        }),
        points: [
          { x: 0.5, y: 0.5 },
          { x: 9.5, y: 0.5 },
          { x: 9.5, y: 7.5 },
          { x: 0.5, y: 7.5 },
        ],
      },
      {
        clientKey: 'z-tri',
        kind: 'ZONE',
        zoneType: 'STORAGE',
        name: t('wms.layout.name.storageLetter', { letter: 'B' }),
        x: 11,
        y: 0.5,
        width: 8,
        height: 6,
        points: [
          { x: 15, y: 0.5 },
          { x: 19, y: 6.5 },
          { x: 11, y: 6.5 },
        ],
        config: { color: 'rgba(14, 165, 233, 0.18)' },
      },
      zone({ name: t('wms.layout.name.storageLetter', { letter: 'C' }), x: 0.5, y: 8.5, width: 9, height: 5.5 }),
      entrance(0.2, 7.2, t('wms.layout.name.entrance')),
      rack({
        name: t('wms.layout.name.rack', { letter: 'A' }),
        x: 1,
        y: 2,
        width: 4,
        height: 0.9,
        rotationDeg: 15,
        config: { aisle: 'A', bayCount: 4, levelCount: 3, positionsPerLevel: 1, pickable: true },
      }),
      rack({
        name: t('wms.layout.name.rack', { letter: 'B' }),
        x: 5.5,
        y: 3,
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
})

/** ~300 m² e-commerce (~20×15) */
const ecom300 = (t: TFn): LayoutTemplate => ({
  id: 'ecommerce_300',
  widthM: 20,
  heightM: 15,
  namingRule: DEFAULT_LAYOUT_NAMING_RULE,
  snapshot: {
    elements: [
      zone({ name: t('wms.layout.name.mainStorage'), x: 0.3, y: 0.3, width: 19.4, height: 14.4 }),
      entrance(0.2, 7.1, t('wms.layout.name.entrance')),
      ...[0, 1, 2, 3].flatMap((row) =>
        [0, 1, 2].map((col) =>
          rack({
            name: `R${row + 1}${col + 1}`,
            x: 0.8 + col * 6.2,
            y: 1.2 + row * 3.2,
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
    meta: {
      template: 'ecommerce_300',
      room: {
        points: [
          { x: 0, y: 0 },
          { x: 20, y: 0 },
          { x: 20, y: 15 },
          { x: 0, y: 15 },
        ],
      },
    },
  },
})

/** ~900 m² FC (~36×25) */
const fc900 = (t: TFn): LayoutTemplate => ({
  id: 'fulfillment_900',
  widthM: 36,
  heightM: 25,
  namingRule: DEFAULT_LAYOUT_NAMING_RULE,
  snapshot: {
    elements: [
      zone({ name: t('wms.layout.name.storageNorth'), x: 0.5, y: 0.5, width: 35, height: 9 }),
      zone({
        name: t('wms.layout.name.storageSouth'),
        x: 0.5,
        y: 10.5,
        width: 35,
        height: 14,
        config: { color: 'rgba(45, 212, 191, 0.16)' },
      }),
      entrance(0.3, 9.6, t('wms.layout.name.entrance')),
      entrance(35, 9.6, t('wms.layout.name.dock', { letter: 'B' })),
      ...Array.from({ length: 5 }, (_, row) =>
        Array.from({ length: 5 }, (_, col) =>
          rack({
            kind: col % 2 === 0 ? 'PALLET_RACK' : 'RACK',
            name: t('wms.layout.name.aisle', { code: `${String.fromCharCode(65 + row)}${col + 1}` }),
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
    meta: {
      template: 'fulfillment_900',
      room: {
        points: [
          { x: 0, y: 0 },
          { x: 36, y: 0 },
          { x: 36, y: 25 },
          { x: 0, y: 25 },
        ],
      },
    },
  },
})

const blank = (): LayoutTemplate => ({
  id: 'blank',
  widthM: 20,
  heightM: 15,
  namingRule: DEFAULT_LAYOUT_NAMING_RULE,
  snapshot: { elements: [], meta: { template: 'blank' } },
})

const BUILDERS: Record<LayoutTemplateId, (t: TFn) => LayoutTemplate> = {
  blank,
  stockroom,
  l_shape: lShape,
  ecommerce_300: ecom300,
  fulfillment_900: fc900,
}

/** Template with element names in the current UI language (stored as written). */
export function buildLayoutTemplate(id: LayoutTemplateId, t: TFn): LayoutTemplate | null {
  return BUILDERS[id]?.(t) ?? null
}
