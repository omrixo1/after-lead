import { WEBHOOK_MAX_ATTEMPTS, WebhookWorker } from './webhook-worker'

describe('WebhookWorker DEAD', () => {
  it(`passe en DEAD après ${WEBHOOK_MAX_ATTEMPTS} tentatives`, async () => {
    const receiptUpdate = jest.fn()
    const prisma = {
      webhookReceipt: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'r1',
          connectionId: 'c1',
          topic: 'orders/create',
          payload: {},
          attempts: WEBHOOK_MAX_ATTEMPTS,
          connection: { id: 'c1', tenantId: 't1', provider: 'shopify' },
        }),
        update: receiptUpdate,
      },
      appConnection: { update: jest.fn() },
    }
    const registry = {
      get: () => ({
        normalizeOrder: () => {
          throw new Error('boom')
        },
      }),
    }
    const worker = new WebhookWorker(prisma as never, registry as never, {} as never, {
      recordAuthFailure: jest.fn(),
    } as never)

    await worker.process('r1')

    expect(receiptUpdate).toHaveBeenCalledWith({
      where: { id: 'r1' },
      data: expect.objectContaining({ status: 'DEAD' }),
    })
  })

  it('remet en PENDING si tentatives < max', async () => {
    const receiptUpdate = jest.fn()
    const prisma = {
      webhookReceipt: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'r1',
          connectionId: 'c1',
          topic: 'orders/create',
          payload: {},
          attempts: 2,
          connection: { id: 'c1', tenantId: 't1', provider: 'shopify' },
        }),
        update: receiptUpdate,
      },
      appConnection: { update: jest.fn() },
    }
    const registry = {
      get: () => ({
        normalizeOrder: () => {
          throw new Error('boom')
        },
      }),
    }
    const worker = new WebhookWorker(prisma as never, registry as never, {} as never, {
      recordAuthFailure: jest.fn(),
    } as never)

    await worker.process('r1')

    expect(receiptUpdate).toHaveBeenCalledWith({
      where: { id: 'r1' },
      data: expect.objectContaining({ status: 'PENDING' }),
    })
  })
})
