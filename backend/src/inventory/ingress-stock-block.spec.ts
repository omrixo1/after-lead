import { OrderStatus } from '@prisma/client'

import {
  ingressStatusForStock,
  nextOpenIngressStatus,
  readBlockOrdersWithoutStockBeforeConfirm,
  writeBlockOrdersWithoutStockBeforeConfirm,
} from './ingress-stock-block'

describe('ingress stock block setting', () => {
  it('defaults OFF when the key is missing', () => {
    expect(readBlockOrdersWithoutStockBeforeConfirm({})).toBe(false)
    expect(readBlockOrdersWithoutStockBeforeConfirm(null)).toBe(false)
  })

  it('reads ON only when the key is true', () => {
    expect(readBlockOrdersWithoutStockBeforeConfirm({ blockOrdersWithoutStockBeforeConfirm: true })).toBe(true)
    expect(readBlockOrdersWithoutStockBeforeConfirm({ blockOrdersWithoutStockBeforeConfirm: false })).toBe(false)
  })

  it('writes the flag without dropping stock-rule keys', () => {
    expect(
      writeBlockOrdersWithoutStockBeforeConfirm(
        { deductAt: 'SHIPPED', failedDeliveryRestock: 'on_return' },
        true,
      ),
    ).toEqual({
      deductAt: 'SHIPPED',
      failedDeliveryRestock: 'on_return',
      blockOrdersWithoutStockBeforeConfirm: true,
    })
  })

  it('setting OFF: 0 stock still enters En attente (confirmation)', () => {
    expect(ingressStatusForStock({ stockOk: false, blockBeforeConfirm: false })).toBe(OrderStatus.PENDING)
    expect(ingressStatusForStock({ stockOk: true, blockBeforeConfirm: false })).toBe(OrderStatus.PENDING)
  })

  it('setting ON: 0 stock stays Attente stock before confirmation', () => {
    expect(ingressStatusForStock({ stockOk: false, blockBeforeConfirm: true })).toBe(OrderStatus.AWAITING_STOCK)
    expect(ingressStatusForStock({ stockOk: true, blockBeforeConfirm: true })).toBe(OrderStatus.PENDING)
  })

  it('setting OFF returns unconfirmed Attente stock to En attente', () => {
    expect(
      nextOpenIngressStatus({
        current: OrderStatus.AWAITING_STOCK,
        confirmedAt: null,
        stockOk: false,
        blockBeforeConfirm: false,
      }),
    ).toBe(OrderStatus.PENDING)
  })

  it('confirmed Attente stock stays Attente stock', () => {
    expect(
      nextOpenIngressStatus({
        current: OrderStatus.AWAITING_STOCK,
        confirmedAt: new Date(),
        stockOk: false,
        blockBeforeConfirm: false,
      }),
    ).toBe(OrderStatus.AWAITING_STOCK)
  })
})
