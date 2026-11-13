import { INestApplication } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { MembershipRole, OrderStatus, PrismaClient } from '@prisma/client'

import { AppModule } from '../../app.module'
import { OrderTransitionService } from '../../orders/order-transition.service'
import { OrderWorkflowService } from '../../orders/order-workflow.service'
import { seedTenantDefaults } from '../../tenant/tenant-seed'
import type { ShipperFetch } from './shipper-client'
import { ShipperService } from './shipper.service'

jest.setTimeout(90_000)

const prisma = new PrismaClient()
const stamp = `${Date.now()}`
const owner = { userId: '', role: MembershipRole.OWNER }

describe('Shipper settings and send triggers (S1)', () => {
  let app: INestApplication
  let shipper: ShipperService
  let transitions: OrderTransitionService
  let workflow: OrderWorkflowService
  let autoSend: jest.SpyInstance
  let tenantId = ''
  let confirmedStageId = ''
  let sendStageId = ''
  let pendingStageId = ''
  let seq = 0

  async function newOrder(status: OrderStatus, stageId: string) {
    seq += 1
    return prisma.order.create({
      data: {
        tenantId,
        status,
        stageId,
        source: 'manual',
        total: 0,
        customerName: 'Ali',
        customerPhone: `9813${String(seq).padStart(4, '0')}`,
        lines: [],
      },
    })
  }

  /** Hooks run after commit, fire-and-forget. */
  const settle = () => new Promise((resolve) => setTimeout(resolve, 300))

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile()
    app = moduleRef.createNestApplication()
    await app.init()
    shipper = app.get(ShipperService)
    transitions = app.get(OrderTransitionService)
    workflow = app.get(OrderWorkflowService)
    autoSend = jest.spyOn(shipper, 'maybeAutoSend').mockResolvedValue(undefined)

    const tenant = await prisma.tenant.create({ data: { name: `Boutique S1 ${stamp}`, slug: `shp-s1-${stamp}` } })
    tenantId = tenant.id
    await seedTenantDefaults(prisma as never, tenantId)
    const stages = await prisma.orderStage.findMany({ where: { tenantId }, orderBy: { position: 'asc' } })
    confirmedStageId = stages.find((s) => s.globalStatus === OrderStatus.CONFIRMED)!.id
    pendingStageId = stages.find((s) => s.globalStatus === OrderStatus.PENDING)!.id
    sendStageId = (
      await prisma.orderStage.create({
        data: { tenantId, name: 'Prête Shipper', color: '#7ddb40', globalStatus: OrderStatus.CONFIRMED, position: 999 },
      })
    ).id
    const warehouse = await prisma.warehouse.create({
      data: { tenantId, name: 'Shipper', code: 'SHIPPER', kind: 'EXTERNAL_FULFILLMENT', stockLocked: true },
    })
    await prisma.fulfillmentAccount.create({
      data: { tenantId, provider: 'shipper', name: 'Shipper', credentialsEnc: 'enc:test', warehouseId: warehouse.id },
    })
  })

  beforeEach(() => autoSend.mockClear())

  afterAll(async () => {
    await prisma.order.deleteMany({ where: { tenantId } })
    await prisma.fulfillmentAccount.deleteMany({ where: { tenantId } })
    await prisma.tenant.delete({ where: { id: tenantId } }).catch(() => undefined)
    await app.close()
    await prisma.$disconnect()
  })

  it('validates settings: unavailable modes, stage required and of status Confirmed', async () => {
    await expect(shipper.updateSettings(tenantId, { serviceMode: 'DELIVERY_ONLY' })).rejects.toThrow()
    await expect(shipper.updateSettings(tenantId, { confirmationBy: 'PROVIDER' })).rejects.toThrow()
    await expect(shipper.updateSettings(tenantId, { sendTrigger: 'ON_STAGE' })).rejects.toThrow()
    await expect(
      shipper.updateSettings(tenantId, { sendTrigger: 'ON_STAGE', sendStageId: pendingStageId }),
    ).rejects.toThrow()

    const saved = await shipper.updateSettings(tenantId, {
      sendTrigger: 'ON_STAGE',
      sendStageId,
      autoFulfill: false,
      storeName: '  Ma Boutique  ',
    })
    expect(saved).toMatchObject({ sendTrigger: 'ON_STAGE', sendStageId, autoFulfill: false, storeName: 'Ma Boutique' })

    const manual = await shipper.updateSettings(tenantId, { sendTrigger: 'MANUAL', storeName: '' })
    expect(manual).toMatchObject({ sendTrigger: 'MANUAL', sendStageId: null, storeName: null })
    const row = await prisma.fulfillmentAccount.findFirstOrThrow({ where: { tenantId } })
    expect(row.autoSend).toBe(false)
  })

  it('ON_CONFIRMATION: any path into CONFIRMED triggers the send; MANUAL never does', async () => {
    await shipper.updateSettings(tenantId, { sendTrigger: 'ON_CONFIRMATION' })
    const order = await newOrder(OrderStatus.PENDING, pendingStageId)
    await transitions.transition(order.id, OrderStatus.CONFIRMED, { tenantId, source: 'table' })
    await settle()
    expect(autoSend).toHaveBeenCalledWith(tenantId, order.id)

    await shipper.updateSettings(tenantId, { sendTrigger: 'MANUAL' })
    autoSend.mockClear()
    const other = await newOrder(OrderStatus.PENDING, pendingStageId)
    await transitions.transition(other.id, OrderStatus.CONFIRMED, { tenantId, source: 'table' })
    await settle()
    expect(autoSend).not.toHaveBeenCalled()
  })

  it('ON_STAGE: only moving into the chosen stage triggers the send', async () => {
    await shipper.updateSettings(tenantId, { sendTrigger: 'ON_STAGE', sendStageId })
    const order = await newOrder(OrderStatus.PENDING, pendingStageId)
    await transitions.transition(order.id, OrderStatus.CONFIRMED, { tenantId, source: 'table' })
    await settle()
    expect(autoSend).not.toHaveBeenCalled()

    const moved = await prisma.order.findUniqueOrThrow({ where: { id: order.id } })
    if (moved.stageId === sendStageId) {
      await workflow.move(tenantId, order.id, confirmedStageId, owner)
      await settle()
      autoSend.mockClear()
    }
    await workflow.move(tenantId, order.id, sendStageId, owner)
    await settle()
    expect(autoSend).toHaveBeenCalledWith(tenantId, order.id)

    autoSend.mockClear()
    await workflow.move(tenantId, order.id, confirmedStageId, owner)
    await settle()
    expect(autoSend).not.toHaveBeenCalled()
  })

  it('reconnecting with a key keeps the settings; Test connection checks the stored key', async () => {
    await shipper.updateSettings(tenantId, { sendTrigger: 'MANUAL', storeName: 'Ma Boutique' })
    const key = 'shipper-test-key-1234'
    let refuse = false
    const fetchImpl: ShipperFetch = async (input) => {
      const path = input.url.replace('https://server.shipper.network/api/v1', '')
      if (refuse) return { status: 401, body: {}, headers: {} }
      if (path === '/countries') return { status: 200, body: [{ code: 'TN', name: 'Tunisia' }], headers: {} }
      if (input.method === 'POST') return { status: 201, body: { id: 1 }, headers: {} }
      return { status: 200, body: { data: [] }, headers: {} }
    }
    await shipper.connect({ tenantId, apiKey: key, fetchImpl })
    const row = await prisma.fulfillmentAccount.findFirstOrThrow({ where: { tenantId } })
    expect(row).toMatchObject({
      status: 'CONNECTED',
      serviceMode: 'FULFILLMENT',
      sendTrigger: 'MANUAL',
      storeName: 'Ma Boutique',
    })
    expect(row.credentialsEnc).not.toContain(key)

    await expect(shipper.testStoredKey(tenantId, fetchImpl)).resolves.toEqual({ ok: true, country: 'Tunisia' })
    refuse = true
    await expect(shipper.testStoredKey(tenantId, fetchImpl)).rejects.toThrow()
  })
})
