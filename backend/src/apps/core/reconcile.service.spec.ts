import { ReconcileService } from './reconcile.service'

function connection(overrides: Record<string, unknown> = {}) {
  return {
    id: 'c1',
    tenantId: 't1',
    provider: 'shopify',
    name: 'Shop',
    externalAccountId: 'quiet.myshopify.com',
    status: 'CONNECTED',
    lastReconciledAt: new Date('2026-12-20T10:00:00Z'),
    lastRegisteredCallbackUrl: 'https://api.example/webhooks',
    settings: {},
    ...overrides,
  } as never
}

function order(externalId: string, updatedAt: string) {
  return {
    externalId,
    createdAt: new Date(updatedAt),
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

function makeService(opts: {
  orders: ReturnType<typeof order>[]
  existing?: { raw: unknown; cancelled: boolean } | null
  lastReconciledAt?: Date | null
}) {
  const recordReconcileSyncHealth = jest.fn().mockResolvedValue(undefined)
  const markReconciled = jest.fn().mockResolvedValue(undefined)
  const upsertFromNormalized = jest.fn().mockResolvedValue({ kind: 'created' })
  const fetchOrdersSince = jest.fn().mockResolvedValue(opts.orders)
  const reportWebhookDeliveryFailure = jest.fn().mockResolvedValue(false)
  const prisma = {
    order: {
      findFirst: jest.fn().mockResolvedValue(opts.existing === undefined ? null : opts.existing),
    },
  }
  const service = new ReconcileService(
    {
      tryGet: () => ({
        capabilities: { reconcile: true },
        fetchOrdersSince,
        reportWebhookDeliveryFailure,
      }),
    } as never,
    { recordReconcileSyncHealth, markReconciled, noteLastError: jest.fn(), recordAuthFailure: jest.fn(), setReconcileError: jest.fn() } as never,
    { upsertFromNormalized } as never,
    { get: () => undefined } as never,
    prisma as never,
  )
  return { service, recordReconcileSyncHealth, upsertFromNormalized, prisma }
}

describe('ReconcileService missedByWebhook', () => {
  it('quiet reconcile with no new orders records missedByWebhook 0', async () => {
    const { service, recordReconcileSyncHealth } = makeService({ orders: [] })
    const result = await service.reconcileConnection(connection())
    expect(result.missedByWebhook).toBe(0)
    expect(recordReconcileSyncHealth).toHaveBeenCalledWith('c1', {
      missedByWebhook: 0,
      webhookDeliveryFailed: false,
    })
  })

  it('counts a missed order imported by reconcile', async () => {
    const { service, recordReconcileSyncHealth } = makeService({
      orders: [order('99', '2026-12-20T10:05:00Z')],
      existing: null,
    })
    const result = await service.reconcileConnection(connection())
    expect(result.missedByWebhook).toBe(1)
    expect(recordReconcileSyncHealth).toHaveBeenCalledWith(
      'c1',
      expect.objectContaining({ missedByWebhook: 1 }),
    )
  })

  it('does not count the first backfill as missed', async () => {
    const { service, recordReconcileSyncHealth, prisma } = makeService({
      orders: [order('99', '2026-12-20T10:05:00Z')],
      existing: null,
    })
    const result = await service.reconcileConnection(connection({ lastReconciledAt: null }))
    expect(result.missedByWebhook).toBe(0)
    expect(prisma.order.findFirst).not.toHaveBeenCalled()
    expect(recordReconcileSyncHealth).toHaveBeenCalledWith(
      'c1',
      expect.objectContaining({ missedByWebhook: 0 }),
    )
  })

  it('does not count an order webhooks already stored', async () => {
    const { service, recordReconcileSyncHealth } = makeService({
      orders: [order('99', '2026-12-20T10:05:00Z')],
      existing: { raw: { updated_at: '2026-12-20T10:05:00Z' }, cancelled: false },
    })
    const result = await service.reconcileConnection(connection())
    expect(result.missedByWebhook).toBe(0)
    expect(recordReconcileSyncHealth).toHaveBeenCalledWith(
      'c1',
      expect.objectContaining({ missedByWebhook: 0 }),
    )
  })
})
