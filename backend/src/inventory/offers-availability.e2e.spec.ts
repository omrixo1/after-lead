process.env.E2E_SKIP_WEBHOOK_BOOT = '1'

import { INestApplication } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { PrismaClient } from '@prisma/client'

import { AppModule } from '../app.module'
import { TurnstileService } from '../auth/turnstile.service'
import { OffersService } from './offers.service'
import { WmsLocationService } from './wms-location.service'
import { WmsPrepackService } from './wms-prepack.service'

jest.setTimeout(120_000)

const prisma = new PrismaClient()
const stamp = `${Date.now()}`

/** Stock side of the « + Ajouter » offer chips: free units (disable chips) and ready bag sizes (green dot). */
describe('offer availability (free units + ready bags)', () => {
  let app: INestApplication
  let tenantId = ''
  let warehouseId = ''
  let locationId = ''
  let seq = 0

  async function variant(opts: { onHand?: number; reserved?: number; tracked?: boolean; sellWithoutStock?: boolean } = {}) {
    seq += 1
    const product = await prisma.product.create({
      data: { tenantId, title: `Cire ${seq}`, sellWithoutStock: opts.sellWithoutStock ?? false },
    })
    const v = await prisma.variant.create({
      data: {
        tenantId,
        productId: product.id,
        title: 'Default',
        sku: `OA-${seq}-${stamp}`,
        inventoryTracked: opts.tracked ?? true,
      },
    })
    if (opts.onHand != null) {
      await prisma.inventoryLevel.create({
        data: { variantId: v.id, warehouseId, locationId, onHand: opts.onHand, reserved: opts.reserved ?? 0 },
      })
    }
    return v.id
  }

  async function bag(variantId: string, size: number, parcels: number, reserved = 0) {
    const t = await app.get(WmsPrepackService).createTemplate(tenantId, null, { lines: [{ variantId, qty: size }] })
    await prisma.wmsPrepackStock.create({
      data: { tenantId, warehouseId, templateId: t.id, qtyParcels: parcels, qtyReserved: reserved },
    })
  }

  const view = async (id: string) => (await app.get(OffersService).availabilityFor(tenantId, [id])).get(id)!

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(TurnstileService)
      .useValue({ verifyTurnstileToken: async () => true })
      .compile()
    app = moduleRef.createNestApplication()
    await app.init()
    tenantId = (await prisma.tenant.create({ data: { name: `OA ${stamp}`, slug: `oa-${stamp}` } })).id
    await prisma.tenantInventorySettings.create({ data: { tenantId, reservationMode: 'SHELF' } })
    warehouseId = (
      await prisma.warehouse.create({ data: { tenantId, name: 'Entrepôt OA', code: `OA-${stamp}`, isDefault: true } })
    ).id
    const locations = app.get(WmsLocationService)
    await locations.seedWarehouse(tenantId, warehouseId)
    locationId = await locations.defaultLocationId(tenantId, warehouseId)
  })

  afterAll(async () => {
    await app.close()
    await prisma.$disconnect()
  })

  it('free units = on hand − reserved; no ready bag by default', async () => {
    const id = await variant({ onHand: 5, reserved: 2 })
    expect(await view(id)).toMatchObject({ tracked: true, available: 3, readyBags: [] })
  })

  it('lists the sizes that have at least one FREE ready bag (reserved bags do not count)', async () => {
    const id = await variant({ onHand: 20 })
    await bag(id, 2, 3)
    await bag(id, 3, 1, 1) // its only parcel is reserved by an order
    expect((await view(id)).readyBags).toEqual([2])
  })

  it('never blocks an untracked product, a product sold without stock, or a variant without stock rows', async () => {
    expect(await view(await variant({ onHand: 0, tracked: false }))).toMatchObject({ tracked: false, available: null })
    expect(await view(await variant({ onHand: 0, sellWithoutStock: true }))).toMatchObject({ tracked: false, available: null })
    expect(await view(await variant({}))).toMatchObject({ tracked: true, available: 0 })
  })

  it('never blocks a pack (bundle) or a legacy quantity-offer variant: they own no shelf stock', async () => {
    const pack = await variant({})
    await prisma.variant.update({ where: { id: pack }, data: { isBundle: true } })
    expect(await view(pack)).toMatchObject({ tracked: false, available: null })
    const offer = await variant({})
    await prisma.variant.update({ where: { id: offer }, data: { isQuantityOffer: true, isBundle: true } })
    expect(await view(offer)).toMatchObject({ tracked: false, available: null })
  })

  it('parcel mode: units locked in reserved bags are not available', async () => {
    await prisma.tenantInventorySettings.update({ where: { tenantId }, data: { reservationMode: 'PARCEL_ONLY' } })
    // The settings are cached for a few seconds in other services; this method reads them directly.
    const id = await variant({ onHand: 10 })
    await bag(id, 3, 2, 2) // 2 reserved bags of 3 = 6 units gone
    expect(await view(id)).toMatchObject({ tracked: true, available: 4, readyBags: [] })
    await prisma.tenantInventorySettings.update({ where: { tenantId }, data: { reservationMode: 'SHELF' } })
  })
})
