import { OrderStatus } from '@prisma/client'

import {
  canCancelFromExternal,
  isEditableByExternal,
  mapExternalStatusHint,
  orderStatusRank,
} from './order-status'
import { normalizeTnPhone } from './normalized-order'

describe('order status rules', () => {
  it('ranks statuses monotonically', () => {
    expect(orderStatusRank('PENDING')).toBeLessThan(orderStatusRank('CONFIRMED'))
    expect(orderStatusRank('CONFIRMED')).toBeLessThan(orderStatusRank('SHIPPED'))
    expect(orderStatusRank('SHIPPED')).toBeLessThan(orderStatusRank('DELIVERED'))
  })

  it('allows external cancel only early', () => {
    expect(canCancelFromExternal('PENDING')).toBe(true)
    expect(canCancelFromExternal('CONFIRMED')).toBe(true)
    expect(canCancelFromExternal('SHIPPED')).toBe(false)
    expect(canCancelFromExternal('DELIVERED')).toBe(false)
  })

  it('edits customer fields while PENDING or AWAITING_STOCK', () => {
    expect(isEditableByExternal('PENDING')).toBe(true)
    expect(isEditableByExternal('AWAITING_STOCK')).toBe(true)
    const later: OrderStatus[] = ['CONFIRMED', 'READY_TO_SHIP', 'SHIPPED', 'DELIVERED', 'PAID']
    for (const status of later) expect(isEditableByExternal(status)).toBe(false)
  })

  it('does not map Shopify unfulfilled to SHIPPED', () => {
    expect(mapExternalStatusHint('unfulfilled')).toBeNull()
    expect(mapExternalStatusHint('UNFULFILLED')).toBeNull()
    expect(mapExternalStatusHint('not_fulfilled')).toBeNull()
    expect(mapExternalStatusHint('fulfilled')).toBe('SHIPPED')
    expect(mapExternalStatusHint('partially_fulfilled')).toBe('SHIPPED')
    expect(mapExternalStatusHint('shipped')).toBe('SHIPPED')
    expect(mapExternalStatusHint('pending')).toBeNull()
    // Shopify financial_status=paid ≠ After Lead PAID (encaissement COD).
    expect(mapExternalStatusHint('paid')).toBeNull()
    expect(mapExternalStatusHint('unpaid')).toBeNull()
    expect(mapExternalStatusHint('cod_paid')).toBe('PAID')
    expect(mapExternalStatusHint('payment_collected')).toBe('PAID')
    // « deliver » + « paid » sans le token « delivered » (sinon DELIVERED gagne).
    expect(mapExternalStatusHint('deliver_paid')).toBe('PAID')
  })
})

describe('normalizeTnPhone', () => {
  it('adds +216 for local 8-digit numbers', () => {
    expect(normalizeTnPhone('22 100 187')).toBe('+21622100187')
  })
})
