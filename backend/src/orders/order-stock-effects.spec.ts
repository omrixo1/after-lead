import { resolveStockEffect } from './order-stock-effects'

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
  ]

  it.each(cases)('$from → $to => $effect', ({ from, to, effect }) => {
    expect(resolveStockEffect(from, to)).toBe(effect)
  })
})
