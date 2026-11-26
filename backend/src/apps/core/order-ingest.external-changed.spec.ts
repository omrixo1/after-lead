import { OrderIngestService } from './order-ingest.service'

function baseExisting(overrides: Record<string, unknown> = {}) {
  return {
    id: 'o1',
    tenantId: 't1',
    connectionId: 'c1',
    status: 'CONFIRMED',
    customerName: 'Alice',
    customerPhone: '+21620111111',
    customerEmail: 'a@b.com',
    shippingCity: 'Tunis',
    shippingAddress: 'Rue 1',
    shippingGov: null,
    shippingNotes: null,
    lines: [{ title: 'A', quantity: 1, unitPrice: 10 }],
    externalStatus: 'paid',
    externalNumber: '#1',
    currency: 'TND',
    paymentMethod: 'cod',
    raw: null,
    ...overrides,
  }
}

function normalized(overrides: Record<string, unknown> = {}) {
  return {
    externalId: '99',
    externalNumber: '#1',
    createdAt: new Date(),
    currency: 'TND',
    total: 10,
    shippingFee: 0,
    isCod: true,
    customer: { name: 'Alice', phone: '+21620999999', email: 'a@b.com' },
    shipping: { city: 'Sfax', address: 'Rue 2' },
    lines: [{ title: 'A', quantity: 2, unitPrice: 10 }],
    externalStatus: 'paid',
    cancelled: false,
    raw: { id: 99 },
    ...overrides,
  }
}

describe('OrderIngestService externalChanged', () => {
  it('ne réécrit pas adresse/phone si CONFIRMED mais pose externalChangedAt', async () => {
    const existing = baseExisting()
    const update = jest.fn().mockResolvedValue({ ...existing, externalChangedAt: new Date() })
    const db = {
      order: {
        findUnique: jest.fn().mockResolvedValue(existing),
        update,
        upsert: jest.fn(),
        create: jest.fn(),
      },
      // « Add shipping to free channel orders » setting lookup (OFF = untouched).
      tenantInventorySettings: { findUnique: jest.fn().mockResolvedValue(null) },
    }
    const svc = new OrderIngestService(db as never)
    await svc.upsertFromNormalized({
      tenantId: 't1',
      connectionId: 'c1',
      source: 'shopify',
      order: normalized() as never,
      db: db as never,
    })
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          externalChangedAt: expect.any(Date),
          externalChangeSummary: expect.objectContaining({
            phone: expect.anything(),
            address: expect.anything(),
          }),
        }),
      }),
    )
    // ne doit pas écraser customerPhone / shipping
    expect(update.mock.calls[0][0].data.customerPhone).toBeUndefined()
    expect(update.mock.calls[0][0].data.shippingAddress).toBeUndefined()
  })
})
