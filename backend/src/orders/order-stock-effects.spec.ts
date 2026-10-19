import { isReservedStatus } from '../inventory/inventory.types'
import { holdStockEffect, resolveStockEffect, splitPartialLines } from './order-stock-effects'

describe('resolveStockEffect', () => {
  const cases: Array<{
    from: Parameters<typeof resolveStockEffect>[0]
    to: Parameters<typeof resolveStockEffect>[0]
    effect: ReturnType<typeof resolveStockEffect>
  }> = [
    { from: 'PENDING', to: 'CONFIRMED', effect: 'RESERVE' },
    { from: 'PENDING', to: 'READY_TO_SHIP', effect: 'RESERVE' },
    { from: 'PENDING', to: 'PACKING', effect: 'RESERVE' },
    { from: 'AWAITING_STOCK', to: 'CONFIRMED', effect: 'RESERVE' },
    { from: 'POSTPONED', to: 'CONFIRMED', effect: 'RESERVE' },
    { from: 'CANCELLED', to: 'CONFIRMED', effect: 'RESERVE' },
    { from: 'CONFIRMED', to: 'CANCELLED', effect: 'RELEASE' },
    { from: 'CONFIRMED', to: 'AWAITING_STOCK', effect: 'RELEASE' },
    { from: 'CONFIRMED', to: 'PENDING', effect: 'RELEASE' },
    { from: 'CONFIRMED', to: 'POSTPONED', effect: 'RELEASE' },
    { from: 'CONFIRMED', to: 'UNREACHABLE', effect: 'RELEASE' },
    { from: 'PACKING', to: 'CANCELLED', effect: 'RELEASE' },
    { from: 'READY_TO_SHIP', to: 'CANCELLED', effect: 'RELEASE' },
    { from: 'CONFIRMED', to: 'AT_FULFILLMENT', effect: 'RELEASE' },
    { from: 'AT_FULFILLMENT', to: 'SHIPPED', effect: 'NONE' },
    { from: 'AT_FULFILLMENT', to: 'DELIVERED', effect: 'NONE' },
    { from: 'AT_FULFILLMENT', to: 'DELIVERY_FAILED', effect: 'NONE' },
    { from: 'CONFIRMED', to: 'PACKING', effect: 'NONE' },
    { from: 'CONFIRMED', to: 'READY_TO_SHIP', effect: 'NONE' },
    { from: 'PACKING', to: 'READY_TO_SHIP', effect: 'NONE' },
    { from: 'READY_TO_SHIP', to: 'SHIPPED', effect: 'SHIP' },
    { from: 'PACKING', to: 'SHIPPED', effect: 'SHIP' },
    { from: 'CONFIRMED', to: 'SHIPPED', effect: 'SHIP' },
    { from: 'CONFIRMED', to: 'DELIVERED', effect: 'SHIP' },
    { from: 'READY_TO_SHIP', to: 'DELIVERY_FAILED', effect: 'SHIP' },
    { from: 'SHIPPED', to: 'OUT_FOR_DELIVERY', effect: 'NONE' },
    { from: 'SHIPPED', to: 'DELIVERY_FAILED', effect: 'NONE' },
    { from: 'OUT_FOR_DELIVERY', to: 'DELIVERY_FAILED', effect: 'NONE' },
    { from: 'DELIVERY_FAILED', to: 'RETURN_IN_TRANSIT', effect: 'NONE' },
    { from: 'RETURN_IN_TRANSIT', to: 'RETURNED', effect: 'RETURN' },
    { from: 'PENDING', to: 'CANCELLED', effect: 'NONE' },
    { from: 'PENDING', to: 'AWAITING_STOCK', effect: 'NONE' },
    { from: 'PENDING', to: 'AWAITING_PAYMENT', effect: 'RESERVE' },
    { from: 'CONFIRMED', to: 'AWAITING_PAYMENT', effect: 'NONE' },
    { from: 'AWAITING_PAYMENT', to: 'CANCELLED', effect: 'RELEASE' },
    { from: 'AWAITING_PAYMENT', to: 'REFUNDED', effect: 'RELEASE' },
    { from: 'PAID', to: 'REFUNDED', effect: 'NONE' },
    { from: 'READY_TO_SHIP', to: 'LOST', effect: 'SHIP' },
    { from: 'SHIPPED', to: 'LOST', effect: 'NONE' },
    { from: 'SHIPPED', to: 'PARTIALLY_DELIVERED', effect: 'PARTIAL' },
    { from: 'CONFIRMED', to: 'ON_HOLD', effect: 'NONE' },
    { from: 'ON_HOLD', to: 'CONFIRMED', effect: 'NONE' },
    { from: 'CONFIRMED', to: 'STORE_PICKUP', effect: 'NONE' },
    { from: 'STORE_PICKUP', to: 'DELIVERED', effect: 'SHIP' },
    { from: 'STORE_PICKUP', to: 'CANCELLED', effect: 'RELEASE' },
    { from: 'DELIVERED', to: 'RETURN_REQUESTED', effect: 'NONE' },
    { from: 'EXCHANGE_REQUESTED', to: 'RETURN_REQUESTED', effect: 'NONE' },
    { from: 'RETURN_IN_TRANSIT', to: 'RETURN_QC', effect: 'NONE' },
    { from: 'RETURN_QC', to: 'RETURNED', effect: 'RETURN' },
  ]

  it.each(cases)('$from → $to => $effect', ({ from, to, effect }) => {
    expect(resolveStockEffect(from, to)).toBe(effect)
  })

  it('stock 10, envoi de 2 commandes → disponible 8, pas 6', () => {
    let onHand = 10
    let reserved = 0
    const apply = (from: Parameters<typeof resolveStockEffect>[0], to: Parameters<typeof resolveStockEffect>[0], qty: number) => {
      const effect = resolveStockEffect(from, to)
      if (effect === 'RESERVE') reserved += qty
      if (effect === 'RELEASE') reserved -= qty
      if (effect === 'SHIP') onHand -= qty
    }
    apply('PENDING', 'CONFIRMED', 1)
    apply('PENDING', 'CONFIRMED', 1)
    expect(onHand - reserved).toBe(8)
    apply('CONFIRMED', 'AT_FULFILLMENT', 1)
    apply('CONFIRMED', 'AT_FULFILLMENT', 1)
    expect(isReservedStatus('AT_FULFILLMENT')).toBe(false)
    onHand = 8
    expect(onHand - reserved).toBe(8)
    apply('AT_FULFILLMENT', 'SHIPPED', 1)
    apply('AT_FULFILLMENT', 'DELIVERED', 1)
    expect(onHand - reserved).toBe(8)
  })

  it('pause keeps a reservation, resume to a free status releases it', () => {
    expect(holdStockEffect(true, 'CONFIRMED')).toBe('NONE')
    expect(holdStockEffect(true, 'CANCELLED')).toBe('RELEASE')
    expect(holdStockEffect(false, 'CONFIRMED')).toBe('RESERVE')
    expect(isReservedStatus('AWAITING_PAYMENT')).toBe(true)
    expect(isReservedStatus('ON_HOLD')).toBe(false)
  })

  it('partial delivery ships the kept quantity and returns the rest', () => {
    const split = splitPartialLines(
      [
        { title: 'A', quantity: 2, unitPrice: 10, variantId: 'a' },
        { title: 'B', quantity: 1, unitPrice: 5, variantId: 'b' },
      ],
      [{ lineIndex: 0, quantity: 1 }],
    )
    expect(split.acceptedLines).toEqual([{ title: 'A', quantity: 1, unitPrice: 10, variantId: 'a' }])
    expect(split.refusedLines.map((line) => line.quantity)).toEqual([1, 1])
  })
})
