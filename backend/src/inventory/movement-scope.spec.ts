import {
  BALANCE_AFTER_OPENING_OFFSET_REASON,
  excludeOpeningOffsetMovementsSql,
  excludeOpeningOffsetMovementsWhere,
} from './movement-opening-offset'
import {
  classifyMovementDisplayKind,
  isWarehouseAvailableLocation,
  warehouseAvailableScopeDelta,
} from './movement-scope'

describe('movement-scope', () => {
  const shelf = { id: 'a', code: 'STOCK-GENERAL', heldByUserId: null }
  const chez = { id: 'b', code: 'CHEZ-AHMED', heldByUserId: 'u1' }
  const prepack = { id: 'c', code: 'COLIS-PRETS', heldByUserId: null }
  const staging = { id: 'd', code: 'STAGING-OUT', heldByUserId: null }

  it('treats préparateur and prepack as out of warehouse-available scope', () => {
    expect(isWarehouseAvailableLocation(shelf)).toBe(true)
    expect(isWarehouseAvailableLocation(chez)).toBe(false)
    expect(isWarehouseAvailableLocation(prepack)).toBe(false)
    expect(isWarehouseAvailableLocation(staging)).toBe(false)
  })

  it('dotation out/in is an internal transfer (scope 0); other internal moves stay 0', () => {
    expect(
      warehouseAvailableScopeDelta({
        type: 'MOVE',
        qty: 8,
        locationFrom: shelf,
        locationTo: chez,
        handoutId: 'h1',
      }),
    ).toBe(0)
    expect(
      warehouseAvailableScopeDelta({
        type: 'MOVE',
        qty: 3,
        locationFrom: chez,
        locationTo: shelf,
        handoutId: 'h1',
      }),
    ).toBe(0)
    expect(
      warehouseAvailableScopeDelta({ type: 'MOVE', qty: 5, locationFrom: shelf, locationTo: {
        id: 'e',
        code: 'A-01',
        heldByUserId: null,
      } }),
    ).toBe(0)
  })

  it('RESERVE/RELEASE do not change warehouse available', () => {
    expect(warehouseAvailableScopeDelta({ type: 'RESERVE', qty: 2 })).toBe(0)
    expect(warehouseAvailableScopeDelta({ type: 'RELEASE', qty: 2 })).toBe(0)
  })

  it('ADJUST with signed qty and one location uses abs sides', () => {
    expect(
      warehouseAvailableScopeDelta({ type: 'ADJUST', qty: -5, locationFrom: shelf }),
    ).toBe(-5)
    expect(
      warehouseAvailableScopeDelta({ type: 'ADJUST', qty: 4, locationTo: shelf }),
    ).toBe(4)
  })

  it('classifies handout / prepack / ship', () => {
    expect(
      classifyMovementDisplayKind({
        type: 'MOVE',
        handoutId: 'h1',
        locationFrom: shelf,
        locationTo: chez,
        scopeQty: -8,
      }),
    ).toBe('INTERNAL_TRANSFER')
    expect(
      classifyMovementDisplayKind({
        type: 'MOVE',
        handoutId: 'h1',
        locationFrom: chez,
        locationTo: shelf,
        scopeQty: 3,
      }),
    ).toBe('INTERNAL_TRANSFER')
    expect(classifyMovementDisplayKind({ type: 'RESERVE', scopeQty: 0 })).toBe('ORDER_RESERVATION')
    expect(classifyMovementDisplayKind({ type: 'RELEASE', scopeQty: 0 })).toBe('ORDER_RELEASE')
    expect(
      classifyMovementDisplayKind({
        type: 'MOVE',
        handoutId: 'h1',
        locationFrom: chez,
        locationTo: prepack,
        scopeQty: 0,
      }),
    ).toBe('PREPACK')
    expect(
      classifyMovementDisplayKind({ type: 'SHIP', scopeQty: -1 }),
    ).toBe('SHIP_SALE')
    expect(
      classifyMovementDisplayKind({ type: 'INTERNAL_RELEASE', scopeQty: -1 }),
    ).toBe('INTERNAL_RELEASE')
    expect(
      classifyMovementDisplayKind({ type: 'INTERNAL_RETURN', scopeQty: 1 }),
    ).toBe('INTERNAL_RETURN')
    expect(
      classifyMovementDisplayKind({
        type: 'ADJUST',
        handoutId: 'h1',
        locationFrom: chez,
        scopeQty: 0,
      }),
    ).toBe('DAMAGE_LOSS')
  })

  it('excludes balanceAfter opening-offset seeds from business queries', () => {
    expect(excludeOpeningOffsetMovementsWhere()).toEqual({
      OR: [
        { reasonCode: null },
        { reasonCode: { not: BALANCE_AFTER_OPENING_OFFSET_REASON } },
      ],
    })
    expect(excludeOpeningOffsetMovementsSql()).toBe(
      `(m."reasonCode" IS DISTINCT FROM '${BALANCE_AFTER_OPENING_OFFSET_REASON}')`,
    )
    expect(excludeOpeningOffsetMovementsSql('im')).toBe(
      `(im."reasonCode" IS DISTINCT FROM '${BALANCE_AFTER_OPENING_OFFSET_REASON}')`,
    )
  })
})
