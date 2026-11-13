import { INestApplication } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { OrderStatus, PrismaClient } from '@prisma/client'

import { AppModule } from '../app.module'
import { seedTenantDefaults } from '../tenant/tenant-seed'
import { StockService } from './stock.service'
import { WarehouseService } from './warehouse.service'

jest.setTimeout(90_000)

const prisma = new PrismaClient()
const stamp = `${Date.now()}`

describe('Provider-managed warehouses follow the fulfillment account', () => {
  let app: INestApplication
  let warehouses: WarehouseService
  let stock: StockService
  let tenantId = ''
  let providerWarehouseId = ''
  let orderId = ''

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile()
    app = moduleRef.createNestApplication()
    await app.init()
    warehouses = app.get(WarehouseService)
    stock = app.get(StockService)

    const tenant = await prisma.tenant.create({ data: { name: `Boutique PW ${stamp}`, slug: `prov-wh-${stamp}` } })
    tenantId = tenant.id
    await seedTenantDefaults(prisma as never, tenantId)
    providerWarehouseId = (
      await prisma.warehouse.create({
        data: { tenantId, name: 'Shipper', code: 'SHIPPER', kind: 'EXTERNAL_FULFILLMENT', stockLocked: true },
      })
    ).id
    orderId = (
      await prisma.order.create({
        data: {
          tenantId,
          status: OrderStatus.CONFIRMED,
          source: 'manual',
          total: 0,
          customerName: 'Ali',
          customerPhone: '98140001',
          lines: [],
          warehouseId: providerWarehouseId,
        },
      })
    ).id
  })

  afterAll(async () => {
    await prisma.order.deleteMany({ where: { tenantId } })
    await prisma.fulfillmentAccount.deleteMany({ where: { tenantId } })
    await prisma.tenant.delete({ where: { id: tenantId } }).catch(() => undefined)
    await app.close()
    await prisma.$disconnect()
  })

  async function state() {
    const list = await warehouses.listForUi(tenantId)
    const sources = await warehouses.listActiveOrdered(tenantId)
    const preview = await stock.previewOrdersWarehouse(tenantId, [orderId])
    return {
      listed: list.find((w) => w.id === providerWarehouseId),
      ownListed: list.filter((w) => w.id !== providerWarehouseId),
      isSource: sources.some((w) => w.id === providerWarehouseId),
      routed: preview.orders[0]!,
    }
  }

  it('no account connected: the provider warehouse appears nowhere', async () => {
    const s = await state()
    expect(s.listed).toBeUndefined()
    expect(s.ownListed.length).toBeGreaterThan(0)
    expect(s.ownListed.every((w) => w.providerManaged === false)).toBe(true)
    expect(s.isSource).toBe(false)
    expect(s.routed.shipperRouted).toBe(false)
    expect(s.routed.fulfillmentProvider).toBeNull()
  })

  it('DELIVERY_ONLY: the provider is a carrier only, its warehouse is never offered', async () => {
    await prisma.fulfillmentAccount.create({
      data: {
        tenantId,
        provider: 'shipper',
        name: 'Shipper',
        credentialsEnc: 'enc:test',
        warehouseId: providerWarehouseId,
        serviceMode: 'DELIVERY_ONLY',
      },
    })
    const s = await state()
    expect(s.listed).toBeUndefined()
    expect(s.isSource).toBe(false)
    expect(s.routed.shipperRouted).toBe(false)
  })

  it('FULFILLMENT: stock source, flagged provider-managed, its orders are routed to the provider', async () => {
    await prisma.fulfillmentAccount.updateMany({ where: { tenantId }, data: { serviceMode: 'FULFILLMENT' } })
    const s = await state()
    expect(s.listed?.providerManaged).toBe(true)
    expect(s.listed?.fulfillmentProvider).toBe('shipper')
    expect(s.isSource).toBe(true)
    expect(s.routed.shipperRouted).toBe(true)
    expect(s.routed.fulfillmentProvider).toBe('shipper')
  })

  it('FULFILLMENT but disconnected: hidden again', async () => {
    await prisma.fulfillmentAccount.updateMany({ where: { tenantId }, data: { status: 'DISCONNECTED' } })
    const s = await state()
    expect(s.listed).toBeUndefined()
    expect(s.isSource).toBe(false)
    expect(s.routed.shipperRouted).toBe(false)
  })
})
