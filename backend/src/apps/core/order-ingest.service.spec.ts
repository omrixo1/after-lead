import { OrderStatus } from '@prisma/client'

import { canCancelFromExternal, isEditableByExternal, orderStatusRank } from './order-status'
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

  it('only edits customer fields while PENDING', () => {
    expect(isEditableByExternal('PENDING')).toBe(true)
    const later: OrderStatus[] = ['CONFIRMED', 'READY', 'SHIPPED', 'DELIVERED', 'PAID']
    for (const status of later) expect(isEditableByExternal(status)).toBe(false)
  })
})

describe('normalizeTnPhone', () => {
  it('adds +216 for local 8-digit numbers', () => {
    expect(normalizeTnPhone('22 100 187')).toBe('+21622100187')
  })
})
