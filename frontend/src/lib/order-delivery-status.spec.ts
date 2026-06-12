import { describe, expect, it } from 'vitest'

import {
  resolveOrderDeliveryStatus,
  type OrderDeliveryStatusInput,
} from '@/lib/order-delivery-status'

function base(overrides: Partial<OrderDeliveryStatusInput> = {}): OrderDeliveryStatusInput {
  return {
    channelFulfillmentStatus: 'fulfilled',
    ...overrides,
  }
}

describe('resolveOrderDeliveryStatus — LIVRAISON_INTERNE (mirror)', () => {
  it('shows En confirmation when COD pending', () => {
    const r = resolveOrderDeliveryStatus(
      base({
        fulfillmentConfigType: 'LIVRAISON_INTERNE',
        codStatus: 'pending',
      }),
    )
    expect(r).toMatchObject({
      code: 'not_in_pipeline',
      label: 'En confirmation',
      source: 'cod',
    })
  })

  it('falls back to channel when never entered pipeline', () => {
    const r = resolveOrderDeliveryStatus(
      base({
        fulfillmentConfigType: 'LIVRAISON_INTERNE',
        codStatus: null,
        packStatus: null,
        channelFulfillmentStatus: 'fulfilled',
      }),
    )
    expect(r).toMatchObject({
      code: 'fulfilled',
      label: 'fulfilled',
      source: 'channel',
      channelFulfillmentStatus: 'fulfilled',
    })
  })

  it('dash when never entered and channel empty', () => {
    const r = resolveOrderDeliveryStatus(
      base({
        fulfillmentConfigType: 'LIVRAISON_INTERNE',
        codStatus: null,
        packStatus: null,
        channelFulfillmentStatus: null,
      }),
    )
    expect(r).toMatchObject({ code: 'unknown', label: '—', source: 'channel' })
  })
})
