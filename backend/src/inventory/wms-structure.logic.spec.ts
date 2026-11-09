import {
  choosePutawayLocation,
  comparePickPath,
  DEFAULT_STRUCTURE_NAMING_RULE,
  detectStructureSlot,
  formatStructureCode,
  planRackSlots,
  structureBinFill,
  structureLocationBarcode,
  structureRowFill,
  structureZoneKey,
  validateRackPlan,
  validateStructureNamingRule,
  type PathLocation,
  type PutawayCandidate,
} from '@afterlead/shared'

describe('WMS structure — codes', () => {
  it('formats A-01-2-03 with the default rule', () => {
    expect(
      formatStructureCode(DEFAULT_STRUCTURE_NAMING_RULE, { aisle: 'a', rack: 1, level: 2, bin: 3 }),
    ).toBe('A-01-2-03')
  })

  it('supports a zone prefix and collapses empty tokens', () => {
    const rule = '{zone}-{aisle}{rack}.{level}.{bin}'
    expect(formatStructureCode(rule, { aisle: 'B', rack: 4, level: 1, bin: 12, zone: 'Réserve' })).toBe(
      'RES-B04.1.12',
    )
    expect(formatStructureCode(rule, { aisle: 'B', rack: 4, level: 1, bin: 12 })).toBe('B04.1.12')
  })

  it('validates naming rules', () => {
    expect(validateStructureNamingRule(DEFAULT_STRUCTURE_NAMING_RULE)).toBeNull()
    expect(validateStructureNamingRule('')).toBe('EMPTY')
    expect(validateStructureNamingRule('{aisle}-{rack}-{level}')).toBe('MISSING_TOKEN')
    expect(validateStructureNamingRule('{aisle}-{rack}-{level}-{bin}-{foo}')).toBe('UNKNOWN_TOKEN')
    expect(validateStructureNamingRule('{aisle} {rack}-{level}-{bin}')).toBe('INVALID_CHARS')
  })

  it('detects positions from rule codes and old designer codes', () => {
    expect(detectStructureSlot('A-01-2-03')).toEqual({ aisle: 'A', rackNo: 1, levelNo: 2, binNo: 3, source: 'rule' })
    expect(detectStructureSlot('a-a-01-b-1')).toEqual({ aisle: 'A', rackNo: 1, levelNo: 2, binNo: 1, source: 'legacy' })
    expect(detectStructureSlot('B-04-C-12')).toEqual({ aisle: 'B', rackNo: 4, levelNo: 3, binNo: 12, source: 'legacy' })
    expect(detectStructureSlot('C-02-1')).toEqual({ aisle: 'C', rackNo: 2, levelNo: 1, binNo: 1, source: 'legacy' })
    expect(detectStructureSlot('RES-B04.1.12', '{zone}-{aisle}{rack}.{level}.{bin}')).toMatchObject({
      aisle: 'B',
      rackNo: 4,
      levelNo: 1,
      binNo: 12,
      source: 'rule',
    })
    expect(detectStructureSlot('RECV-IN')).toBeNull()
    expect(detectStructureSlot('PICK-01')).toBeNull()
    expect(detectStructureSlot('A-00-1-01')).toBeNull()
  })

  it('compares zone names without case, accents or spacing', () => {
    expect(structureZoneKey('  Stockage ')).toBe(structureZoneKey('stockage'))
    expect(structureZoneKey('Réserve  B')).toBe('reserve b')
  })

  it('builds barcodes from codes', () => {
    expect(structureLocationBarcode('A-01-2-03')).toBe('LOC-A01203')
  })

  it('plans racks × levels × bins starting after existing racks', () => {
    const slots = planRackSlots({
      aisle: 'A',
      rackCount: 4,
      levels: 3,
      binsPerLevel: 4,
      startRack: 1,
      rule: DEFAULT_STRUCTURE_NAMING_RULE,
    })
    expect(slots).toHaveLength(48)
    expect(slots[0]!.code).toBe('A-01-1-01')
    expect(slots[47]!.code).toBe('A-04-3-04')
    const next = planRackSlots({
      aisle: 'A',
      rackCount: 1,
      levels: 1,
      binsPerLevel: 1,
      startRack: 5,
      rule: DEFAULT_STRUCTURE_NAMING_RULE,
    })
    expect(next[0]!.code).toBe('A-05-1-01')
  })

  it('rejects invalid plans', () => {
    const base = { aisle: 'A', rackCount: 2, levels: 2, binsPerLevel: 2 }
    expect(validateRackPlan(base)).toBeNull()
    expect(validateRackPlan({ ...base, aisle: '' })).toBe('AISLE_REQUIRED')
    expect(validateRackPlan({ ...base, rackCount: 0 })).toBe('RACKS_RANGE')
    expect(validateRackPlan({ ...base, rackCount: 50, levels: 20, binsPerLevel: 50 })).toBe('TOO_MANY')
    expect(validateRackPlan({ ...base, capacity: 0 })).toBe('CAPACITY_RANGE')
  })
})

describe('WMS structure — pick path', () => {
  const loc = (aisle: string, rackNo: number, levelNo: number, binNo: number): PathLocation => ({
    code: formatStructureCode(DEFAULT_STRUCTURE_NAMING_RULE, { aisle, rack: rackNo, level: levelNo, bin: binNo }),
    slot: { aisle, rackNo, levelNo, binNo },
  })

  it('walks odd aisles ascending and even aisles descending', () => {
    const list = [
      loc('B', 1, 1, 1),
      loc('A', 3, 1, 1),
      loc('B', 3, 1, 1),
      loc('A', 1, 2, 1),
      loc('A', 1, 1, 2),
      { code: 'STOCK-GENERAL', sortOrder: 0 },
      loc('C', 2, 1, 1),
    ]
    expect([...list].sort(comparePickPath).map((l) => l.code)).toEqual([
      'A-01-1-02',
      'A-01-2-01',
      'A-03-1-01',
      'B-03-1-01',
      'B-01-1-01',
      'C-02-1-01',
      'STOCK-GENERAL',
    ])
  })
})

describe('WMS structure — fill', () => {
  it('classifies bins', () => {
    expect(structureBinFill(0, 10)).toBe('empty')
    expect(structureBinFill(4, 10)).toBe('partial')
    expect(structureBinFill(10, 10)).toBe('full')
    expect(structureBinFill(12, 10)).toBe('over')
    expect(structureBinFill(5, null)).toBe('partial')
  })

  it('aggregates rows', () => {
    expect(structureRowFill({ bins: 4, onHand: 0, capacity: 40, emptyBins: 4, fullBins: 0 })).toEqual({
      fill: 'empty',
      percent: 0,
    })
    expect(structureRowFill({ bins: 4, onHand: 10, capacity: 40, emptyBins: 2, fullBins: 0 })).toEqual({
      fill: 'partial',
      percent: 25,
    })
    expect(structureRowFill({ bins: 2, onHand: 20, capacity: 20, emptyBins: 0, fullBins: 2 }).fill).toBe('full')
  })
})

describe('WMS structure — putaway suggestion', () => {
  const cand = (
    id: string,
    aisle: string,
    rackNo: number,
    binNo: number,
    over: Partial<PutawayCandidate> = {},
  ): PutawayCandidate => ({
    locationId: id,
    code: formatStructureCode(DEFAULT_STRUCTURE_NAMING_RULE, { aisle, rack: rackNo, level: 1, bin: binNo }),
    areaId: 'z1',
    slot: { aisle, rackNo, levelNo: 1, binNo },
    onHand: 0,
    capacity: 10,
    productQty: 0,
    ...over,
  })

  it('prefers the bin that already holds the product', () => {
    const r = choosePutawayLocation(
      [cand('e1', 'A', 1, 1), cand('p', 'A', 2, 1, { onHand: 3, productQty: 3 })],
      5,
    )
    expect(r).toEqual({ locationId: 'p', code: 'A-02-1-01', reason: 'SAME_PRODUCT' })
  })

  it('falls back to the nearest empty bin in the same zone when the product bin is full', () => {
    const r = choosePutawayLocation(
      [
        cand('far', 'A', 1, 1),
        cand('p', 'A', 3, 1, { onHand: 9, productQty: 9 }),
        cand('near', 'A', 3, 2),
        cand('otherZone', 'A', 3, 3, { areaId: 'z2' }),
      ],
      5,
    )
    expect(r?.locationId).toBe('near')
    expect(r?.reason).toBe('NEAREST_EMPTY')
  })

  it('uses the first empty bin in path order for a new product and respects capacity', () => {
    const r = choosePutawayLocation(
      [cand('small', 'A', 1, 1, { capacity: 2 }), cand('ok', 'A', 1, 2), cand('busy', 'A', 1, 3, { onHand: 1 })],
      5,
    )
    expect(r).toEqual({ locationId: 'ok', code: 'A-01-1-02', reason: 'FIRST_EMPTY' })
  })

  it('returns null when nothing fits', () => {
    expect(choosePutawayLocation([cand('x', 'A', 1, 1, { onHand: 10 })], 1)).toBeNull()
  })
})
