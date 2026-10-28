import { describe, expect, it } from 'vitest'

import {
  canManualLotAttach,
  groupOrdersForLot,
  lotGroupKey,
  wouldExceedLotCapacity,
} from './assign-to-lot'

describe('assign-to-lot grouping', () => {
  it('groups by carrier + warehouse', () => {
    const groups = groupOrdersForLot(
      [
        {
          internalId: 'a',
          id: 'A-1',
          carrier: 'Intigo',
          carrierAccountId: 'c1',
          warehouseId: 'w1',
          warehouseName: 'Tunis',
        },
        {
          internalId: 'b',
          id: 'B-1',
          carrier: 'Intigo',
          carrierAccountId: 'c1',
          warehouseId: 'w1',
          warehouseName: 'Tunis',
        },
        {
          internalId: 'c',
          id: 'C-1',
          carrier: 'First',
          carrierAccountId: 'c2',
          warehouseId: 'w1',
          warehouseName: 'Tunis',
        },
      ],
      false,
    )
    expect(groups).toHaveLength(2)
    expect(groups.find((g) => g.carrierAccountId === 'c1')?.orderIds).toEqual(['a', 'b'])
    expect(groups.find((g) => g.carrierAccountId === 'c2')?.orderIds).toEqual(['c'])
  })

  it('splits by governorate when enabled', () => {
    const a = {
      internalId: 'a',
      id: 'A',
      carrier: 'X',
      carrierAccountId: 'c1',
      warehouseId: 'w1',
      governorate: 'Tunis',
    }
    const b = { ...a, internalId: 'b', id: 'B', governorate: 'Sfax' }
    expect(lotGroupKey(a, true)).not.toBe(lotGroupKey(b, true))
    expect(groupOrdersForLot([a, b], true)).toHaveLength(2)
    expect(groupOrdersForLot([a, b], false)).toHaveLength(1)
  })

  it('capacity null = unlimited', () => {
    expect(wouldExceedLotCapacity(100, null, 50)).toBe(false)
    expect(wouldExceedLotCapacity(28, 30, 3)).toBe(true)
    expect(wouldExceedLotCapacity(28, 30, 2)).toBe(false)
  })

  it('manual attach: admins always, agents only if setting ON', () => {
    expect(canManualLotAttach('OWNER', false)).toBe(true)
    expect(canManualLotAttach('TENANT_ADMIN', false)).toBe(true)
    expect(canManualLotAttach('AGENT', false)).toBe(false)
    expect(canManualLotAttach('AGENT', true)).toBe(true)
    expect(canManualLotAttach('COURIER', true)).toBe(false)
  })
})
