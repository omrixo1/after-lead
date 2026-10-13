import { STUCK_PROCESSING_MS, WEBHOOK_MAX_ATTEMPTS, WebhookWorker } from './webhook-worker'

function claimedRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'r1',
    topic: 'orders/create',
    payload: { id: 1 },
    attempts: 1,
    connectionId: 'c1',
    tenantId: 't1',
    provider: 'shopify',
    ...overrides,
  }
}

function makeFailingWorker(attempts: number, receiptUpdateMany = jest.fn()) {
  const prisma = {
    webhookReceipt: {
      findUnique: jest.fn().mockResolvedValue({
        id: 'r1',
        connectionId: 'c1',
        topic: 'orders/create',
        payload: {},
        attempts,
        status: 'PROCESSING',
        connection: { id: 'c1', tenantId: 't1', provider: 'shopify' },
      }),
      update: jest.fn(),
      updateMany: receiptUpdateMany,
    },
    appConnection: { update: jest.fn() },
    $queryRaw: jest.fn(),
    $transaction: jest.fn(async (fn: (tx: unknown) => Promise<unknown>) =>
      fn({
        appConnection: { update: jest.fn() },
        webhookReceipt: { updateMany: jest.fn() },
      }),
    ),
  }
  const registry = {
    get: () => ({
      normalizeOrder: () => {
        throw new Error('boom')
      },
    }),
  }
  const worker = new WebhookWorker(
    prisma as never,
    registry as never,
    {} as never,
    { recordAuthFailure: jest.fn() } as never,
    { reconcileConnection: jest.fn() } as never,
  )
  return { worker, prisma, receiptUpdateMany }
}

describe('WebhookWorker DEAD', () => {
  it(`passe en DEAD après ${WEBHOOK_MAX_ATTEMPTS} tentatives`, async () => {
    const { worker, receiptUpdateMany } = makeFailingWorker(WEBHOOK_MAX_ATTEMPTS)
    await worker.process('r1')
    expect(receiptUpdateMany).toHaveBeenCalledWith({
      where: { id: 'r1', status: 'PROCESSING' },
      data: expect.objectContaining({ status: 'DEAD', processingStartedAt: null }),
    })
  })

  it('remet en PENDING si tentatives < max', async () => {
    const { worker, receiptUpdateMany } = makeFailingWorker(2)
    await worker.process('r1')
    expect(receiptUpdateMany).toHaveBeenCalledWith({
      where: { id: 'r1', status: 'PROCESSING' },
      data: expect.objectContaining({ status: 'PENDING', processingStartedAt: null }),
    })
  })
})

describe('WebhookWorker no double-process', () => {
  it('process est no-op si le receipt n’est plus PROCESSING', async () => {
    const upsert = jest.fn()
    const prisma = {
      webhookReceipt: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'r1',
          status: 'DONE',
          connectionId: 'c1',
          topic: 'orders/create',
          payload: { id: 1 },
          attempts: 1,
          connection: { id: 'c1', tenantId: 't1', provider: 'shopify' },
        }),
        updateMany: jest.fn(),
      },
      $queryRaw: jest.fn(),
      $transaction: jest.fn(),
    }
    const registry = {
      get: () => ({
        normalizeOrder: () => ({ externalId: '1' }),
      }),
    }
    const worker = new WebhookWorker(
      prisma as never,
      registry as never,
      { upsertFromNormalized: upsert } as never,
      {} as never,
      { reconcileConnection: jest.fn() } as never,
    )

    await worker.process('r1')
    expect(upsert).not.toHaveBeenCalled()
    expect(prisma.$transaction).not.toHaveBeenCalled()
  })

  it('un second claimById échoue si déjà PROCESSING (pas de double claim)', async () => {
    const prisma = {
      $queryRaw: jest
        .fn()
        .mockResolvedValueOnce([claimedRow()])
        .mockResolvedValueOnce([]),
      webhookReceipt: {
        findUnique: jest.fn(),
        updateMany: jest.fn(),
      },
    }
    const worker = new WebhookWorker(prisma as never, {} as never, {} as never, {} as never, { reconcileConnection: jest.fn() } as never)

    const first = await worker.claimOneById('r1')
    const second = await worker.claimOneById('r1')
    expect(first).toEqual(expect.objectContaining({ id: 'r1' }))
    expect(second).toBeNull()
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(2)
  })

  it('kick + process : upsert une seule fois même si process rappelé', async () => {
    const upsert = jest.fn().mockResolvedValue(undefined)
    let status: 'PENDING' | 'PROCESSING' | 'DONE' = 'PENDING'
    const claimRaw = jest.fn().mockImplementation(async () => {
      if (status !== 'PENDING') return []
      status = 'PROCESSING'
      return [claimedRow({ payload: { id: 99 } })]
    })
    const prisma = {
      $queryRaw: claimRaw,
      $transaction: jest.fn(async (fn: (tx: unknown) => Promise<unknown>) => {
        const tx = {
          $queryRaw: claimRaw,
          appConnection: { update: jest.fn() },
          webhookReceipt: {
            updateMany: jest.fn().mockImplementation(async ({ where, data }: { where: { status: string }; data: { status: typeof status } }) => {
              if (where.status === status) {
                status = data.status
                return { count: 1 }
              }
              return { count: 0 }
            }),
          },
        }
        return fn(tx)
      }),
      webhookReceipt: {
        findUnique: jest.fn().mockImplementation(async () => ({
          id: 'r1',
          status,
          connectionId: 'c1',
          topic: 'orders/create',
          payload: { id: 99 },
          attempts: 1,
          connection: { id: 'c1', tenantId: 't1', provider: 'shopify' },
        })),
        updateMany: jest.fn().mockImplementation(async ({ where, data }: { where: { status: string }; data: { status: typeof status } }) => {
          if (where.status === status) {
            status = data.status
            return { count: 1 }
          }
          return { count: 0 }
        }),
      },
    }
    const registry = {
      get: () => ({
        normalizeOrder: () => ({
          externalId: '99',
          externalNumber: '#99',
          createdAt: new Date(),
          currency: 'TND',
          total: 10,
          shippingFee: 0,
          isCod: true,
          customer: { name: 'T', phone: '+21622100300' },
          shipping: { city: 'Tunis', address: 'x' },
          lines: [],
          cancelled: false,
        }),
      }),
    }
    const worker = new WebhookWorker(
      prisma as never,
      registry as never,
      { upsertFromNormalized: upsert } as never,
      {} as never,
      { reconcileConnection: jest.fn() } as never,
    )

    await worker.kick('r1')
    await worker.process('r1')
    await worker.kick('r1')

    expect(upsert).toHaveBeenCalledTimes(1)
    expect(status).toBe('DONE')
  })

  it('enqueueKick planifie un setImmediate sans bloquer', async () => {
    const worker = new WebhookWorker({} as never, {} as never, {} as never, {} as never, { reconcileConnection: jest.fn() } as never)
    const kick = jest.spyOn(worker, 'kick').mockResolvedValue('r1')
    worker.enqueueKick('r1')
    expect(kick).not.toHaveBeenCalled()
    await new Promise<void>((resolve) => setImmediate(resolve))
    expect(kick).toHaveBeenCalledWith('r1')
    kick.mockRestore()
  })
})

describe('WebhookWorker stuck PROCESSING reclaim', () => {
  it(`receipt stuck PROCESSING depuis > ${STUCK_PROCESSING_MS / 60000} min → reclaim + process une fois`, async () => {
    const upsert = jest.fn().mockResolvedValue(undefined)
    let status: 'PROCESSING' | 'DONE' = 'PROCESSING'
    let attempts = 1
    const stuckAt = new Date(Date.now() - 3 * 60 * 1000)

    const prisma = {
      $queryRaw: jest.fn().mockImplementation(async () => {
        // claimOne reclaims stuck PROCESSING (attempts++)
        if (status === 'PROCESSING' && attempts === 1) {
          attempts += 1
          return [claimedRow({ id: 'stuck-1', payload: { id: 42 }, attempts })]
        }
        return []
      }),
      $transaction: jest.fn(async (fn: (tx: unknown) => Promise<unknown>) => {
        const tx = {
          appConnection: { update: jest.fn() },
          webhookReceipt: {
            updateMany: jest.fn().mockImplementation(async ({ where, data }: { where: { id: string; status: string }; data: { status: typeof status } }) => {
              if (where.id === 'stuck-1' && where.status === status) {
                status = data.status
                return { count: 1 }
              }
              return { count: 0 }
            }),
          },
        }
        return fn(tx)
      }),
      webhookReceipt: {
        findUnique: jest.fn().mockImplementation(async () => ({
          id: 'stuck-1',
          status,
          connectionId: 'c1',
          topic: 'orders/create',
          payload: { id: 42 },
          attempts,
          processingStartedAt: stuckAt,
          connection: { id: 'c1', tenantId: 't1', provider: 'shopify' },
        })),
        updateMany: jest.fn(),
      },
    }
    const registry = {
      get: () => ({
        normalizeOrder: () => ({
          externalId: '42',
          externalNumber: '#42',
          createdAt: new Date(),
          currency: 'TND',
          total: 10,
          shippingFee: 0,
          isCod: true,
          customer: { name: 'Stuck', phone: '+21622100300' },
          shipping: { city: 'Tunis', address: 'x' },
          lines: [],
          cancelled: false,
        }),
      }),
    }
    const worker = new WebhookWorker(
      prisma as never,
      registry as never,
      { upsertFromNormalized: upsert } as never,
      {} as never,
      { reconcileConnection: jest.fn() } as never,
    )

    // drain-like: claimOne (reclaim stuck) + processClaimed
    const claimed = await worker.claimOne()
    expect(claimed).toEqual(expect.objectContaining({ id: 'stuck-1' }))
    expect(attempts).toBe(2)

    await worker.processClaimed(claimed!)
    expect(upsert).toHaveBeenCalledTimes(1)
    expect(status).toBe('DONE')

    // Second drain: nothing to claim, no second upsert
    const again = await worker.claimOne()
    expect(again).toBeNull()
    await worker.process('stuck-1')
    expect(upsert).toHaveBeenCalledTimes(1)
  })
})
