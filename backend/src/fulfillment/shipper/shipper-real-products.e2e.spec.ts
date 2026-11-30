import { PrismaClient } from '@prisma/client'

import type { ShipperFetch } from './shipper-client'
import * as backgroundJobs from '../../common/background-jobs'
import * as jobsScope from '../../common/jobs-scope'
import { ShipperCron } from './shipper.cron'
import { ShipperProductLinkService } from './shipper-product-links.service'
import { ShipperService } from './shipper.service'

jest.setTimeout(60_000)

const prisma = new PrismaClient()
const stamp = `${Date.now()}`
const divisions = {
  level1: [{ id: 1, name: 'Tunis', level: 1, parent_id: null }],
  level2: [{ id: 2, name: 'La Marsa', level: 2, parent_id: 1 }],
}

/** Shipper stub: the catalog the merchant created by hand, order creation, tracking. */
function shipperStub(catalog: unknown[]) {
  const calls = { creates: 0, bodies: [] as Array<Record<string, unknown>> }
  const fetchImpl: ShipperFetch = async (input) => {
    const path = input.url.replace('https://server.shipper.network/api/v1', '')
    if (input.method === 'GET' && path.startsWith('/products?')) {
      return { status: 200, body: { data: catalog, pagination: { last_page: 1 } }, headers: {} }
    }
    if (input.method === 'POST' && path === '/orders') {
      calls.creates += 1
      calls.bodies.push(JSON.parse(input.body ?? '{}') as Record<string, unknown>)
      return { status: 201, body: { id: 7000 + calls.creates }, headers: {} }
    }
    if (input.method === 'GET' && /^\/orders\/\d+$/.test(path)) {
      return {
        status: 200,
        body: { shipments: [{ tracking_numbers: [{ number: `TRK-${path.slice(8)}` }] }] },
        headers: {},
      }
    }
    return { status: 404, body: {}, headers: {} }
  }
  return { fetchImpl, calls }
}

const SHIPPER_CATALOG = [
  {
    uuid: 'p-wax',
    name: 'Selling Plans Ski Wax',
    sku: null,
    variants: [
      { uuid: 'o-std', name: 'Standard', sku: 'wax-std' }, // case-insensitive match
      { uuid: 'o-special', name: 'Special', sku: 'WAX-SPECIAL' },
    ],
  },
  { uuid: 'p-other', name: 'Autre produit', sku: 'OTHER-REF', variants: [] },
  { uuid: 'p-dup-1', name: 'Doublon A', sku: 'DUP-1', variants: [] },
  { uuid: 'p-dup-2', name: 'Doublon B', sku: 'DUP-1', variants: [] },
]

describe('Shipper delivery only sends the real products (linked by SKU)', () => {
  const applyOnHand = jest.fn(async () => undefined)
  const svc = new ShipperService(
    prisma as never,
    { encryptUtf8: (v: string) => `enc:${v}`, decryptUtf8: (v: string) => v.replace(/^enc:/, '') } as never,
    { getBaseUrl: () => 'https://api.example.test' } as never,
    { transition: jest.fn() } as never,
    { resolveStageId: async () => null } as never,
    { applyChannelOnHandTarget: applyOnHand } as never,
  )
  const links = new ShipperProductLinkService(prisma as never)
  let tenantId = ''
  let accountId = ''
  const v: Record<string, string> = {}
  let seq = 0

  async function newOrder(
    lines: Array<Record<string, unknown>>,
    total: number,
    shippingFee = 0,
  ) {
    seq += 1
    return prisma.order.create({
      data: {
        tenantId,
        status: 'CONFIRMED',
        source: 'manual',
        total,
        shippingFee,
        isCod: true,
        externalNumber: `RP-${stamp}-${seq}`,
        customerName: 'Ali Ben Salah',
        customerPhone: `9813${String(seq).padStart(4, '0')}`,
        shippingGov: 'Tunis',
        shippingCity: 'La Marsa',
        shippingAddress: '12 rue des Jasmins',
        lines: lines as never,
      },
    })
  }

  beforeAll(async () => {
    const tenant = await prisma.tenant.create({ data: { name: `Boutique ${stamp}`, slug: `rp-${stamp}` } })
    tenantId = tenant.id
    const account = await prisma.fulfillmentAccount.create({
      data: {
        tenantId,
        provider: 'shipper',
        name: 'Shipper',
        credentialsEnc: 'enc:test-key',
        serviceMode: 'DELIVERY_ONLY',
        autoFulfill: false,
        divisionsJson: divisions,
        deliveryProductExternalId: 'generic-uuid',
      },
    })
    accountId = account.id
    const product = await prisma.product.create({ data: { tenantId, title: 'Selling Plans Ski Wax' } })
    const make = (key: string, data: Record<string, unknown>) =>
      prisma.variant
        .create({ data: { tenantId, productId: product.id, ...data } as never })
        .then((row) => {
          v[key] = row.id
        })
    await make('std', { sku: 'WAX-STD', title: 'Standard', price: 24.95 })
    await make('special', { sku: 'WAX-SPECIAL', title: 'Special', price: 30 })
    await make('sample', { sku: 'WAX-SAMPLE', title: 'Sample', price: 5 })
    await make('nosku', { sku: null, title: 'Sans SKU', price: 9 })
    await make('offer2', { title: '2 pièces', price: 49.9, isBundle: true, isQuantityOffer: true })
    await make('pack', { title: 'Pack', price: 55, isBundle: true })
    await prisma.bundleComponent.createMany({
      data: [
        { bundleVariantId: v.offer2!, componentVariantId: v.std!, qty: 2 },
        { bundleVariantId: v.pack!, componentVariantId: v.std!, qty: 1 },
        { bundleVariantId: v.pack!, componentVariantId: v.special!, qty: 1 },
      ],
    })
  })

  afterAll(async () => {
    await prisma.order.deleteMany({ where: { tenantId } })
    await prisma.fulfillmentAccount.deleteMany({ where: { tenantId } })
    await prisma.bundleComponent.deleteMany({ where: { bundleVariant: { tenantId } } })
    await prisma.variant.deleteMany({ where: { tenantId } })
    await prisma.product.deleteMany({ where: { tenantId } })
    await prisma.tenant.deleteMany({ where: { id: tenantId } })
    await prisma.$disconnect()
  })

  it('sync links the variants whose SKU equals the Shipper Référence (option or product), never a shared one', async () => {
    const stub = shipperStub(SHIPPER_CATALOG)
    const res = await svc.syncProducts(accountId, stub.fetchImpl)
    expect(res.products).toBe(5)
    const table = await links.table(tenantId, {})
    const status = Object.fromEntries(table.rows.map((r) => [r.sku ?? 'none', r.status]))
    expect(status).toEqual({
      'WAX-STD': 'linked',
      'WAX-SPECIAL': 'linked',
      'WAX-SAMPLE': 'not_created',
      none: 'sku_missing',
    })
    expect(table.rows.find((r) => r.sku === 'WAX-STD')?.shipper).toMatchObject({ name: 'Selling Plans Ski Wax Standard' })
    // Packs / offers are not listed: they are sent as their components.
    expect(table.total).toBe(4)
    expect(table.counts).toMatchObject({ all: 4, linked: 2, notCreated: 1, skuMissing: 1 })
  })

  it('2 × WAX-STD with the −20 % offer: Shipper receives ONE line, quantity 2, total 39.920; tracking comes back', async () => {
    const stub = shipperStub(SHIPPER_CATALOG)
    const order = await newOrder(
      [{ variantId: v.offer2, quantity: 1, unitPrice: 49.9, lineType: 'PRODUCT', title: '2 pièces' }],
      39.92,
    )
    const sent = await svc.createDeliveryOnlyParcel({ tenantId, orderId: order.id, fetchImpl: stub.fetchImpl })
    expect(sent.trackingNumber).toBe('TRK-7001')
    expect(stub.calls.bodies[0]).toMatchObject({
      items: [{ id: 'o-std', quantity: 2, total_price: 39.92 }],
      shipping_total: 0,
    })
    expect(JSON.stringify(stub.calls.bodies[0])).not.toContain('generic-uuid')
  })

  it('the same offer as a line of quantity 2 and a shipping fee: items add up to total − fee', async () => {
    const stub = shipperStub(SHIPPER_CATALOG)
    const order = await newOrder([{ variantId: v.std, quantity: 2, unitPrice: 24.95, lineType: 'PRODUCT' }], 46.92, 7)
    await svc.createDeliveryOnlyParcel({ tenantId, orderId: order.id, fetchImpl: stub.fetchImpl })
    expect(stub.calls.bodies[0]).toMatchObject({
      items: [{ id: 'o-std', quantity: 2, total_price: 39.92 }],
      shipping_total: 7,
    })
  })

  it('a pack of different products sends each component as its own line', async () => {
    const stub = shipperStub(SHIPPER_CATALOG)
    const order = await newOrder([{ variantId: v.pack, quantity: 1, unitPrice: 55, lineType: 'PRODUCT' }], 55)
    await svc.createDeliveryOnlyParcel({ tenantId, orderId: order.id, fetchImpl: stub.fetchImpl })
    const items = (stub.calls.bodies[0]!.items ?? []) as Array<{ id: string; quantity: number; total_price: number }>
    expect(items.map((i) => [i.id, i.quantity]).sort()).toEqual([
      ['o-special', 1],
      ['o-std', 1],
    ])
    expect(Math.round(items.reduce((s, i) => s + i.total_price, 0) * 1000)).toBe(55_000)
  })

  it('pre-check names what is missing (scan time); the send stops at once, nothing reaches Shipper', async () => {
    const order = await newOrder(
      [
        { variantId: v.std, quantity: 1, unitPrice: 24.95, lineType: 'PRODUCT' },
        { variantId: v.sample, quantity: 1, unitPrice: 5, lineType: 'PRODUCT' },
        { variantId: v.nosku, quantity: 1, unitPrice: 9, lineType: 'PRODUCT' },
      ],
      38.95,
    )
    const found = await links.problemsForOrders(tenantId, [{ id: order.id, lines: order.lines }])
    expect(found.get(order.id)).toEqual([
      { variantId: v.sample, label: 'Selling Plans Ski Wax — Sample', reason: 'unlinked' },
      { variantId: v.nosku, label: 'Selling Plans Ski Wax — Sans SKU', reason: 'sku_missing' },
    ])
    const stub = shipperStub(SHIPPER_CATALOG)
    await expect(
      svc.createDeliveryOnlyParcel({ tenantId, orderId: order.id, fetchImpl: stub.fetchImpl }),
    ).rejects.toThrow(/Produit non créé sur Shipper : Selling Plans Ski Wax — Sample/)
    expect(stub.calls.creates).toBe(0)
    const row = await prisma.order.findUniqueOrThrow({ where: { id: order.id } })
    expect(row.fulfillmentError).toMatch(/Produit non créé sur Shipper/)
  })

  it('manual link for an exception: kept by the next sync, refused when already taken', async () => {
    const stub = shipperStub(SHIPPER_CATALOG)
    const other = await prisma.fulfillmentProductMapping.findFirstOrThrow({
      where: { accountId, externalVariantId: 'p-other' },
    })
    await links.link(tenantId, v.sample!, other.id)
    await svc.syncProducts(accountId, stub.fetchImpl)
    const after = await links.table(tenantId, { search: 'Sample' })
    expect(after.rows[0]).toMatchObject({ status: 'linked', shipper: { manual: true, sku: 'OTHER-REF' } })
    await expect(links.link(tenantId, v.nosku!, other.id)).rejects.toThrow()
    const order = await newOrder([{ variantId: v.sample, quantity: 1, unitPrice: 5, lineType: 'PRODUCT' }], 5)
    await svc.createDeliveryOnlyParcel({ tenantId, orderId: order.id, fetchImpl: stub.fetchImpl })
    expect(stub.calls.bodies[0]).toMatchObject({ items: [{ id: 'p-other', quantity: 1, total_price: 5 }] })
    // Unlinking by hand.
    await links.link(tenantId, v.sample!, null)
    expect((await links.table(tenantId, { search: 'Sample' })).rows[0]!.status).toBe('not_created')
  })

  it('a SKU removed from the variant or a product deleted on Shipper is no longer linked after a sync', async () => {
    await prisma.variant.update({ where: { id: v.special }, data: { sku: 'WAX-OTHER' } })
    const catalog = SHIPPER_CATALOG.filter((p) => p.uuid !== 'p-other')
    await svc.syncProducts(accountId, shipperStub(catalog).fetchImpl)
    const table = await links.table(tenantId, {})
    expect(table.rows.find((r) => r.variantId === v.special)?.status).toBe('not_created')
    const gone = await prisma.fulfillmentProductMapping.findFirstOrThrow({
      where: { accountId, externalVariantId: 'p-other' },
    })
    expect(gone.active).toBe(false)
    await prisma.variant.update({ where: { id: v.special }, data: { sku: 'WAX-SPECIAL' } })
    await svc.syncProducts(accountId, shipperStub(catalog).fetchImpl)
    expect((await links.table(tenantId, {})).rows.find((r) => r.variantId === v.special)?.status).toBe('linked')
  })

  it('stock stays in After Lead: no Shipper quantity is stored or written, the stock sync and its cron skip delivery-only', async () => {
    const withStock = SHIPPER_CATALOG.map((p) => ({
      ...p,
      available_qte: 7,
      variants: p.variants.map((x) => ({ ...x, available_qte: 7 })),
    }))
    const levelsBefore = await prisma.inventoryLevel.count({ where: { variant: { tenantId } } })
    await svc.syncProducts(accountId, shipperStub(withStock).fetchImpl)
    await svc.syncStock(accountId)
    expect(applyOnHand).not.toHaveBeenCalled()
    expect(await prisma.inventoryLevel.count({ where: { variant: { tenantId } } })).toBe(levelsBefore)
    expect(await prisma.fulfillmentProductMapping.count({ where: { accountId, availableQty: { not: 0 } } })).toBe(0)
    // Stock reads never happen on a delivery-only account: the cron only selects 3PL accounts.
    const findMany = jest.fn(async () => [])
    jest.spyOn(backgroundJobs, 'backgroundJobsEnabled').mockReturnValue(true)
    jest.spyOn(jobsScope, 'scopeJobTenants').mockResolvedValue([])
    await new ShipperCron({ fulfillmentAccount: { findMany } } as never, svc).stock()
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ serviceMode: 'FULFILLMENT' }) }),
    )
    // Switching from the 3PL mode forgets old quantities.
    await prisma.fulfillmentProductMapping.updateMany({ where: { accountId }, data: { availableQty: 9 } })
    await prisma.fulfillmentAccount.update({ where: { id: accountId }, data: { serviceMode: 'FULFILLMENT' } })
    jest
      .spyOn(svc as never as { upsertShipperCarrierAccount: () => Promise<string> }, 'upsertShipperCarrierAccount')
      .mockResolvedValue('ca')
    process.env.FEATURE_SHIPPER_FULFILLMENT = 'true'
    await svc.updateSettings(tenantId, { serviceMode: 'DELIVERY_ONLY' })
    expect(await prisma.fulfillmentProductMapping.count({ where: { accountId, availableQty: { not: 0 } } })).toBe(0)
    jest.restoreAllMocks()
  })

  it('« Envoyer un colis générique » (off by default) keeps the one-parcel behaviour', async () => {
    await prisma.fulfillmentAccount.update({ where: { id: accountId }, data: { genericParcel: true } })
    expect(await links.realProductsAccount(tenantId)).toBeNull()
    const stub = shipperStub(SHIPPER_CATALOG)
    const order = await newOrder([{ variantId: v.sample, quantity: 3, unitPrice: 5, lineType: 'PRODUCT' }], 15)
    await svc.createDeliveryOnlyParcel({ tenantId, orderId: order.id, fetchImpl: stub.fetchImpl })
    expect(stub.calls.bodies[0]).toMatchObject({ items: [{ id: 'generic-uuid', quantity: 1, total_price: 15 }] })
    await prisma.fulfillmentAccount.update({ where: { id: accountId }, data: { genericParcel: false } })
  })
})
