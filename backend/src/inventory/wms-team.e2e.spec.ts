import { Test } from '@nestjs/testing'
import {
  InventoryMovementType,
  MembershipRole,
  OrderStatus,
  PackVerificationStatus,
  PickTaskStatus,
  PrismaClient,
  UserStatus,
  WarehouseZoneType,
} from '@prisma/client'

import { AppModule } from '../app.module'
import { TurnstileService } from '../auth/turnstile.service'
import { WmsTeamService } from './wms-team.service'

jest.setTimeout(90_000)

const prisma = new PrismaClient()
const stamp = `${Date.now()}`
const DAY = '2026-10-05'
const at = (hhmm: string) => new Date(`${DAY}T${hhmm}:00.000Z`)

describe('WMS team performance', () => {
  let close: () => Promise<void>
  let team: WmsTeamService
  let tenantId = ''
  let warehouseId = ''
  let pickerId = ''
  let packerId = ''
  const emails = [`picker-${stamp}@team.test`, `packer-${stamp}@team.test`]

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(TurnstileService)
      .useValue({ verifyTurnstileToken: async () => true })
      .compile()
    const app = moduleRef.createNestApplication()
    await app.init()
    close = () => app.close()
    team = app.get(WmsTeamService)

    tenantId = (await prisma.tenant.create({ data: { name: `Team ${stamp}`, slug: `team-${stamp}` } })).id
    const [picker, packer] = await Promise.all(
      emails.map((email, i) =>
        prisma.user.create({
          data: { email, passwordHash: 'x', status: UserStatus.ACTIVE, tenantId, fullName: i ? 'Karim Packer' : 'Pia Picker' },
        }),
      ),
    )
    pickerId = picker!.id
    packerId = packer!.id
    await prisma.membership.createMany({
      data: [pickerId, packerId].map((userId) => ({ userId, tenantId, role: MembershipRole.PREPARATEUR })),
    })
    warehouseId = (await prisma.warehouse.create({ data: { tenantId, name: 'Team WH', code: `TM-${stamp}` } })).id
    const zone = await prisma.warehouseZone.create({
      data: { tenantId, warehouseId, type: WarehouseZoneType.STORAGE, name: 'Stock' },
    })
    const loc = await prisma.warehouseLocation.create({
      data: { tenantId, warehouseId, zoneId: zone.id, code: `A-01-${stamp}` },
    })
    const product = await prisma.product.create({ data: { tenantId, title: `Mug ${stamp}` } })
    const [a, b] = await Promise.all(
      ['A', 'B'].map((t) => prisma.variant.create({ data: { tenantId, productId: product.id, title: t, sku: `TM-${t}-${stamp}` } })),
    )
    const order = (n: number, status: OrderStatus) =>
      prisma.order.create({
        data: {
          tenantId,
          warehouseId,
          source: 'manual',
          externalId: `tm-${n}-${stamp}`,
          externalNumber: `#TM${n}`,
          status,
          currency: 'TND',
          total: 10,
          customerName: 'Client Test',
          customerPhone: '+21690000000',
          lines: [],
        },
      })
    const o1 = await order(1, OrderStatus.READY_TO_SHIP)
    const o2 = await order(2, OrderStatus.PACKING)
    const o3 = await order(3, OrderStatus.PACKING)

    const move = (o: string, v: string, qty: number, when: Date | undefined, type: InventoryMovementType = InventoryMovementType.PICK) => ({
      tenantId,
      warehouseId,
      variantId: v,
      orderId: o,
      qty,
      type,
      locationFromId: loc.id,
      actorUserId: pickerId,
      ...(type === InventoryMovementType.MOVE ? { reasonCode: 'shortPickReturn' } : { reasonCode: 'fifoPick' }),
      ...(when ? { createdAt: when } : {}),
    })
    await prisma.inventoryMovement.createMany({
      data: [
        move(o1.id, a!.id, 2, at('08:00')),
        move(o1.id, b!.id, 1, at('08:02')),
        move(o2.id, a!.id, 3, at('08:05')),
        move(o2.id, a!.id, 1, at('08:06'), InventoryMovementType.MOVE),
        move(o3.id, a!.id, 1, at('13:30')),
        move(o3.id, b!.id, 1, undefined),
      ],
    })
    await prisma.packVerification.create({
      data: {
        tenantId,
        orderId: o1.id,
        status: PackVerificationStatus.PASSED,
        actorUserId: packerId,
        createdAt: at('08:10'),
        completedAt: at('08:14'),
        lines: {
          create: [
            { variantId: a!.id, qtyExpected: 2, qtyScanned: 2 },
            { variantId: b!.id, qtyExpected: 1, qtyScanned: 0, missingReason: 'DAMAGED' },
          ],
        },
      },
    })
    const shortTask = await prisma.pickTask.create({
      data: {
        tenantId,
        warehouseId,
        orderId: o2.id,
        status: PickTaskStatus.IN_PROGRESS,
        lines: {
          create: [{ variantId: a!.id, locationId: loc.id, qtyExpected: 4, qtyPicked: 3, shortReason: 'Rupture emplacement' }],
        },
      },
    })
    await prisma.$executeRaw`UPDATE "PickTask" SET "updatedAt" = ${at('08:06')} WHERE id = ${shortTask.id}`
    await prisma.pickTask.create({
      data: {
        tenantId,
        warehouseId,
        orderId: o3.id,
        status: PickTaskStatus.DONE,
        completedAt: new Date(Date.now() - 3 * 3_600_000),
      },
    })
  })

  afterAll(async () => {
    await prisma.wmsPrepackAllocation.deleteMany({ where: { tenantId } })
    await prisma.wmsPrepackBatch.deleteMany({ where: { tenantId } })
    await prisma.wmsHandout.deleteMany({ where: { tenantId } })
    await prisma.wmsPackTemplate.deleteMany({ where: { tenantId } })
    await prisma.inventoryMovement.deleteMany({ where: { tenantId } })
    await prisma.packVerificationLine.deleteMany({ where: { verification: { tenantId } } })
    await prisma.packVerification.deleteMany({ where: { tenantId } })
    await prisma.pickTask.deleteMany({ where: { tenantId } })
    await prisma.orderStatusHistory.deleteMany({ where: { order: { tenantId } } })
    await prisma.order.deleteMany({ where: { tenantId } })
    await prisma.variant.deleteMany({ where: { tenantId } })
    await prisma.product.deleteMany({ where: { tenantId } })
    await prisma.warehouseLocation.deleteMany({ where: { tenantId } })
    await prisma.warehouseZone.deleteMany({ where: { tenantId } })
    await prisma.warehouse.deleteMany({ where: { tenantId } })
    await prisma.membership.deleteMany({ where: { tenantId } })
    await prisma.user.deleteMany({ where: { email: { in: emails } } })
    await prisma.tenant.deleteMany({ where: { id: tenantId } })
    await close()
    await prisma.$disconnect()
  })

  const day = { period: 'custom', from: DAY, to: DAY }

  it('aggregates the team summary and one row per worker', async () => {
    const board = await team.board({ tenantId, warehouseIds: null }, day)
    expect(board.range).toMatchObject({ from: DAY, to: DAY, timezone: 'Africa/Tunis' })
    expect(board.summary).toMatchObject({
      ordersPicked: 3,
      itemsPicked: 7,
      ordersPacked: 1,
      itemsPacked: 2,
      damaged: 1,
      missing: 1,
      notFound: 0,
      returned: 1,
      gap: 1,
      gapOrders: 1,
      avgPickMs: 150_000,
      avgPackMs: 240_000,
      lateOrders: 1,
    })
    expect(board.late.orders.map((o) => o.externalNumber)).toEqual(['#TM3'])
    expect(board.staff.map((s) => s.name)).toEqual(['Karim Packer', 'Pia Picker'])

    const picker = board.workers.find((w) => w.userId === pickerId)
    expect(picker).toMatchObject({
      name: 'Pia Picker',
      firstAt: at('08:00'),
      lastAt: at('13:30'),
      ordersPicked: 3,
      itemsPicked: 7,
      ordersPacked: 0,
      missing: 1,
      avgPickMs: 150_000,
      activeMs: 300_000,
      idleMs: (5 * 60 + 25) * 60_000,
      ordersPerHour: 36,
    })
    const packer = board.workers.find((w) => w.userId === packerId)
    expect(packer).toMatchObject({
      ordersPacked: 1,
      itemsPacked: 2,
      damaged: 1,
      avgPackMs: 240_000,
      activeMs: 240_000,
      ordersPerHour: 15,
    })
  })

  it('filters by shift, worker and warehouse', async () => {
    const afternoon = await team.board({ tenantId, warehouseIds: null }, { ...day, shift: 'afternoon' })
    expect(afternoon.summary.ordersPicked).toBe(1)
    expect(afternoon.workers.map((w) => w.userId)).toEqual([pickerId])

    const onlyPacker = await team.board({ tenantId, warehouseIds: null }, { ...day, userId: packerId })
    expect(onlyPacker.summary).toMatchObject({ ordersPicked: 0, ordersPacked: 1 })
    expect(onlyPacker.workers.map((w) => w.userId)).toEqual([packerId])

    const elsewhere = await team.board({ tenantId, warehouseIds: ['no-such-warehouse'] }, day)
    expect(elsewhere.workers).toEqual([])
    expect(elsewhere.summary.lateOrders).toBe(0)
  })

  it('returns a worker timeline, products taken, issues and orders', async () => {
    const detail = await team.worker({ tenantId, warehouseIds: null }, pickerId, day)
    expect(detail.timeline.map((e) => [e.kind, e.externalNumber, e.durationMs])).toEqual([
      ['pick', '#TM1', 120_000],
      ['pick', '#TM2', 180_000],
      ['pick', '#TM3', 0],
    ])
    expect(detail.timeline[1]!.startAt).toEqual(at('08:02'))
    expect(detail.products.map((p) => [p.variant, p.qty, p.orders])).toEqual([
      ['A', 6, 3],
      ['B', 1, 1],
    ])
    expect(detail.issues).toEqual([
      expect.objectContaining({ stage: 'pick', reason: 'RUPTURE', qty: 1, externalNumber: '#TM2', note: 'Rupture emplacement' }),
    ])
    expect(detail.orders.map((o) => [o.externalNumber, o.picked])).toEqual([
      ['#TM1', 3],
      ['#TM2', 3],
      ['#TM3', 1],
    ])

    const packer = await team.worker({ tenantId, warehouseIds: null }, packerId, day)
    expect(packer.timeline).toEqual([expect.objectContaining({ kind: 'pack', externalNumber: '#TM1', durationMs: 240_000, items: 2 })])
    expect(packer.issues).toEqual([expect.objectContaining({ stage: 'pack', reason: 'DAMAGED', qty: 1, variant: 'B' })])
  })

  it('lists handouts per worker and day, and adds pre-pack stats to the worker rows', async () => {
    const loc = await prisma.warehouseLocation.findFirstOrThrow({ where: { tenantId } })
    const variants = await prisma.variant.findMany({ where: { tenantId }, orderBy: { title: 'asc' } })
    const tpl = await prisma.wmsPackTemplate.create({
      data: { tenantId, code: `PK-${stamp.slice(-6)}`, name: '1 × A', signature: `${variants[0]!.id}:1`, lines: { create: [{ variantId: variants[0]!.id, qty: 1 }] } },
    })
    const h = await prisma.wmsHandout.create({
      data: {
        tenantId,
        warehouseId,
        workerUserId: pickerId,
        locationId: loc.id,
        shiftDate: new Date(`${DAY}T00:00:00Z`),
        shift: 'morning',
        status: 'CLOSED',
        closeNote: 'perdu 1',
        lines: {
          create: [
            { variantId: variants[0]!.id, qtyTaken: 10, qtyPrepacked: 6, qtyReturnedGood: 2, qtyReturnedDamaged: 1, qtyLost: 1 },
          ],
        },
      },
    })
    await prisma.wmsPrepackBatch.create({
      data: { tenantId, warehouseId, templateId: tpl.id, kind: 'PACK', parcels: 6, handoutId: h.id, workerUserId: pickerId, createdAt: at('09:00') },
    })
    const o1 = await prisma.order.findFirstOrThrow({ where: { tenantId, externalNumber: '#TM1' } })
    await prisma.wmsPrepackAllocation.create({
      data: { tenantId, orderId: o1.id, warehouseId, templateId: tpl.id, status: 'USED', usedAt: at('08:14'), usedByUserId: packerId },
    })

    const view = await team.handout({ tenantId, warehouseIds: null }, day)
    expect(view.items).toEqual([
      expect.objectContaining({
        handoutId: h.id,
        name: 'Pia Picker',
        date: DAY,
        status: 'CLOSED',
        taken: 10,
        prepacked: 6,
        parcels: 6,
        returnedGood: 2,
        returnedDamaged: 1,
        lost: 1,
        held: 0,
        overdue: false,
      }),
    ])
    expect(view.alerts).toEqual([])

    const board = await team.board({ tenantId, warehouseIds: null }, day)
    expect(board.workers.find((w) => w.userId === pickerId)).toMatchObject({
      parcelsPrepacked: 6,
      handoutReturned: 2,
      handoutDamaged: 1,
      handoutMissing: 1,
    })
    expect(board.workers.find((w) => w.userId === packerId)).toMatchObject({
      ordersPacked: 1,
      ordersFromParcels: 1,
      ordersPackedNormal: 0,
    })
    expect(board.summary).toMatchObject({ parcelsPrepacked: 6, ordersFromParcels: 1, handoutMissing: 1 })
  })

  it('returns own counters for today', async () => {
    await expect(team.mine(tenantId, pickerId)).resolves.toMatchObject({ ordersPicked: 1, itemsPicked: 1 })
    await expect(team.mine(tenantId, packerId)).resolves.toMatchObject({ ordersPicked: 0, ordersPacked: 0 })
  })

  it('prep analytics gap/taken match Emballage (open held + closed lost)', async () => {
    const loc = await prisma.warehouseLocation.findFirstOrThrow({ where: { tenantId } })
    const variants = await prisma.variant.findMany({ where: { tenantId }, orderBy: { title: 'asc' } })
    const agent = await prisma.user.create({
      data: {
        email: `agent-boutique-${stamp}@test.local`,
        passwordHash: 'x',
        status: UserStatus.ACTIVE,
        tenantId,
        fullName: 'Agent Boutique',
      },
    })
    await prisma.membership.create({
      data: { tenantId, userId: agent.id, role: MembershipRole.AGENT },
    })
    // Open: 5 sortis, 2 held → gap contribution 2; Closed: lost 8 → total gap 10; taken open+closed = 5+10.
    await prisma.wmsHandout.create({
      data: {
        tenantId,
        warehouseId,
        workerUserId: agent.id,
        locationId: loc.id,
        shiftDate: new Date(`${DAY}T00:00:00Z`),
        shift: 'morning',
        status: 'OPEN',
        lines: {
          create: [
            {
              variantId: variants[0]!.id,
              qtyTaken: 5,
              qtyPrepacked: 3,
              qtyReturnedGood: 0,
              qtyReturnedDamaged: 0,
              qtyLost: 0,
            },
          ],
        },
      },
    })
    await prisma.wmsHandout.create({
      data: {
        tenantId,
        warehouseId,
        workerUserId: agent.id,
        locationId: loc.id,
        shiftDate: new Date(`${DAY}T00:00:00Z`),
        shift: 'afternoon',
        status: 'CLOSED',
        closedAt: at('18:00'),
        closeNote: '[OTHER][CHARGE] test',
        lines: {
          create: [
            {
              variantId: variants[0]!.id,
              qtyTaken: 10,
              qtyPrepacked: 2,
              qtyReturnedGood: 0,
              qtyReturnedDamaged: 0,
              qtyLost: 8,
            },
          ],
        },
      },
    })

    const prep = await team.prep({ tenantId, warehouseIds: null }, { period: 'custom', from: DAY, to: DAY, userId: agent.id })
    const packer = prep.packers.find((p) => p.userId === agent.id)
    expect(packer?.name).toBe('Agent Boutique')
    expect(packer?.taken).toBe(15)
    // Emballage KPI: Σ open.held + Σ closed.lost = 2 + 8
    expect(prep.kpis.gap.value).toBe(10)
    expect(prep.kpis.taken.value).toBe(15)
    expect(packer?.gap).toBe(10)
    expect(packer?.chargedLost).toBe(8)
  })

  it('rejects ranges longer than 92 days', async () => {
    await expect(
      team.board({ tenantId, warehouseIds: null }, { period: 'custom', from: '2026-01-01', to: '2026-06-01' }),
    ).rejects.toThrow()
  })
})
