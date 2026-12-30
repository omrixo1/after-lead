import { INestApplication, ValidationPipe } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import {
  MembershipRole,
  OrderStatus,
  PrismaClient,
  UserStatus,
  WarehouseZoneType,
} from '@prisma/client'
import * as bcrypt from 'bcrypt'

import { AppModule } from '../app.module'
import { TurnstileService } from '../auth/turnstile.service'

jest.setTimeout(90_000)

const prisma = new PrismaClient()
const stamp = `${Date.now()}`
const password = 'WhScope!2026Aa'
const ownerEmail = `wa.owner.${stamp}@example.com`
const staffEmail = `wa.staff.${stamp}@example.com`
const managerEmail = `wa.manager.${stamp}@example.com`
const looseEmail = `wa.loose.${stamp}@example.com`

describe('Warehouse-scoped WMS access', () => {
  let app: INestApplication
  let base = ''
  let tenantId = ''
  let ownerToken = ''
  let staffToken = ''
  let managerToken = ''
  let looseToken = ''
  let looseId = ''
  let whA = ''
  let whB = ''
  let pickA = ''
  let pickB = ''
  let putawayB = ''
  let orderB = ''
  let locA = ''
  let locB = ''
  const locBCode = `WA-B-${stamp}`

  async function call(
    method: string,
    path: string,
    body?: unknown,
    token?: string,
  ): Promise<{ status: number; body: Record<string, unknown> }> {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: {
        'content-type': 'application/json',
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const text = await response.text()
    let parsed: Record<string, unknown> = {}
    if (text) {
      const json = JSON.parse(text) as unknown
      parsed = Array.isArray(json) ? { items: json } : (json as Record<string, unknown>)
    }
    return { status: response.status, body: parsed }
  }

  async function login(email: string) {
    const res = await call('POST', '/auth/login', { email, password, cfTurnstileToken: 'test' })
    expect(res.status).toBeLessThan(400)
    return String(res.body.access_token)
  }

  async function member(email: string, role: MembershipRole) {
    const hash = await bcrypt.hash(password, 4)
    const user = await prisma.user.create({
      data: { email, passwordHash: hash, status: UserStatus.ACTIVE, tenantId },
    })
    await prisma.membership.create({ data: { userId: user.id, tenantId, role } })
    return user.id
  }

  async function warehouse(name: string, code: string) {
    const wh = await prisma.warehouse.create({ data: { tenantId, name, code } })
    const zone = await prisma.warehouseZone.create({
      data: { tenantId, warehouseId: wh.id, type: WarehouseZoneType.STORAGE, name: 'Stock' },
    })
    return { wh, zone }
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(TurnstileService)
      .useValue({ verifyTurnstileToken: async () => true })
      .compile()
    app = moduleRef.createNestApplication()
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }))
    await app.init()
    await app.listen(0)
    const address = app.getHttpServer().address()
    if (!address || typeof address === 'string') throw new Error('Port de test introuvable')
    base = `http://127.0.0.1:${address.port}`

    const tenant = await prisma.tenant.create({ data: { name: `WA ${stamp}`, slug: `wa-${stamp}` } })
    tenantId = tenant.id
    await prisma.tenantInventorySettings.create({ data: { tenantId, wmsEnabled: true } })

    await member(ownerEmail, MembershipRole.OWNER)
    const staffId = await member(staffEmail, MembershipRole.PREPARATEUR)
    const managerId = await member(managerEmail, MembershipRole.PREPARATEUR)
    looseId = await member(looseEmail, MembershipRole.PREPARATEUR)

    const a = await warehouse('Entrepôt A', `WA-A-${stamp}`)
    const b = await warehouse('Entrepôt B', `WA-B-${stamp}`)
    whA = a.wh.id
    whB = b.wh.id
    locA = (
      await prisma.warehouseLocation.create({
        data: { tenantId, warehouseId: whA, zoneId: a.zone.id, code: `WA-A-${stamp}` },
      })
    ).id
    locB = (
      await prisma.warehouseLocation.create({
        data: { tenantId, warehouseId: whB, zoneId: b.zone.id, code: locBCode },
      })
    ).id

    await prisma.warehouseStaff.create({ data: { tenantId, warehouseId: whA, userId: staffId } })
    await prisma.warehouseStaff.create({ data: { tenantId, warehouseId: whA, userId: managerId } })
    const floorPerms = [
      'warehouse.locations.view',
      'warehouse.prep.view',
      'warehouse.prep.pick',
      'warehouse.prep.pack',
      'warehouse.putaway.view',
      'warehouse.movements.view',
      'warehouse.movements.move',
      'inventory.view',
    ]
    const floorTeam = await prisma.workTeam.create({
      data: { tenantId, name: `Floor ${stamp}`, permissions: floorPerms },
    })
    await prisma.workTeamMember.createMany({
      data: [
        { teamId: floorTeam.id, userId: staffId },
        { teamId: floorTeam.id, userId: looseId },
      ],
    })
    const team = await prisma.workTeam.create({
      data: { tenantId, name: `Managers ${stamp}`, permissions: ['warehouse.locations.view', 'warehouse.prep.view', 'warehouse.prep.pick', 'warehouse.all_warehouses'] },
    })
    await prisma.workTeamMember.create({ data: { teamId: team.id, userId: managerId } })

    orderB = (
      await prisma.order.create({
        data: {
          tenantId,
          source: 'manual',
          externalId: `wa-${stamp}`,
          externalNumber: `#WA${stamp.slice(-4)}`,
          status: OrderStatus.CONFIRMED,
          currency: 'TND',
          total: 50,
          shippingFee: 7,
          isCod: true,
          customerName: 'Client Test',
          customerPhone: '+21690000000',
          shippingCity: 'La Marsa',
          shippingAddress: '1 rue test',
          shippingGov: 'Tunis',
          lines: [],
        },
      })
    ).id
    pickA = (await prisma.pickTask.create({ data: { tenantId, warehouseId: whA } })).id
    pickB = (await prisma.pickTask.create({ data: { tenantId, warehouseId: whB, orderId: orderB } })).id
    putawayB = (await prisma.putawayTask.create({ data: { tenantId, warehouseId: whB } })).id

    ownerToken = await login(ownerEmail)
    staffToken = await login(staffEmail)
    managerToken = await login(managerEmail)
    looseToken = await login(looseEmail)
  })

  afterAll(async () => {
    await prisma.pickTask.deleteMany({ where: { tenantId } })
    await prisma.putawayTask.deleteMany({ where: { tenantId } })
    await prisma.orderStatusHistory.deleteMany({ where: { orderId: orderB } })
    await prisma.order.deleteMany({ where: { tenantId } })
    await prisma.warehouseStaff.deleteMany({ where: { tenantId } })
    await prisma.warehouseLocation.deleteMany({ where: { tenantId } })
    await prisma.warehouseZone.deleteMany({ where: { tenantId } })
    await prisma.workTeamMember.deleteMany({ where: { team: { tenantId } } })
    await prisma.workTeam.deleteMany({ where: { tenantId } })
    await prisma.membership.deleteMany({ where: { tenantId } })
    await prisma.user.deleteMany({ where: { email: { in: [ownerEmail, staffEmail, managerEmail, looseEmail] } } })
    await prisma.tenant.deleteMany({ where: { id: tenantId } })
    await app.close()
    await prisma.$disconnect()
  })

  it('staff of warehouse A gets 403 on a pick task of warehouse B; owner gets it', async () => {
    expect((await call('GET', `/inventory/wms/pick/tasks/${pickB}`, undefined, staffToken)).status).toBe(403)
    expect((await call('GET', `/inventory/wms/pick/tasks/${pickA}`, undefined, staffToken)).status).toBe(200)
    expect((await call('GET', `/inventory/wms/pick/tasks/${pickB}`, undefined, ownerToken)).status).toBe(200)
  })

  it('staff of warehouse A cannot act on a pick task of warehouse B', async () => {
    const confirm = await call('POST', `/inventory/wms/pick/tasks/${pickB}/lines/none/confirm`, { qty: 1 }, staffToken)
    expect(confirm.status).toBe(403)
    const short = await call('POST', `/inventory/wms/pick/tasks/${pickB}/lines/none/short`, { qty: 1 }, staffToken)
    expect(short.status).toBe(403)
    const ownerConfirm = await call('POST', `/inventory/wms/pick/tasks/${pickB}/lines/none/confirm`, { qty: 1 }, ownerToken)
    expect(ownerConfirm.status).not.toBe(403)
  })

  it('staff of warehouse A gets 403 on a putaway task of warehouse B; owner gets it', async () => {
    expect((await call('GET', `/inventory/wms/putaway/${putawayB}`, undefined, staffToken)).status).toBe(403)
    const act = await call('POST', `/inventory/wms/putaway/${putawayB}/lines/none/confirm`, { qty: 1 }, staffToken)
    expect(act.status).toBe(403)
    expect((await call('GET', `/inventory/wms/putaway/${putawayB}`, undefined, ownerToken)).status).toBe(200)
  })

  it('task lists only show the staff member’s warehouses and refuse another warehouse', async () => {
    expect((await call('GET', `/inventory/wms/pick/tasks?warehouseId=${whB}`, undefined, staffToken)).status).toBe(403)
    expect((await call('GET', `/inventory/wms/putaway?warehouseId=${whB}`, undefined, staffToken)).status).toBe(403)

    const mine = await call('GET', '/inventory/wms/pick/tasks', undefined, staffToken)
    expect(mine.status).toBe(200)
    const ids = (mine.body.items as Array<{ id: string }>).map((t) => t.id)
    expect(ids).toContain(pickA)
    expect(ids).not.toContain(pickB)

    const all = await call('GET', `/inventory/wms/pick/tasks?warehouseId=${whB}`, undefined, ownerToken)
    expect(all.status).toBe(200)
    expect((all.body.items as Array<{ id: string }>).map((t) => t.id)).toContain(pickB)
  })

  it('packing an order prepared in warehouse B is refused to staff of A', async () => {
    expect((await call('GET', `/inventory/wms/pack/${orderB}`, undefined, staffToken)).status).toBe(403)
    expect((await call('POST', `/inventory/wms/pack/${orderB}/scan`, { code: 'x' }, staffToken)).status).toBe(403)
    expect((await call('GET', `/inventory/wms/pack/${orderB}`, undefined, ownerToken)).status).not.toBe(403)
  })

  it('moves and the location tree are scoped to the assigned warehouse', async () => {
    const move = await call(
      'POST',
      '/inventory/wms/move',
      { fromLocationId: locA, toLocationId: locB, variantId: 'none', qty: 1 },
      staffToken,
    )
    expect(move.status).toBe(403)
    expect((await call('GET', `/inventory/wms/warehouses/${whB}/tree`, undefined, staffToken)).status).toBe(403)
    expect((await call('GET', `/inventory/wms/warehouses/${whA}/tree`, undefined, staffToken)).status).toBe(200)
  })

  it('/v1 mobile routes are scoped too', async () => {
    expect((await call('GET', `/v1/wms/warehouses/${whB}/locations`, undefined, staffToken)).status).toBe(403)
    expect((await call('GET', `/v1/wms/warehouses/${whB}/locations`, undefined, ownerToken)).status).toBe(200)

    const delta = await call('GET', '/v1/sync/tasks', undefined, staffToken)
    expect(delta.status).toBe(200)
    const deltaIds = (delta.body.tasks as Array<{ id: string }>).map((t) => t.id)
    expect(deltaIds).toContain(pickA)
    expect(deltaIds).not.toContain(pickB)
    expect(deltaIds).not.toContain(putawayB)

    const scan = await call('POST', '/v1/scan/resolve', { raw: locBCode }, staffToken)
    expect(scan.body.entityType).toBe('forbidden')
    const ownerScan = await call('POST', '/v1/scan/resolve', { raw: locBCode }, ownerToken)
    expect(ownerScan.body.entityType).toBe('location')

    const mutation = await call(
      'POST',
      '/v1/sync/mutations',
      {
        clientId: `wa-${stamp}`,
        clientTimestamp: new Date().toISOString(),
        endpoint: '/inventory/wms/pick/confirm',
        method: 'POST',
        body: { taskId: pickB },
        idempotencyKey: `wa-${stamp}-mut`,
      },
      staffToken,
    )
    expect(mutation.body.status).toBe('rejected')
    expect(mutation.body.reason).toBe('forbidden_warehouse')
  })

  it('warehouse managers (wms.all_warehouses) see every warehouse', async () => {
    expect((await call('GET', `/inventory/wms/pick/tasks/${pickB}`, undefined, managerToken)).status).toBe(200)
  })

  it('staff with no assignment keep tenant-wide access and are listed for the owner', async () => {
    expect((await call('GET', `/inventory/wms/pick/tasks/${pickB}`, undefined, looseToken)).status).toBe(200)

    const scope = await call('GET', '/inventory/wms/my-warehouses', undefined, staffToken)
    expect(scope.body).toEqual({ all: false, reason: 'assigned', warehouseIds: [whA] })
    const looseScope = await call('GET', '/inventory/wms/my-warehouses', undefined, looseToken)
    expect(looseScope.body).toMatchObject({ all: true, reason: 'unassigned' })

    const unassigned = await call('GET', '/inventory/wms/staff-unassigned', undefined, ownerToken)
    expect(unassigned.status).toBe(200)
    const userIds = (unassigned.body.items as Array<{ userId: string }>).map((u) => u.userId)
    expect(userIds).toEqual([looseId])
    expect((await call('GET', '/inventory/wms/staff-unassigned', undefined, staffToken)).status).toBe(403)
  })
})
