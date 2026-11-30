process.env.E2E_SKIP_WEBHOOK_BOOT = '1'

import { INestApplication } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { OrderStatus, PrismaClient } from '@prisma/client'

import { AppModule } from '../app.module'
import { TurnstileService } from '../auth/turnstile.service'
import { seedOrderStages, syncModeStages } from './order-stages'
import { OrderWorkflowService } from './order-workflow.service'

jest.setTimeout(120_000)

const prisma = new PrismaClient()
const stamp = `${Date.now()}`

/** Stages are the single source of truth of the order flow: order, groups, mode twins, fulfillment hiding. */
describe('order flow stages', () => {
  let app: INestApplication
  let tenantId = ''
  const actor = { userId: 'owner', role: 'OWNER' as const }

  function order(status: OrderStatus, stageId: string | null) {
    return prisma.order.create({
      data: {
        tenantId,
        source: 'manual',
        status,
        stageId,
        currency: 'TND',
        total: 10,
        shippingFee: 7,
        isCod: true,
        customerName: 'Flow Test',
        customerPhone: '+21620000000',
        shippingCity: 'La Marsa',
        shippingAddress: 'Centre',
        shippingGov: 'Tunis',
        lines: [],
      },
    })
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(TurnstileService)
      .useValue({ verifyTurnstileToken: async () => true })
      .compile()
    app = moduleRef.createNestApplication()
    await app.init()
    tenantId = (await prisma.tenant.create({ data: { name: `OF ${stamp}`, slug: `of-${stamp}` } })).id
    await seedOrderStages(prisma, tenantId)
  })

  afterAll(async () => {
    await prisma.order.deleteMany({ where: { tenantId } })
    await prisma.fulfillmentAccount.deleteMany({ where: { tenantId } })
    await prisma.tenant.deleteMany({ where: { id: tenantId } })
    await app.close()
    await prisma.$disconnect()
  })

  const list = () => app.get(OrderWorkflowService).list(tenantId, actor)

  it('seeds To label and Return in progress as real, visible stages', async () => {
    const { stages } = await list()
    const byStatus = (status: string) => stages.filter((s) => s.globalStatus === status)
    expect(byStatus('RETURN_IN_TRANSIT')).toHaveLength(1)
    expect(byStatus('RETURN_IN_TRANSIT')[0]).toMatchObject({ name: 'Retour en cours', enabled: true, isDefault: true })
    const confirmed = byStatus('CONFIRMED')
    expect(confirmed.map((s) => [s.name, s.modeScope, s.isDefault])).toEqual([
      ['À étiqueter', 'PARCEL_ONLY', false],
      ['Confirmée', 'SHELF', true],
    ])
    expect(confirmed[0]!.nameI18n).toMatchObject({ fr: 'À étiqueter', en: 'To label' })
  })

  it('lists stages in the canonical flow order, grouped, with the current mode active', async () => {
    const shelf = await list()
    expect(shelf.mode).toBe('SHELF')
    const shelfActive = shelf.stages.filter((s) => s.activeInMode).map((s) => s.globalStatus)
    expect(shelfActive).toEqual([
      'PENDING',
      'POSTPONED',
      'CONFIRMED',
      'AWAITING_STOCK',
      'PACKING',
      'READY_TO_SHIP',
      'SHIPPED',
      'OUT_FOR_DELIVERY',
      'DELIVERED',
      'DELIVERY_FAILED',
      'RETURN_IN_TRANSIT',
      'PAID',
      'RETURNED',
      'CANCELLED',
    ])
    // Other-mode stages are listed, flagged inactive.
    expect(shelf.stages.filter((s) => !s.activeInMode).map((s) => s.name)).toEqual(['Attente colis', 'À étiqueter'])
    expect(shelf.stages.find((s) => s.globalStatus === 'PENDING')!.group).toBe('confirmation')
    expect(shelf.stages.find((s) => s.globalStatus === 'PACKING')!.group).toBe('preparation')
    expect(shelf.stages.find((s) => s.globalStatus === 'SHIPPED')!.group).toBe('shipping')
    expect(shelf.stages.find((s) => s.globalStatus === 'RETURNED')!.group).toBe('closing')
  })

  it('switching the reservation mode swaps the CONFIRMED stage and moves its orders (WMS untouched)', async () => {
    const shelfStage = await prisma.orderStage.findFirstOrThrow({
      where: { tenantId, globalStatus: 'CONFIRMED', modeScope: 'SHELF' },
    })
    const toLabel = await prisma.orderStage.findFirstOrThrow({
      where: { tenantId, globalStatus: 'CONFIRMED', modeScope: 'PARCEL_ONLY' },
    })
    const o1 = await order(OrderStatus.CONFIRMED, shelfStage.id)
    const o2 = await order(OrderStatus.CONFIRMED, shelfStage.id)
    const pending = await order(OrderStatus.PENDING, null)

    await syncModeStages(prisma, tenantId, 'PARCEL_ONLY')
    const parcel = await prisma.orderStage.findMany({ where: { tenantId, globalStatus: 'CONFIRMED', hidden: false } })
    expect(parcel.find((s) => s.id === toLabel.id)!.isDefault).toBe(true)
    expect(parcel.find((s) => s.id === shelfStage.id)!.isDefault).toBe(false)
    const moved = await prisma.order.findMany({ where: { id: { in: [o1.id, o2.id] } }, select: { stageId: true } })
    expect(moved.every((o) => o.stageId === toLabel.id)).toBe(true)
    // Orders of other statuses are never touched.
    expect((await prisma.order.findUniqueOrThrow({ where: { id: pending.id } })).stageId).toBeNull()

    await syncModeStages(prisma, tenantId, 'SHELF')
    const back = await prisma.order.findMany({ where: { id: { in: [o1.id, o2.id] } }, select: { stageId: true } })
    expect(back.every((o) => o.stageId === shelfStage.id)).toBe(true)
    expect((await prisma.orderStage.findUniqueOrThrow({ where: { id: shelfStage.id } })).isDefault).toBe(true)
  })

  it('hides At fulfillment stages without a fulfillment center, lists them, and never deletes them', async () => {
    const stage = await prisma.orderStage.create({
      data: {
        tenantId,
        name: 'Manel',
        color: '#0284c7',
        globalStatus: 'AT_FULFILLMENT',
        position: 500,
        enabled: false,
        isDefault: false,
        hidden: false,
      },
    })
    const without = await list()
    expect(without.fulfillmentCenterInUse).toBe(false)
    expect(without.stages.some((s) => s.id === stage.id)).toBe(false)
    expect(without.hiddenFulfillmentStages).toEqual([{ id: stage.id, name: 'Manel' }])
    expect(await prisma.orderStage.count({ where: { id: stage.id } })).toBe(1)

    await prisma.fulfillmentAccount.create({
      data: { tenantId, provider: 'shipper', name: 'Shipper', credentialsEnc: 'x', serviceMode: 'FULFILLMENT' },
    })
    const withCenter = await list()
    expect(withCenter.fulfillmentCenterInUse).toBe(true)
    expect(withCenter.stages.find((s) => s.id === stage.id)).toMatchObject({ group: 'shipping', enabled: false })
    expect(withCenter.hiddenFulfillmentStages).toEqual([])
  })
})
