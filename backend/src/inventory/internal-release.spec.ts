process.env.E2E_SKIP_WEBHOOK_BOOT = '1'

import { ForbiddenException, INestApplication } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { PrismaClient } from '@prisma/client'

import { AppModule } from '../app.module'
import { TurnstileService } from '../auth/turnstile.service'
import { ensureDefaultWarehouseRow } from '../tenant/tenant-seed'
import { InternalReleaseService } from './internal-release.service'

jest.setTimeout(120_000)

const prisma = new PrismaClient()
const stamp = `${Date.now()}`

describe('internal releases stock and cost', () => {
  let app: INestApplication
  let releases: InternalReleaseService
  let tenantId: string
  let requesterId: string
  let managerId: string
  let warehouseUserId: string
  let variantId: string
  let warehouseId: string

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(TurnstileService)
      .useValue({ verifyTurnstileToken: async () => true })
      .compile()
    app = moduleRef.createNestApplication()
    await app.init()
    releases = app.get(InternalReleaseService)
    tenantId = (await prisma.tenant.create({ data: { name: `IR ${stamp}`, slug: `ir-${stamp}` } })).id
    await prisma.tenantInventorySettings.create({ data: { tenantId } })
    requesterId = (await prisma.user.create({ data: { email: `ir-req-${stamp}@t.io`, passwordHash: 'x', tenantId } })).id
    managerId = (await prisma.user.create({ data: { email: `ir-mgr-${stamp}@t.io`, passwordHash: 'x', tenantId } })).id
    warehouseUserId = (await prisma.user.create({ data: { email: `ir-wh-${stamp}@t.io`, passwordHash: 'x', tenantId } })).id
    const product = await prisma.product.create({ data: { tenantId, title: 'Sérum IR' } })
    variantId = (
      await prisma.variant.create({
        data: { tenantId, productId: product.id, sku: `IR-${stamp}`, title: 'Sérum', price: 40, costPrice: 10 },
      })
    ).id
    warehouseId = (await ensureDefaultWarehouseRow(prisma, tenantId)).id
    const location = await prisma.warehouseLocation.findFirst({ where: { warehouseId } })
    if (!location) throw new Error('default warehouse location missing')
    await prisma.inventoryLevel.create({
      data: { variantId, warehouseId, locationId: location.id, onHand: 8, reserved: 0 },
    })
  })

  afterAll(async () => {
    await app.close()
    await prisma.$disconnect()
  })

  const draft = (kind: 'GIFT' | 'LOAN' = 'GIFT') => ({
    beneficiaryType: 'UGC',
    beneficiaryName: 'Créatrice',
    beneficiaryPhone: '+21690111000',
    organisation: 'Studio',
    reason: 'tournage',
    campaign: 'hiver',
    handoverMode: 'PICKUP',
    kind,
    returnDueAt: kind === 'LOAN' ? '2027-01-15' : undefined,
    warehouseId,
    lines: [{ variantId, quantity: 2 }],
    submit: true,
  })

  async function level() {
    return prisma.inventoryLevel.aggregate({
      where: { variantId },
      _sum: { onHand: true, reserved: true, damaged: true },
    })
  }

  it('approve reserves stock and the requester cannot self-approve', async () => {
    const created = await releases.create(tenantId, requesterId, draft())
    await expect(releases.approve(tenantId, created.id, requesterId)).rejects.toThrow(ForbiddenException)
    const before = await level()
    const approved = await releases.approve(tenantId, created.id, managerId)
    expect(approved.status).toBe('APPROVED')
    const after = await level()
    expect(after._sum.reserved ?? 0).toBe((before._sum.reserved ?? 0) + 2)
    expect(after._sum.onHand ?? 0).toBe(before._sum.onHand ?? 0)
  })

  it('pickup handover takes stock out and books marketing expense', async () => {
    const created = await releases.create(tenantId, requesterId, draft())
    await releases.approve(tenantId, created.id, managerId)
    const before = await level()
    const handed = await releases.handover(tenantId, created.id, warehouseUserId)
    expect(handed.status).toBe('HANDED_OVER')
    const after = await level()
    expect(after._sum.onHand ?? 0).toBe((before._sum.onHand ?? 0) - 2)
    expect(after._sum.reserved ?? 0).toBe((before._sum.reserved ?? 0) - 2)
    const expense = await prisma.financeExpense.findFirst({
      where: { tenantId, internalReleaseId: created.id, deletedAt: null },
      include: { category: true },
    })
    expect(expense).toBeTruthy()
    expect(expense?.category.key).toBe('marketing_samples')
    expect(expense?.amountMillimes).toBe(20_000)
  })

  it('cancel of an approved release releases the reservation', async () => {
    const created = await releases.create(tenantId, requesterId, draft())
    await releases.approve(tenantId, created.id, managerId)
    const before = await level()
    await releases.cancel(tenantId, created.id, managerId)
    const after = await level()
    expect(after._sum.reserved ?? 0).toBe((before._sum.reserved ?? 0) - 2)
    expect(after._sum.onHand ?? 0).toBe(before._sum.onHand ?? 0)
  })

  it('loan return restocks available units', async () => {
    const created = await releases.create(tenantId, requesterId, draft('LOAN'))
    await releases.approve(tenantId, created.id, managerId)
    await releases.handover(tenantId, created.id, warehouseUserId)
    const before = await level()
    const returned = await releases.returnLoan(tenantId, created.id, warehouseUserId, 'RESTOCK')
    expect(returned.status).toBe('RETURNED')
    const after = await level()
    expect(after._sum.onHand ?? 0).toBe((before._sum.onHand ?? 0) + 2)
  })
})
