import { wasMissedByWebhook, readMissedByWebhook, isConnectionSyncLate } from './connection-sync-health'
import type { NormalizedOrder } from './normalized-order'

function incoming(updatedAt: string): NormalizedOrder {
  return {
    externalId: '1',
    createdAt: new Date('2026-12-01T10:00:00Z'),
    currency: 'TND',
    total: 20,
    shippingFee: 7,
    isCod: true,
    customer: { name: 'A', phone: '+21620000000' },
    shipping: { city: 'Tunis', address: 'Rue 1' },
    lines: [{ title: 'Item', quantity: 1, unitPrice: 20 }],
    cancelled: false,
    raw: { updated_at: updatedAt },
  }
}

describe('connection sync health', () => {
  it('reads a positive missed count from settings', () => {
    expect(readMissedByWebhook({ lastReconcileMissedCount: 2 })).toBe(2)
    expect(readMissedByWebhook({ lastReconcileMissedCount: 0 })).toBe(0)
    expect(readMissedByWebhook({})).toBe(0)
  })

  it('flags sync late only from missed orders or delivery failures', () => {
    expect(isConnectionSyncLate({ status: 'CONNECTED', settings: {} })).toBe(false)
    expect(isConnectionSyncLate({ status: 'CONNECTED', settings: { lastReconcileMissedCount: 1 } })).toBe(true)
    expect(isConnectionSyncLate({ status: 'CONNECTED', settings: { webhookDeliveryFailed: true } })).toBe(true)
  })

  it('treats a missing local order as missed', () => {
    expect(wasMissedByWebhook(null, incoming('2026-12-20T10:00:00Z'))).toBe(true)
  })

  it('does not count an order webhooks already stored at the same updated_at', () => {
    expect(
      wasMissedByWebhook({ raw: { updated_at: '2026-12-20T10:00:00Z' }, cancelled: false }, incoming('2026-12-20T10:00:00Z')),
    ).toBe(false)
  })

  it('counts a newer channel update as missed', () => {
    expect(
      wasMissedByWebhook({ raw: { updated_at: '2026-12-20T10:00:00Z' }, cancelled: false }, incoming('2026-12-20T10:05:00Z')),
    ).toBe(true)
  })
})
