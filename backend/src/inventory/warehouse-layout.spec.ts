import { applyNamingRule, cellKey, levelToLetter } from './warehouse-layout-naming'
import { generateLocationsFromSnapshot } from './warehouse-layout-generate'
import {
  conflictsForRemoval,
  formatRemovalBlockMessage,
} from './warehouse-layout-removal'
import { validateLayoutSnapshot } from './warehouse-layout-validate'
import type { LayoutSnapshot } from './warehouse-layout.types'

describe('warehouse-layout naming', () => {
  it('maps levels to letters (1→A, 27→AA)', () => {
    expect(levelToLetter(1)).toBe('A')
    expect(levelToLetter(2)).toBe('B')
    expect(levelToLetter(26)).toBe('Z')
    expect(levelToLetter(27)).toBe('AA')
  })

  it('applies default rule A-01-03-B-2', () => {
    expect(
      applyNamingRule('{zone}-{aisle}-{bay}-{level}-{position}', {
        zone: 'A',
        aisle: '01',
        bay: 3,
        level: 2,
        position: 2,
      }),
    ).toBe('A-01-03-B-2')
  })

  it('builds cell keys', () => {
    expect(cellKey(3, 2, 1)).toBe('3-2-1')
  })
})

describe('warehouse-layout generate', () => {
  const snap: LayoutSnapshot = {
    elements: [
      {
        clientKey: 'rack-1',
        kind: 'RACK',
        zoneType: 'STORAGE',
        name: 'Rack A',
        x: 1,
        y: 1,
        width: 4,
        height: 1,
        config: {
          aisle: 'A',
          bayCount: 2,
          levelCount: 2,
          positionsPerLevel: 1,
          pickable: true,
        },
      },
    ],
  }

  it('expands rack into bay×level×position codes', () => {
    const { generated, errors } = generateLocationsFromSnapshot(snap)
    expect(errors).toHaveLength(0)
    expect(generated).toHaveLength(4)
    expect(generated.map((g) => g.code).sort()).toEqual(
      ['A-A-01-A-1', 'A-A-01-B-1', 'A-A-02-A-1', 'A-A-02-B-1'].sort(),
    )
  })

  it('preserves existingLocationId from locationMap on rename', () => {
    const withMap: LayoutSnapshot = {
      elements: [
        {
          ...snap.elements[0]!,
          locationMap: { '1-1-1': 'loc-keep' },
          config: {
            aisle: 'B',
            bayCount: 1,
            levelCount: 1,
            positionsPerLevel: 1,
          },
        },
      ],
    }
    const { generated } = generateLocationsFromSnapshot(withMap)
    expect(generated[0]!.existingLocationId).toBe('loc-keep')
    expect(generated[0]!.code).toBe('A-B-01-A-1')
  })
})

describe('warehouse-layout validate', () => {
  function baseValid(): LayoutSnapshot {
    return {
      elements: [
        {
          clientKey: 'z-recv',
          kind: 'ZONE',
          zoneType: 'RECEIVING',
          name: 'Recv',
          x: 0,
          y: 0,
          width: 5,
          height: 5,
        },
        {
          clientKey: 'z-pack',
          kind: 'ZONE',
          zoneType: 'PACKING',
          name: 'Pack',
          x: 5,
          y: 0,
          width: 5,
          height: 5,
        },
        {
          clientKey: 'z-ship',
          kind: 'ZONE',
          zoneType: 'SHIPPING',
          name: 'Ship',
          x: 10,
          y: 0,
          width: 5,
          height: 5,
        },
        {
          clientKey: 'z-store',
          kind: 'ZONE',
          zoneType: 'STORAGE',
          name: 'Store',
          x: 0,
          y: 5,
          width: 15,
          height: 10,
        },
        {
          clientKey: 'rack-1',
          kind: 'RACK',
          zoneType: 'STORAGE',
          name: 'R1',
          x: 1,
          y: 6,
          width: 3,
          height: 1,
          config: { aisle: 'A', bayCount: 1, levelCount: 1, positionsPerLevel: 1 },
        },
      ],
    }
  }

  it('accepts a coherent draft', () => {
    const result = validateLayoutSnapshot(baseValid())
    expect(result.ok).toBe(true)
    expect(result.generated).toHaveLength(1)
  })

  it('accepts L-room + triangle zone + rotated rack', () => {
    const snap: LayoutSnapshot = {
      meta: {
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
      elements: [
        {
          clientKey: 'z-recv',
          kind: 'ZONE',
          zoneType: 'RECEIVING',
          name: 'Recv',
          x: 0.5,
          y: 0.5,
          width: 4,
          height: 3,
        },
        {
          clientKey: 'z-pack',
          kind: 'ZONE',
          zoneType: 'PACKING',
          name: 'Pack',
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
        {
          clientKey: 'z-ship',
          kind: 'ZONE',
          zoneType: 'SHIPPING',
          name: 'Ship',
          x: 0.5,
          y: 9,
          width: 4,
          height: 4,
        },
        {
          clientKey: 'z-store',
          kind: 'ZONE',
          zoneType: 'STORAGE',
          name: 'Store',
          x: 0.5,
          y: 4,
          width: 8,
          height: 3,
        },
        {
          clientKey: 'rack-rot',
          kind: 'RACK',
          zoneType: 'STORAGE',
          name: 'R1',
          x: 1,
          y: 4.5,
          width: 3,
          height: 0.9,
          rotationDeg: 20,
          config: { aisle: 'A', bayCount: 1, levelCount: 1, positionsPerLevel: 1 },
        },
      ],
    }
    const result = validateLayoutSnapshot(snap)
    expect(result.ok).toBe(true)
  })

  it('flags element outside room polygon', () => {
    const snap = baseValid()
    snap.meta = {
      room: {
        points: [
          { x: 0, y: 0 },
          { x: 10, y: 0 },
          { x: 10, y: 10 },
          { x: 0, y: 10 },
        ],
      },
    }
    snap.elements.push({
      clientKey: 'rack-far',
      kind: 'RACK',
      zoneType: 'STORAGE',
      name: 'Far',
      x: 50,
      y: 50,
      width: 2,
      height: 1,
      config: { aisle: 'Z', bayCount: 1, levelCount: 1, positionsPerLevel: 1 },
    })
    const result = validateLayoutSnapshot(snap)
    expect(result.issues.some((i) => i.code === 'OUTSIDE_ROOM')).toBe(true)
  })

  it('flags overlapping racks', () => {
    const snap = baseValid()
    snap.elements.push({
      clientKey: 'rack-2',
      kind: 'RACK',
      zoneType: 'STORAGE',
      name: 'R2',
      x: 2,
      y: 6,
      width: 3,
      height: 1,
      config: { aisle: 'B', bayCount: 1, levelCount: 1, positionsPerLevel: 1 },
    })
    const result = validateLayoutSnapshot(snap)
    expect(result.ok).toBe(false)
    expect(result.issues.some((i) => i.code === 'OVERLAP')).toBe(true)
  })

  it('flags storage outside zone', () => {
    const snap = baseValid()
    snap.elements.push({
      clientKey: 'rack-out',
      kind: 'RACK',
      zoneType: 'STORAGE',
      name: 'Out',
      x: 100,
      y: 100,
      width: 2,
      height: 1,
      config: { aisle: 'Z', bayCount: 1, levelCount: 1, positionsPerLevel: 1 },
    })
    const result = validateLayoutSnapshot(snap)
    expect(result.issues.some((i) => i.code === 'STORAGE_OUTSIDE_ZONE')).toBe(true)
  })

  it('flags missing required zones', () => {
    const snap: LayoutSnapshot = {
      elements: [
        {
          clientKey: 'z-store',
          kind: 'ZONE',
          zoneType: 'STORAGE',
          x: 0,
          y: 0,
          width: 10,
          height: 10,
        },
      ],
    }
    const result = validateLayoutSnapshot(snap)
    expect(result.issues.filter((i) => i.code === 'MISSING_ZONE').length).toBe(3)
  })

  it('flags duplicate codes across racks sharing aisle/config', () => {
    const snap = baseValid()
    snap.elements.push({
      clientKey: 'rack-dup',
      kind: 'RACK',
      zoneType: 'STORAGE',
      name: 'Dup',
      x: 8,
      y: 8,
      width: 2,
      height: 1,
      config: { aisle: 'A', bayCount: 1, levelCount: 1, positionsPerLevel: 1 },
    })
    const result = validateLayoutSnapshot(snap)
    expect(result.issues.some((i) => i.code === 'DUPLICATE_CODE')).toBe(true)
  })
})

describe('warehouse-layout diff', () => {
  it('detects added renamed and removed', async () => {
    const { diffLayoutLocations } = await import('./warehouse-layout-diff')
    const previous = new Map([
      ['id-1', 'A-A-01-A-1'],
      ['id-2', 'A-A-02-A-1'],
    ])
    const diff = diffLayoutLocations(
      [
        {
          cellKey: '1-1-1',
          code: 'A-A-01-B-1',
          barcode: 'LOC-AA01B1',
          elementClientKey: 'r1',
          zoneType: 'STORAGE',
          aisle: 'A',
          bay: 1,
          level: 2,
          position: 1,
          pickable: true,
          isReserve: false,
          existingLocationId: 'id-1',
        },
        {
          cellKey: '3-1-1',
          code: 'A-A-03-A-1',
          barcode: 'LOC-AA03A1',
          elementClientKey: 'r1',
          zoneType: 'STORAGE',
          aisle: 'A',
          bay: 3,
          level: 1,
          position: 1,
          pickable: true,
          isReserve: false,
        },
      ],
      previous,
    )
    expect(diff.renamed).toEqual([
      { locationId: 'id-1', fromCode: 'A-A-01-A-1', toCode: 'A-A-01-B-1' },
    ])
    expect(diff.added.map((a) => a.code)).toEqual(['A-A-03-A-1'])
    expect(diff.removed).toEqual([{ locationId: 'id-2', code: 'A-A-02-A-1' }])
  })
})

describe('warehouse-layout removal conflicts', () => {
  it('lists stock / reserved / open tasks', () => {
    const conflicts = conflictsForRemoval([
      {
        locationId: '1',
        code: 'A-01-A-1',
        onHand: 3,
        reserved: 1,
        openPutawayLines: 0,
        openPickLines: 2,
        openCycleCountLines: 0,
      },
      {
        locationId: '2',
        code: 'A-02-A-1',
        onHand: 0,
        reserved: 0,
        openPutawayLines: 0,
        openPickLines: 0,
        openCycleCountLines: 0,
      },
    ])
    expect(conflicts).toHaveLength(1)
    expect(conflicts[0]!.reasons).toEqual(
      expect.arrayContaining(['STOCK_ON_HAND', 'RESERVED', 'OPEN_PICK']),
    )
    expect(formatRemovalBlockMessage(conflicts)).toContain('A-01-A-1')
  })
})
