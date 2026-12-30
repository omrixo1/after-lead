import { IntigoCreateQueueService } from './intigo-create-queue.service'

describe('IntigoCreateQueueService', () => {
  const order = {
    id: 'o1',
    tenantId: 't1',
    status: 'CONFIRMED',
    cancelled: false,
    trackingNumber: null as string | null,
    carrier: null as string | null,
    shipmentLastError: null as string | null,
    releasedToWarehouseAt: new Date() as Date | null,
    assignedCarrierAccountId: 'acc-intigo',
    warehouseId: 'wh-1',
    shippingGov: 'Tunis',
    shippingCity: 'Tunis',
    boutiqueId: null,
    externalNumber: '#9001',
  }

  function makeQueue(opts?: { createOk?: boolean; error?: string }) {
    const createOk = opts?.createOk !== false
    const prisma = {
      tenantInventorySettings: {
        findUnique: jest.fn(async () => ({ reservationMode: 'PARCEL_ONLY' })),
      },
      order: {
        findMany: jest.fn(async () => [{ ...order }]),
        findFirst: jest.fn(async () => ({ cancelled: false, status: 'CONFIRMED' })),
        updateMany: jest.fn(async () => ({ count: 1 })),
      },
      carrierAccount: {
        findFirst: jest.fn(async () => ({ id: 'acc-intigo', tenantId: 't1', carrierKey: 'intigo' })),
      },
      tenant: {
        findUnique: jest.fn(async () => ({ slug: 'vea' })),
      },
    }
    const intigo = {
      createParcelsForOrders: jest.fn(async () => {
        const outcomes = new Map()
        outcomes.set(
          order.id,
          createOk ? { ok: true, trackingNumber: '12345S7' } : { ok: false, error: opts?.error ?? 'solde insuffisant' },
        )
        return outcomes
      }),
      persistCreateOutcome: jest.fn(async (_id: string, _acc: string, outcome: { ok: boolean; trackingNumber?: string }) => {
        if (outcome.ok) {
          order.trackingNumber = outcome.trackingNumber ?? null
          order.carrier = 'intigo'
        }
      }),
    }
    const orderCarriers = {
      ensureAssigned: jest.fn(async () => new Map()),
      resolveMany: jest.fn(async () => new Map([[order.id, { id: 'acc-intigo', carrierKey: 'intigo', name: 'Intigo' }]])),
    }
    const shipments = { cancelAtCarrier: jest.fn(async () => undefined) }
    const queue = new IntigoCreateQueueService(
      prisma as never,
      intigo as never,
      orderCarriers as never,
      shipments as never,
    )
    return { queue, prisma, intigo, order }
  }

  beforeEach(() => {
    order.trackingNumber = null
    order.carrier = null
    order.shipmentLastError = null
    order.releasedToWarehouseAt = new Date()
    process.env.JOBS_TENANT_ALLOWLIST = 'vea'
  })

  it('stores the NID after a successful create', async () => {
    const { queue, intigo } = makeQueue()
    await queue.enqueueIfReady('t1', ['o1'])
    await queue.drain(['t1'])
    expect(intigo.createParcelsForOrders).toHaveBeenCalled()
    expect(intigo.persistCreateOutcome).toHaveBeenCalledWith(
      'o1',
      'acc-intigo',
      expect.objectContaining({ ok: true, trackingNumber: '12345S7' }),
    )
  })

  it('keeps the create error on the order and does not invent a NID', async () => {
    const { queue, intigo, prisma } = makeQueue({ createOk: false, error: 'solde insuffisant' })
    await queue.enqueueIfReady('t1', ['o1'])
    await queue.drain(['t1'])
    expect(intigo.persistCreateOutcome).toHaveBeenCalledWith(
      'o1',
      'acc-intigo',
      expect.objectContaining({ ok: false, error: 'solde insuffisant' }),
    )
    expect(prisma.order.updateMany).toHaveBeenCalled()
  })

  it('does not create or write an error on a real tenant from a local API', async () => {
    const prevJest = process.env.JEST_WORKER_ID
    const prevEnv = process.env.NODE_ENV
    delete process.env.JEST_WORKER_ID
    process.env.NODE_ENV = 'development'
    process.env.JOBS_TENANT_ALLOWLIST = 'vea,wms-demo-test'
    try {
      const { queue, intigo, prisma } = makeQueue()
      prisma.tenant.findUnique = jest.fn(async () => ({ slug: 'dolera' }))
      await queue.enqueueIfReady('t1', ['o1'])
      await queue.drain(['t1'])
      expect(intigo.createParcelsForOrders).not.toHaveBeenCalled()
      expect(prisma.order.updateMany).not.toHaveBeenCalled()
    } finally {
      if (prevJest) process.env.JEST_WORKER_ID = prevJest
      else delete process.env.JEST_WORKER_ID
      if (prevEnv === undefined) delete process.env.NODE_ENV
      else process.env.NODE_ENV = prevEnv
    }
  })

  it('does not create a parcel for a confirmed order that was not transmitted', async () => {
    const { queue, intigo } = makeQueue()
    order.releasedToWarehouseAt = null
    await queue.enqueueIfReady('t1', ['o1'])
    await queue.drain(['t1'])
    expect(intigo.createParcelsForOrders).not.toHaveBeenCalled()
  })

  it('retries a transient error only after the order was transmitted', async () => {
    const { queue, intigo, prisma } = makeQueue()
    order.shipmentLastError = 'ETIMEDOUT'
    prisma.order.findMany = jest.fn(async (args?: { where?: { shipmentLastError?: unknown } }) => {
      if (args?.where && 'shipmentLastError' in (args.where ?? {})) {
        return [{ id: order.id, tenantId: order.tenantId, shipmentLastError: order.shipmentLastError }]
      }
      return [{ ...order }]
    }) as never
    await queue.enqueueTransientRetries(['t1'])
    await queue.drain(['t1'])
    expect(intigo.createParcelsForOrders).toHaveBeenCalled()
  })
})
