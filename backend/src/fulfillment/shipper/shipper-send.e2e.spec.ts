// The Shipper fulfillment (3PL) code is kept behind FEATURE_SHIPPER_FULFILLMENT (off in prod): these specs cover it.
process.env.FEATURE_SHIPPER_FULFILLMENT = 'true'

import { PrismaClient } from '@prisma/client'

import type { ShipperFetch } from './shipper-client'
import { STALE_SENDING_MS, ShipperService } from './shipper.service'

jest.setTimeout(60_000)

const prisma = new PrismaClient()
const stamp = `${Date.now()}`
const divisions = {
  level1: [{ id: 1, name: 'Tunis', level: 1, parent_id: null }],
  level2: [{ id: 2, name: 'La Marsa', level: 2, parent_id: 1 }],
}

/** Shipper HTTP stub: counts order creations, answers order searches from `remote`. */
function shipperStub(opts: { create?: { status: number; body?: unknown }; search?: 'fail' } = {}) {
  const calls = { creates: 0, searches: 0, lastBody: null as Record<string, unknown> | null }
  const remote: Array<{ id: number; external_order_id: string }> = []
  const fetchImpl: ShipperFetch = async (input) => {
    const path = input.url.replace('https://server.shipper.network/api/v1', '')
    if (input.method === 'POST' && path === '/orders') {
      calls.creates += 1
      calls.lastBody = input.body ? (JSON.parse(input.body) as Record<string, unknown>) : null
      const answer = opts.create ?? { status: 201, body: { id: 9000 + calls.creates } }
      return { status: answer.status, body: answer.body ?? {}, headers: {} }
    }
    if (input.method === 'GET' && path.startsWith('/orders?')) {
      calls.searches += 1
      if (opts.search === 'fail') return { status: 503, body: {}, headers: {} }
      return { status: 200, body: { data: remote }, headers: {} }
    }
    return { status: 404, body: {}, headers: {} }
  }
  return { fetchImpl, calls, remote }
}

describe('Shipper send on a real database: claim, uncertain answers, recovery', () => {
  const transition = jest.fn(async () => ({ appliedStatus: 'AT_FULFILLMENT' }))
  const svc = new ShipperService(
    prisma as never,
    { encryptUtf8: (v: string) => `enc:${v}`, decryptUtf8: (v: string) => v.replace(/^enc:/, '') } as never,
    { getBaseUrl: () => 'https://api.example.test' } as never,
    { transition } as never,
    { resolveStageId: async () => null } as never,
    { applyChannelOnHandTarget: async () => undefined } as never,
  )
  let tenantId = ''
  let accountId = ''
  let variantId = ''
  let seq = 0

  async function newOrder(data: { status?: 'CONFIRMED' | 'CANCELLED' } = {}) {
    seq += 1
    return prisma.order.create({
      data: {
        tenantId,
        status: data.status ?? 'CONFIRMED',
        source: 'manual',
        total: 27,
        externalNumber: `SHP-${stamp}-${seq}`,
        customerName: 'Ali Ben Salah',
        customerPhone: `9812${String(seq).padStart(4, '0')}`,
        shippingGov: 'Tunis',
        shippingCity: 'La Marsa',
        shippingAddress: '12 rue des Jasmins',
        lines: [{ variantId, quantity: 1, unitPrice: 20, lineType: 'PRODUCT' }],
      },
    })
  }

  async function makeStale(orderId: string) {
    await prisma.order.update({
      where: { id: orderId },
      data: { updatedAt: new Date(Date.now() - STALE_SENDING_MS - 60_000) },
    })
  }

  beforeAll(async () => {
    const tenant = await prisma.tenant.create({ data: { name: `Boutique ${stamp}`, slug: `shp-${stamp}` } })
    tenantId = tenant.id
    const warehouse = await prisma.warehouse.create({
      data: { tenantId, name: 'Shipper', code: 'SHIPPER', kind: 'EXTERNAL_FULFILLMENT', stockLocked: true },
    })
    const account = await prisma.fulfillmentAccount.create({
      data: {
        tenantId,
        provider: 'shipper',
        name: 'Shipper',
        credentialsEnc: 'enc:test-key',
        warehouseId: warehouse.id,
        divisionsJson: divisions,
      },
    })
    accountId = account.id
    const product = await prisma.product.create({ data: { tenantId, title: 'Sac' } })
    const variant = await prisma.variant.create({ data: { tenantId, productId: product.id, sku: `SKU-${stamp}` } })
    variantId = variant.id
    await prisma.fulfillmentProductMapping.create({
      data: { accountId, externalVariantId: `uuid-${stamp}`, variantId },
    })
  })

  beforeEach(() => transition.mockClear())

  afterAll(async () => {
    await prisma.order.deleteMany({ where: { tenantId } })
    await prisma.fulfillmentAccount.deleteMany({ where: { tenantId } })
    await prisma.variant.deleteMany({ where: { tenantId } })
    await prisma.product.deleteMany({ where: { tenantId } })
    await prisma.warehouse.deleteMany({ where: { tenantId } })
    await prisma.tenant.deleteMany({ where: { id: tenantId } })
    await prisma.$disconnect()
  })

  it('sends a fresh order (fulfillmentError NULL) exactly once', async () => {
    const order = await newOrder()
    const stub = shipperStub()
    const first = await svc.sendOrders({ tenantId, orderIds: [order.id], fetchImpl: stub.fetchImpl })
    expect(first.results[0]).toMatchObject({ ok: true, shipperOrderId: '9001' })
    const again = await svc.sendOrders({ tenantId, orderIds: [order.id], fetchImpl: stub.fetchImpl })
    expect(again.results[0]).toMatchObject({ ok: true, shipperOrderId: '9001' })
    expect(stub.calls.creates).toBe(1)
    const row = await prisma.order.findUniqueOrThrow({ where: { id: order.id } })
    expect(row).toMatchObject({ fulfillmentExternalId: '9001', fulfillmentError: null })
    expect(transition).toHaveBeenCalledTimes(1)
  })

  it('two concurrent sends create the order once', async () => {
    const order = await newOrder()
    const stub = shipperStub()
    await Promise.all([
      svc.sendOrders({ tenantId, orderIds: [order.id], fetchImpl: stub.fetchImpl }),
      svc.sendOrders({ tenantId, orderIds: [order.id], fetchImpl: stub.fetchImpl }),
    ])
    expect(stub.calls.creates).toBe(1)
  })

  it('an uncertain answer keeps SENDING; recovery adopts the order Shipper created', async () => {
    const order = await newOrder()
    const failing = shipperStub({ create: { status: 502 } })
    const sent = await svc.sendOrders({ tenantId, orderIds: [order.id], fetchImpl: failing.fetchImpl })
    expect(sent.results[0].ok).toBe(false)
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).fulfillmentError).toBe('SENDING')

    const retry = await svc.sendOrders({ tenantId, orderIds: [order.id], fetchImpl: failing.fetchImpl })
    expect(retry.results[0]).toMatchObject({ ok: false, error: 'Envoi déjà en cours' })

    await makeStale(order.id)
    const recovering = shipperStub()
    recovering.remote.push({ id: 777, external_order_id: order.externalNumber! })
    await svc.recoverStaleSends(accountId, recovering.fetchImpl)
    expect(recovering.calls.creates).toBe(0)
    const row = await prisma.order.findUniqueOrThrow({ where: { id: order.id } })
    expect(row).toMatchObject({ fulfillmentExternalId: '777', fulfillmentError: null })
    expect(transition).toHaveBeenCalledTimes(1)
  })

  it('recovery sends again when Shipper has no such order', async () => {
    const order = await newOrder()
    await svc.sendOrders({ tenantId, orderIds: [order.id], fetchImpl: shipperStub({ create: { status: 500 } }).fetchImpl })
    await makeStale(order.id)
    const stub = shipperStub()
    await svc.recoverStaleSends(accountId, stub.fetchImpl)
    expect(stub.calls.searches).toBe(1)
    expect(stub.calls.creates).toBe(1)
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).fulfillmentExternalId).toBe('9001')
  })

  it('never re-creates while the lookup itself fails', async () => {
    const order = await newOrder()
    await svc.sendOrders({ tenantId, orderIds: [order.id], fetchImpl: shipperStub({ create: { status: 500 } }).fetchImpl })
    await makeStale(order.id)
    const stub = shipperStub({ search: 'fail' })
    await svc.recoverStaleSends(accountId, stub.fetchImpl)
    expect(stub.calls.creates).toBe(0)
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).fulfillmentError).toBe('SENDING')
  })

  it('a stale order cancelled meanwhile only adopts the Shipper id, without a transition', async () => {
    const order = await newOrder()
    await svc.sendOrders({ tenantId, orderIds: [order.id], fetchImpl: shipperStub({ create: { status: 504 } }).fetchImpl })
    await prisma.order.update({ where: { id: order.id }, data: { status: 'CANCELLED' } })
    await makeStale(order.id)
    transition.mockClear()
    const stub = shipperStub()
    stub.remote.push({ id: 888, external_order_id: order.externalNumber! })
    await svc.recoverStaleSends(accountId, stub.fetchImpl)
    expect(stub.calls.creates).toBe(0)
    expect(transition).not.toHaveBeenCalled()
    const row = await prisma.order.findUniqueOrThrow({ where: { id: order.id } })
    expect(row).toMatchObject({ status: 'CANCELLED', fulfillmentExternalId: '888', fulfillmentError: null })
  })

  it('uses the account store name and auto_fulfill setting, else the tenant name', async () => {
    const stub = shipperStub()
    const first = await newOrder()
    await svc.sendOrders({ tenantId, orderIds: [first.id], fetchImpl: stub.fetchImpl })
    expect(stub.calls.lastBody).toMatchObject({ store_name: `Boutique ${stamp}`, auto_fulfill: true, is_cod: true })

    await prisma.fulfillmentAccount.update({ where: { id: accountId }, data: { storeName: 'Ma Boutique', autoFulfill: false } })
    const second = await newOrder()
    await svc.sendOrders({ tenantId, orderIds: [second.id], fetchImpl: stub.fetchImpl })
    expect(stub.calls.lastBody).toMatchObject({ store_name: 'Ma Boutique', auto_fulfill: false })
    await prisma.fulfillmentAccount.update({ where: { id: accountId }, data: { storeName: null, autoFulfill: true } })
  })

  it('a 4xx refusal is final: the error is stored and a later send creates normally', async () => {
    const order = await newOrder()
    const refused = await svc.sendOrders({
      tenantId,
      orderIds: [order.id],
      fetchImpl: shipperStub({ create: { status: 422, body: { error: 'division_2 is invalid' } } }).fetchImpl,
    })
    expect(refused.results[0]).toMatchObject({ ok: false, error: 'Délégation invalide' })
    const stub = shipperStub()
    const retry = await svc.sendOrders({ tenantId, orderIds: [order.id], fetchImpl: stub.fetchImpl })
    expect(retry.results[0].ok).toBe(true)
    expect(stub.calls.searches).toBe(0)
    expect(stub.calls.creates).toBe(1)
  })
})
