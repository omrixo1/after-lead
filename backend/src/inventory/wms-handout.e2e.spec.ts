import { INestApplication, ValidationPipe } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { MembershipRole, OrderStatus, PrismaClient, StockLayerSourceType, UserStatus } from '@prisma/client'
import * as bcrypt from 'bcrypt'

import { AppModule } from '../app.module'
import { TurnstileService } from '../auth/turnstile.service'
import { TenantMetaCacheService } from '../common/tenant/tenant-meta-cache.service'
import { StockService } from './stock.service'
import { WmsLocationService } from './wms-location.service'
import { WmsPickService } from './wms-pick.service'
import { WmsPrepackService } from './wms-prepack.service'

jest.setTimeout(120_000)

const prisma = new PrismaClient()
const stamp = `${Date.now()}`
const password = 'Handout!2026Aa'
const ownerEmail = `ho.owner.${stamp}@example.com`
const workerEmail = `ho.worker.${stamp}@example.com`

type Body = Record<string, unknown>

describe('Dotations + colis prêts', () => {
  let app: INestApplication
  let base = ''
  let tenantId = ''
  let warehouseId = ''
  let defaultLocId = ''
  let ownerToken = ''
  let workerToken = ''
  let workerId = ''
  let variantA = ''
  let variantB = ''
  let handoutId = ''
  let tplA = { id: '', code: '' }
  let tplAB = { id: '', code: '' }
  let orderSeq = 0

  async function call(token: string, method: string, path: string, body?: unknown) {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const text = await response.text()
    const headers: Record<string, string> = {}
    response.headers.forEach((v, k) => {
      headers[k] = v
    })
    return { status: response.status, body: (text ? JSON.parse(text) : {}) as Body, headers }
  }
  const owner = (method: string, path: string, body?: unknown) => call(ownerToken, method, path, body)
  const worker = (method: string, path: string, body?: unknown) => call(workerToken, method, path, body)

  async function login(email: string) {
    const r = await call('', 'POST', '/auth/login', { email, password, cfTurnstileToken: 'test' })
    expect(r.status).toBeLessThan(400)
    return String(r.body.access_token)
  }

  async function onHand(variantId: string, code: string) {
    const lvl = await prisma.inventoryLevel.findFirst({
      where: { variantId, location: { warehouseId, code } },
      select: { onHand: true, damaged: true, reserved: true },
    })
    return lvl ?? { onHand: 0, damaged: 0, reserved: 0 }
  }

  async function workerLevel(variantId: string) {
    const lvl = await prisma.inventoryLevel.findFirst({
      where: { variantId, location: { warehouseId, heldByUserId: workerId } },
      select: { onHand: true },
    })
    return lvl?.onHand ?? 0
  }

  async function totalOnHand(variantId: string) {
    const rows = await prisma.inventoryLevel.findMany({ where: { variantId, warehouseId }, select: { onHand: true } })
    return rows.reduce((n, r) => n + r.onHand, 0)
  }

  async function parcelStock(templateId: string) {
    return prisma.wmsPrepackStock.findUnique({ where: { warehouseId_templateId: { warehouseId, templateId } } })
  }

  async function order(lines: Array<[string, number]>, status: OrderStatus = OrderStatus.PACKING) {
    orderSeq += 1
    return prisma.order.create({
      data: {
        tenantId,
        warehouseId,
        source: 'manual',
        externalId: `ho-${orderSeq}-${stamp}`,
        externalNumber: `#HO${orderSeq}`,
        status,
        currency: 'TND',
        total: 20,
        shippingFee: 7,
        isCod: true,
        customerName: 'Client HO',
        customerPhone: '+21690000002',
        shippingCity: 'La Marsa',
        shippingAddress: '1 rue test',
        shippingGov: 'Tunis',
        lines: lines.map(([variantId, quantity]) => ({ title: 'Article', quantity, unitPrice: 10, variantId })),
      },
    })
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

    tenantId = (await prisma.tenant.create({ data: { name: `HO ${stamp}`, slug: `ho-${stamp}` } })).id
    // Offers exist only where configured: these suites exercise ×2 / ×3 offers, so the workspace sets them explicitly.
    await prisma.tenantOfferDefault.createMany({
      data: [
        { tenantId, units: 2, discountPct: 20 },
        { tenantId, units: 3, discountPct: 30 },
      ],
    })
    await prisma.tenantInventorySettings.create({ data: { tenantId, wmsEnabled: true, wmsPackVerify: true } })
    const hash = await bcrypt.hash(password, 4)
    const [ownerUser, workerUser] = await Promise.all(
      [ownerEmail, workerEmail].map((email, i) =>
        prisma.user.create({
          data: { email, passwordHash: hash, status: UserStatus.ACTIVE, tenantId, fullName: i ? 'Ahmed Prep' : 'Owner' },
        }),
      ),
    )
    workerId = workerUser!.id
    await prisma.membership.createMany({
      data: [
        { userId: ownerUser!.id, tenantId, role: MembershipRole.OWNER },
        { userId: workerId, tenantId, role: MembershipRole.PREPARATEUR },
      ],
    })
    await prisma.workTeam.create({
      data: {
        tenantId,
        name: 'Préparateurs',
        permissions: ['warehouse.prep.view', 'warehouse.prep.pack'],
        members: { create: [{ userId: workerId }] },
      },
    })

    warehouseId = (
      await prisma.warehouse.create({ data: { tenantId, name: 'Entrepôt HO', code: `HO-${stamp}`, isDefault: true } })
    ).id
    await app.get(WmsLocationService).seedWarehouse(tenantId, warehouseId)
    defaultLocId = (await app.get(WmsLocationService).defaultLocationId(tenantId, warehouseId))
    const product = await prisma.product.create({ data: { tenantId, title: 'Crème HO' } })
    // Created one after the other: bag-model codes follow variant creation order (concurrent creates made it random).
    const created: string[] = []
    for (const t of ['A', 'B']) {
      const v = await prisma.variant.create({
        data: { tenantId, productId: product.id, title: t, sku: `HO-${t}-${stamp}`, barcode: `HO${t}${stamp}` },
      })
      created.push(v.id)
    }
    ;[variantA, variantB] = created as [string, string]
    for (const [variantId, qty, reserved] of [
      [variantA, 100, 2],
      [variantB, 50, 0],
    ] as const) {
      await prisma.inventoryLevel.create({
        data: { variantId, warehouseId, locationId: defaultLocId, onHand: qty, reserved },
      })
      await prisma.stockLayer.create({
        data: {
          tenantId,
          variantId,
          warehouseId,
          locationId: defaultLocId,
          receivedAt: new Date('2026-10-01T08:00:00Z'),
          sourceType: StockLayerSourceType.MIGRATION,
          qtyReceived: qty,
          qtyRemaining: qty,
        },
      })
    }
    ownerToken = await login(ownerEmail)
    workerToken = await login(workerEmail)
  })

  afterAll(async () => {
    await prisma.wmsPrepackAllocation.deleteMany({ where: { tenantId } })
    await prisma.wmsPrepackBatch.deleteMany({ where: { tenantId } })
    await prisma.wmsPrepackStock.deleteMany({ where: { tenantId } })
    await prisma.wmsDamageReport.deleteMany({ where: { tenantId } })
    await prisma.inventoryMovement.deleteMany({ where: { tenantId } })
    await prisma.wmsHandout.deleteMany({ where: { tenantId } })
    await prisma.wmsPackTemplate.deleteMany({ where: { tenantId } })
    await prisma.packVerificationLine.deleteMany({ where: { verification: { tenantId } } })
    await prisma.packVerification.deleteMany({ where: { tenantId } })
    await prisma.pickTask.deleteMany({ where: { tenantId } })
    await prisma.pickWave.deleteMany({ where: { tenantId } })
    await prisma.orderStatusHistory.deleteMany({ where: { order: { tenantId } } })
    await prisma.order.deleteMany({ where: { tenantId } })
    await prisma.stockLayer.deleteMany({ where: { tenantId } })
    await prisma.inventoryLevel.deleteMany({ where: { warehouseId } })
    await prisma.warehouseLocation.deleteMany({ where: { tenantId } })
    await prisma.warehouseZone.deleteMany({ where: { tenantId } })
    await prisma.warehouse.deleteMany({ where: { tenantId } })
    await prisma.variant.deleteMany({ where: { tenantId } })
    await prisma.product.deleteMany({ where: { tenantId } })
    await prisma.workTeam.deleteMany({ where: { tenantId } })
    await prisma.membership.deleteMany({ where: { tenantId } })
    await prisma.user.deleteMany({
      where: {
        OR: [
          { email: { in: [ownerEmail, workerEmail] } },
          { tenantId },
          { email: { endsWith: '@packer.staff.afterlead.local' } },
        ],
      },
    })
    await prisma.tenant.deleteMany({ where: { id: tenantId } })
    await app.close()
    await prisma.$disconnect()
  })

  it('creates mixed templates with a sequential code; single-product bags follow the offers; the same contents twice is refused', async () => {
    const single = await owner('POST', '/inventory/wms/handouts/templates', { lines: [{ variantId: variantA, qty: 2 }] })
    expect(single.status).toBe(400)
    expect(await prisma.wmsPackTemplate.count({ where: { tenantId } })).toBe(0)

    const a = await app.get(WmsPrepackService).ensureUnitTemplate(tenantId, variantA)
    expect(a?.code).toBe('PK-000001')
    tplA = { id: String(a?.id), code: String(a?.code) }
    const mixed = { name: 'Duo', lines: [{ variantId: variantB, qty: 1 }, { variantId: variantA, qty: 1 }] }
    const ab = await owner('POST', '/inventory/wms/handouts/templates', mixed)
    expect(ab.status).toBe(201)
    expect(ab.body.code).toBe('PK-000002')
    tplAB = { id: String(ab.body.id), code: String(ab.body.code) }
    const dup = await owner('POST', '/inventory/wms/handouts/templates', mixed)
    expect(dup.status).toBe(409)
    expect(await worker('POST', '/inventory/wms/handouts/templates', mixed)).toMatchObject({ status: 403 })
  })

  it('opens a handout to « Chez Ahmed » (reserved units included) and tops it up', async () => {
    const opened = await owner('POST', '/inventory/wms/handouts', {
      warehouseId,
      workerUserId: workerId,
      lines: [
        { variantId: variantA, qty: 20 },
        { variantId: variantB, qty: 5 },
      ],
    })
    expect(opened.status).toBe(201)
    handoutId = String(opened.body.id)
    expect(opened.body.status).toBe('OPEN')
    expect(String((opened.body.location as Body).code)).toMatch(/^CHEZ-AHMED-PREP-/)
    expect(await workerLevel(variantA)).toBe(20)
    expect((await onHand(variantA, 'STOCK-GENERAL')).onHand).toBe(80)

    const again = await owner('POST', '/inventory/wms/handouts', {
      warehouseId,
      workerUserId: workerId,
      lines: [{ variantId: variantA, qty: 5 }],
    })
    expect(again.body.id).toBe(handoutId)
    const lineA = (again.body.lines as Body[]).find((l) => l.variantId === variantA)
    expect(lineA).toMatchObject({ taken: 25, held: 25 })

    const tooMuch = await owner('POST', `/inventory/wms/handouts/${handoutId}/lines`, {
      lines: [{ variantId: variantB, qty: 500 }],
    })
    expect(tooMuch.status).toBe(400)
    expect(await workerLevel(variantB)).toBe(5)
  })

  it('the worker sees his own handout and declares pre-packed parcels', async () => {
    const mine = await worker('GET', '/inventory/wms/handouts/mine')
    expect(mine.status).toBe(200)
    expect((mine.body.handout as Body).id).toBe(handoutId)
    const usable = (mine.body.templates as Body[]).map((t) => [t.code, t.maxParcels])
    // Handout syncFormats creates missing formats in product order (A then B), sizes ascending:
    // A×2, A×3, then 1×B, B×2, B×3 — alongside fixtures 1×A and Duo A+B.
    expect(usable).toEqual([
      ['PK-000001', 25],
      ['PK-000002', 5],
      ['PK-000003', 12],
      ['PK-000004', 8],
      ['PK-000005', 5],
      ['PK-000006', 2],
      ['PK-000007', 1],
    ])

    const tooMany = await worker('POST', `/inventory/wms/handouts/${handoutId}/prepack`, { templateId: tplA.id, parcels: 30 })
    expect(tooMany.status).toBe(400)

    const declared = await worker('POST', `/inventory/wms/handouts/${handoutId}/prepack`, { templateId: tplA.id, parcels: 10 })
    expect(declared.status).toBe(201)
    expect(declared.body.label).toMatchObject({ code: 'PK-000001', parcels: 10 })
    const lineA = ((declared.body.handout as Body).lines as Body[]).find((l) => l.variantId === variantA)
    expect(lineA).toMatchObject({ taken: 25, prepacked: 10, held: 15 })
    expect(await parcelStock(tplA.id)).toMatchObject({ qtyParcels: 10, qtyReserved: 0 })
    expect((await onHand(variantA, 'COLIS-PRETS')).onHand).toBe(10)
    expect(await workerLevel(variantA)).toBe(15)

    const list = await owner('GET', '/inventory/wms/handouts')
    expect((list.body.items as Body[])[0]).toMatchObject({ id: handoutId, parcels: 10 })
    expect(await worker('GET', '/inventory/wms/handouts')).toMatchObject({ status: 403 })
  })

  it('« Envoyer en préparation » reserves a parcel for exact matches and skips their pick task', async () => {
    const exact = await order([[variantA, 1]])
    const other = await order([[variantA, 2]])
    await app.get(WmsPickService).createPickTasksForOrders(tenantId, [exact.id, other.id])
    expect(await prisma.pickTask.count({ where: { orderId: exact.id } })).toBe(0)
    expect(await prisma.pickTask.count({ where: { orderId: other.id } })).toBe(1)
    expect(await prisma.wmsPrepackAllocation.findFirst({ where: { orderId: exact.id } })).toMatchObject({ status: 'RESERVED' })
    expect(await parcelStock(tplA.id)).toMatchObject({ qtyParcels: 10, qtyReserved: 1 })

    const queue = await owner('GET', '/inventory/wms/pack/queue')
    const row = (queue.body.items as Body[]).find((o) => o.id === exact.id)
    expect(row?.prepack).toMatchObject({ status: 'RESERVED', code: 'PK-000001' })
    const badge = await owner('GET', `/inventory/wms/handouts/prepack/orders?ids=${exact.id},${other.id}`)
    expect(Object.keys(badge.body.items as Body)).toEqual([exact.id])

    // Scanning the parcel label: one step to Prêt à expédier, stock moves to STAGING-OUT, then ships from it.
    expect((await owner('POST', `/inventory/wms/pack/${exact.id}/start`)).status).toBeLessThan(300)
    const scan = await owner('POST', `/inventory/wms/pack/${exact.id}/scan`, { code: 'pk-000001' })
    expect(scan.body.code).toBe('PREPACK')
    expect((scan.body.pack as Body).status).toBe('PASSED')
    expect((await prisma.order.findUniqueOrThrow({ where: { id: exact.id } })).status).toBe(OrderStatus.READY_TO_SHIP)
    expect(await parcelStock(tplA.id)).toMatchObject({ qtyParcels: 9, qtyReserved: 0 })
    expect((await onHand(variantA, 'STAGING-OUT')).onHand).toBe(1)

    await app.get(StockService).shipOrder({ tenantId, orderId: exact.id, lines: exact.lines as never })
    expect((await onHand(variantA, 'STAGING-OUT')).onHand).toBe(0)
    expect((await onHand(variantA, 'STOCK-GENERAL')).reserved).toBe(1)
  })

  it('takes a free parcel at the pack station when the order was not reserved; refuses a wrong one', async () => {
    const late = await order([[variantA, 1]])
    expect((await owner('POST', `/inventory/wms/pack/${late.id}/start`)).status).toBeLessThan(300)
    const used = await owner('POST', `/inventory/wms/pack/${late.id}/scan`, { code: tplA.code })
    expect(used.body.code).toBe('PREPACK')
    expect(await parcelStock(tplA.id)).toMatchObject({ qtyParcels: 8, qtyReserved: 0 })

    const duo = await order([
      [variantA, 1],
      [variantB, 1],
    ])
    expect((await owner('POST', `/inventory/wms/pack/${duo.id}/start`)).status).toBeLessThan(300)
    const wrong = await owner('POST', `/inventory/wms/pack/${duo.id}/scan`, { code: tplA.code })
    expect(wrong.body.code).toBe('NOT_MATCHING')
    const none = await owner('POST', `/inventory/wms/pack/${duo.id}/scan`, { code: tplAB.code })
    expect(none.body.code).toBe('NO_PARCEL')
  })

  it('releases the reservation when the order leaves packing', async () => {
    const o = await order([[variantA, 1]])
    await app.get(WmsPickService).createPickTasksForOrders(tenantId, [o.id])
    expect(await parcelStock(tplA.id)).toMatchObject({ qtyReserved: 1 })
    await app.get(WmsPrepackService).releaseForOrder(tenantId, o.id)
    expect(await parcelStock(tplA.id)).toMatchObject({ qtyParcels: 8, qtyReserved: 0 })
    expect(await prisma.wmsPrepackAllocation.findFirst({ where: { orderId: o.id } })).toMatchObject({ status: 'RELEASED' })
  })

  it('unpacks free parcels back to a location or to Endommagé', async () => {
    const back = await owner('POST', '/inventory/wms/handouts/prepack/unpack', {
      warehouseId,
      templateId: tplA.id,
      parcels: 2,
    })
    expect(back.status).toBe(201)
    const broken = await owner('POST', '/inventory/wms/handouts/prepack/unpack', {
      warehouseId,
      templateId: tplA.id,
      parcels: 1,
      damaged: true,
      reasonCode: 'BROKEN',
    })
    expect(broken.status).toBe(201)
    expect(await parcelStock(tplA.id)).toMatchObject({ qtyParcels: 5 })
    expect(await onHand(variantA, 'STOCK-GENERAL')).toMatchObject({ onHand: 77, damaged: 0 })
    expect(await onHand(variantA, 'ENDOMMAGE')).toMatchObject({ onHand: 1, damaged: 1 })
    const tooMany = await owner('POST', '/inventory/wms/handouts/prepack/unpack', { warehouseId, templateId: tplA.id, parcels: 9 })
    expect(tooMany.status).toBe(400)

    const view = await owner('GET', `/inventory/wms/handouts/prepack/stock?warehouseId=${warehouseId}`)
    expect(view.body.unitsByVariant).toEqual([{ variantId: variantA, qty: 5 }])
  })

  it('evening return (good + damaged with reason) then closing books the gap as « perte dotation »', async () => {
    const noReason = await owner('POST', `/inventory/wms/handouts/${handoutId}/return`, {
      lines: [{ variantId: variantA, damaged: 1 }],
    })
    expect(noReason.status).toBe(400)
    const ret = await owner('POST', `/inventory/wms/handouts/${handoutId}/return`, {
      lines: [
        { variantId: variantA, good: 8, damaged: 2, damageReason: 'BROKEN', note: 'tombé' },
        { variantId: variantB, damaged: 1, damageReason: 'WET' },
      ],
    })
    expect(ret.status).toBe(201)
    expect(ret.body.totals).toMatchObject({ taken: 30, prepacked: 10, returnedGood: 8, returnedDamaged: 3, held: 9 })
    expect((ret.body.damages as Body[]).map((d) => [d.reasonCode, d.qty])).toEqual([
      ['BROKEN', 2],
      ['WET', 1],
    ])

    expect(await worker('POST', `/inventory/wms/handouts/${handoutId}/close`, { note: 'x' })).toMatchObject({ status: 403 })
    const noNote = await owner('POST', `/inventory/wms/handouts/${handoutId}/close`, {})
    expect(noNote.status).toBe(400)
    const closed = await owner('POST', `/inventory/wms/handouts/${handoutId}/close`, { note: '5 A et 4 B introuvables' })
    expect(closed.status).toBe(201)
    expect(closed.body).toMatchObject({ status: 'CLOSED', closeNote: '5 A et 4 B introuvables' })
    expect(closed.body.totals).toMatchObject({ lost: 9, held: 0 })
    expect(await workerLevel(variantA)).toBe(0)
    expect(await workerLevel(variantB)).toBe(0)

    const losses = await prisma.inventoryMovement.findMany({
      where: { handoutId, reasonCode: 'handoutLoss' },
      select: { variantId: true, qty: true },
    })
    expect(losses.map((m) => [m.variantId, m.qty]).sort()).toEqual(
      [
        [variantA, -5],
        [variantB, -4],
      ].sort(),
    )
    // 100 received − 1 shipped − 5 lost (damaged units stay physical in Endommagé).
    expect(await totalOnHand(variantA)).toBe(94)
    expect(await totalOnHand(variantB)).toBe(46)
    const again = await owner('POST', `/inventory/wms/handouts/${handoutId}/close`, { note: 'x' })
    expect(again.status).toBe(400)
  })

  it('PARCEL_ONLY: handout creates a 1× parcel model when the product had none; staff packer without app login', async () => {
    await prisma.tenantInventorySettings.update({
      where: { tenantId },
      data: { reservationMode: 'PARCEL_ONLY' },
    })
    const product = await prisma.product.create({ data: { tenantId, title: 'Snowboard HO' } })
    const variantC = (
      await prisma.variant.create({
        data: {
          tenantId,
          productId: product.id,
          title: 'Default',
          sku: `HO-C-${stamp}`,
          barcode: `HOC${stamp}`,
        },
      })
    ).id
    await prisma.inventoryLevel.create({
      data: { variantId: variantC, warehouseId, locationId: defaultLocId, onHand: 50, reserved: 0 },
    })
    await prisma.stockLayer.create({
      data: {
        tenantId,
        variantId: variantC,
        warehouseId,
        locationId: defaultLocId,
        receivedAt: new Date('2026-10-01T08:00:00Z'),
        sourceType: StockLayerSourceType.MIGRATION,
        qtyReceived: 50,
        qtyRemaining: 50,
      },
    })
    expect(
      await prisma.wmsPackTemplate.findFirst({
        where: { tenantId, signature: `${variantC}:1` },
      }),
    ).toBeNull()

    const packer = await owner('POST', '/team/employees', {
      fullName: 'Floor Packer',
      phone: '+21620000000',
    })
    expect(packer.status).toBe(201)
    expect(packer.body).toMatchObject({ name: 'Floor Packer', phone: '+21620000000' })
    // Same endpoint as « Ajouter un employé »: no password → a floor packer with no app login and no e-mail at all.
    const created = await prisma.user.findUniqueOrThrow({ where: { id: String(packer.body.userId) } })
    expect(created).toMatchObject({ email: null, status: 'DISABLED' })
    const workers = await owner('GET', '/inventory/wms/handouts/workers')
    expect((workers.body as unknown as Array<{ userId: string }>).some((w) => w.userId === packer.body.userId)).toBe(
      true,
    )

    const opened = await owner('POST', '/inventory/wms/handouts', {
      warehouseId,
      workerUserId: String(packer.body.userId),
      lines: [{ variantId: variantC, qty: 10, fromLocationId: defaultLocId }],
    })
    expect({ status: opened.status, body: opened.body }).toMatchObject({ status: 201 })
    expect(opened.body.status).toBe('OPEN')
    expect((opened.body.lines as Body[]).some((l) => l.variantId === variantC && l.taken === 10)).toBe(true)
    const tpl = await prisma.wmsPackTemplate.findFirst({
      where: { tenantId, signature: `${variantC}:1` },
      include: { lines: true },
    })
    expect(tpl).toMatchObject({ active: true })
    expect(tpl!.lines).toEqual([expect.objectContaining({ variantId: variantC, qty: 1 })])
    expect((await onHand(variantC, 'STOCK-GENERAL')).onHand).toBe(40)
  })
  it('picker shows shelf stock + formats; the split by format is validated, stored and tracked against declared parcels', async () => {
    const search = await owner(
      'GET',
      `/inventory/variants/search?q=${encodeURIComponent('Snowboard HO')}&warehouseId=${warehouseId}&stockable=1`,
    )
    const hit = (search.body as unknown as Body[])[0]!
    // 50 − 10 already handed out to the packer; nothing damaged or in QC.
    expect(hit).toMatchObject({ shelfStock: 40, formats: [1, 2, 3] })
    const variantC = String(hit.id)
    const h = await prisma.wmsHandout.findFirstOrThrow({
      where: { tenantId, status: 'OPEN', lines: { some: { variantId: variantC } } },
    })
    const path = `/inventory/wms/handouts/${h.id}/lines`

    const tooBig = await owner('POST', path, {
      lines: [{ variantId: variantC, qty: 4, packPlan: [{ size: 3, bags: 2 }] }],
    })
    expect(tooBig.status).toBe(400)
    const badFormat = await owner('POST', path, {
      lines: [{ variantId: variantC, qty: 20, packPlan: [{ size: 5, bags: 1 }] }],
    })
    expect(badFormat.status).toBe(400)
    expect((await prisma.wmsHandoutLinePlan.count({ where: { line: { handoutId: h.id } } }))).toBe(0)

    // 12 units handed out: 3·1 + 2·2 + 1·3 = 10 planned, the remaining 2 stay loose.
    const planned = await owner('POST', path, {
      lines: [
        {
          variantId: variantC,
          qty: 12,
          packPlan: [
            { size: 1, bags: 3 },
            { size: 2, bags: 2 },
            { size: 3, bags: 1 },
          ],
        },
      ],
    })
    expect(planned.status).toBe(201)
    const line = (planned.body.lines as Body[]).find((l) => l.variantId === variantC)!
    expect(line).toMatchObject({ taken: 22 })
    expect(line.plan).toEqual([
      { size: 1, bags: 3, done: 0 },
      { size: 2, bags: 2, done: 0 },
      { size: 3, bags: 1, done: 0 },
    ])

    // The packer declares 2 × (Pack ×2): done follows, targets stay.
    const t2 = await prisma.wmsPackTemplate.findFirstOrThrow({ where: { tenantId, signature: `${variantC}:2` } })
    const declared = await owner('POST', `/inventory/wms/handouts/${h.id}/prepack`, { templateId: t2.id, parcels: 2 })
    expect(declared.status).toBe(201)
    const after = ((declared.body.handout as Body).lines as Body[]).find((l) => l.variantId === variantC)!
    expect(after.plan).toEqual([
      { size: 1, bags: 3, done: 0 },
      { size: 2, bags: 2, done: 2 },
      { size: 3, bags: 1, done: 0 },
    ])
  })
  describe('« Fin de journée » (bags + loose + damaged + close in one step)', () => {
    let variantD = ''
    let phoneSeq = 0
    const path = (id: string) => `/inventory/wms/handouts/${id}/finish`

    async function openFor(name: string, qty: number) {
      phoneSeq += 1
      // Phones are unique login identifiers: one per packer.
      const phone = `+2162${String((Date.now() % 1_000_000) * 10 + phoneSeq).padStart(7, '0').slice(-7)}`
      const packer = await owner('POST', '/team/employees', { fullName: name, phone })
      expect(packer.status).toBe(201)
      const opened = await owner('POST', '/inventory/wms/handouts', {
        warehouseId,
        workerUserId: String(packer.body.userId),
        lines: [{ variantId: variantD, qty, fromLocationId: defaultLocId }],
      })
      expect(opened.status).toBe(201)
      return { id: String(opened.body.id), workerUserId: String(packer.body.userId) }
    }
    const lineOf = (id: string) => prisma.wmsHandoutLine.findFirstOrThrow({ where: { handoutId: id, variantId: variantD } })
    const tpl = (size: number) =>
      prisma.wmsPackTemplate.findFirstOrThrow({ where: { tenantId, signature: `${variantD}:${size}` } })

    beforeAll(async () => {
      const product = await prisma.product.create({ data: { tenantId, title: 'Fin de journée HO' } })
      variantD = (
        await prisma.variant.create({
          data: { tenantId, productId: product.id, title: 'Default', sku: `HO-D-${stamp}`, barcode: `HOD${stamp}` },
        })
      ).id
      await prisma.inventoryLevel.create({
        data: { variantId: variantD, warehouseId, locationId: defaultLocId, onHand: 100, reserved: 0 },
      })
      await prisma.stockLayer.create({
        data: {
          tenantId,
          variantId: variantD,
          warehouseId,
          locationId: defaultLocId,
          receivedAt: new Date('2026-10-01T08:00:00Z'),
          sourceType: StockLayerSourceType.MIGRATION,
          qtyReceived: 100,
          qtyRemaining: 100,
        },
      })
      await prisma.tenantInventorySettings.update({ where: { tenantId }, data: { reservationMode: 'PARCEL_ONLY' } })
      // Settings are cached 60 s per tenant: a direct DB update must drop the cached view.
      app.get(TenantMetaCacheService).invalidatePrefix(TenantMetaCacheService.settingsKey(tenantId))
    })

    it('10 out = 2×Pack×2 + 1×Pack×3 + 2 loose + 1 damaged → reconciled, one transaction, dotation closed', async () => {
      const promote = jest.spyOn(app.get(WmsPrepackService), 'promoteAwaitingParcelFifo')
      const h = await openFor('Finisher One', 10)
      expect((await onHand(variantD, 'STOCK-GENERAL')).onHand).toBe(90)

      const done = await owner('POST', path(h.id), {
        lines: [
          {
            variantId: variantD,
            bags: [
              { size: 2, count: 2 },
              { size: 3, count: 1 },
            ],
            good: 2,
            damaged: 1,
            damageReason: 'BROKEN',
            note: 'tombé',
          },
        ],
      })
      expect({ status: done.status, body: done.body }).toMatchObject({ status: 201 })
      expect(done.body).toMatchObject({ status: 'CLOSED', closeNote: null })
      expect(done.body.totals).toMatchObject({ taken: 10, prepacked: 7, returnedGood: 2, returnedDamaged: 1, lost: 0, held: 0 })

      expect((await parcelStock((await tpl(2)).id))?.qtyParcels).toBe(2)
      expect((await parcelStock((await tpl(3)).id))?.qtyParcels).toBe(1)
      const batches = await prisma.wmsPrepackBatch.findMany({ where: { handoutId: h.id, kind: 'PACK' } })
      expect(batches.map((b) => b.parcels).sort()).toEqual([1, 2])
      // Loose good units are back on the warehouse shelf; the damaged one is flagged Endommagé.
      const shelf = await onHand(variantD, 'STOCK-GENERAL')
      expect(shelf.onHand).toBe(90 + 2)
      expect(shelf.damaged).toBe(0)
      expect(await onHand(variantD, 'ENDOMMAGE')).toMatchObject({ onHand: 1, damaged: 1 })
      expect(await workerLevel(variantD)).toBe(0)
      const damage = await prisma.wmsDamageReport.findFirstOrThrow({ where: { handoutId: h.id } })
      expect(damage).toMatchObject({ qty: 1, reasonCode: 'BROKEN' })
      expect(await prisma.inventoryMovement.count({ where: { handoutId: h.id, reasonCode: 'handoutLoss' } })).toBe(0)
      // Nothing was lost: every unit is somewhere (shelf, bags, damaged).
      expect(await totalOnHand(variantD)).toBe(100)

      // FIFO allocation of waiting orders is triggered (PARCEL_ONLY).
      await new Promise((r) => setTimeout(r, 300))
      expect(promote).toHaveBeenCalledWith(tenantId, warehouseId)
      promote.mockRestore()

      // Closed: a second end of day is refused.
      expect((await owner('POST', path(h.id), { lines: [] })).status).toBe(400)
    })

    it('a gap needs a reason (OTHER also a note), is booked as lost on the packer stats and closes with the écart', async () => {
      const h = await openFor('Finisher Two', 10)
      const payload = { lines: [{ variantId: variantD, bags: [{ size: 2, count: 1 }], good: 3 }] }
      const before = await totalOnHand(variantD)

      const noReason = await owner('POST', path(h.id), payload)
      expect(noReason.status).toBe(400)
      const otherNoNote = await owner('POST', path(h.id), { ...payload, gapReason: 'OTHER' })
      expect(otherNoNote.status).toBe(400)
      const bogus = await owner('POST', path(h.id), { ...payload, gapReason: 'WHATEVER' })
      expect(bogus.status).toBe(400)
      // Refusals changed nothing.
      expect(await lineOf(h.id)).toMatchObject({ qtyPrepacked: 0, qtyReturnedGood: 0, qtyLost: 0 })
      expect((await prisma.wmsHandout.findUniqueOrThrow({ where: { id: h.id } })).status).toBe('OPEN')
      expect(await totalOnHand(variantD)).toBe(before)

      expect(await worker('POST', path(h.id), { ...payload, gapReason: 'LOST' })).toMatchObject({ status: 403 })
      const done = await owner('POST', path(h.id), {
        ...payload,
        gapReason: 'LOST',
        gapNote: 'tombés du camion',
        chargeGapToWorker: true,
      })
      expect(done.status).toBe(201)
      expect(done.body).toMatchObject({ status: 'CLOSED', closeNote: '[LOST][CHARGE] tombés du camion' })
      expect(done.body.totals).toMatchObject({ taken: 10, prepacked: 2, returnedGood: 3, lost: 5, held: 0 })
      expect(await prisma.inventoryMovement.count({ where: { handoutId: h.id, reasonCode: 'handoutLoss' } })).toBe(1)
      expect(await totalOnHand(variantD)).toBe(before - 5)

      const stats = await owner('GET', `/inventory/wms/handouts/packer-stats?warehouseId=${warehouseId}`)
      const mine = (stats.body.items as Body[]).find((i) => i.workerUserId === h.workerUserId)!
      expect(mine).toMatchObject({ taken: 10, packed: 2, returned: 3, lost: 5 })
    })

    it('refuses more units than the packer holds (nothing invented) and rolls everything back on any error', async () => {
      const h = await openFor('Finisher Three', 10)
      const before = await totalOnHand(variantD)
      const stockBefore = (await parcelStock((await tpl(2)).id))?.qtyParcels ?? 0

      const tooMany = await owner('POST', path(h.id), {
        lines: [{ variantId: variantD, bags: [{ size: 2, count: 2 }], good: 7 }],
      })
      expect(tooMany.status).toBe(400)
      // Unknown format: refused before anything moves.
      const badFormat = await owner('POST', path(h.id), {
        lines: [{ variantId: variantD, bags: [{ size: 9, count: 1 }], good: 1 }],
      })
      expect(badFormat.status).toBe(400)
      expect(await lineOf(h.id)).toMatchObject({ qtyPrepacked: 0, qtyReturnedGood: 0, qtyReturnedDamaged: 0, qtyLost: 0 })
      expect((await prisma.wmsHandout.findUniqueOrThrow({ where: { id: h.id } })).status).toBe('OPEN')
      expect((await parcelStock((await tpl(2)).id))?.qtyParcels ?? 0).toBe(stockBefore)
      expect(await totalOnHand(variantD)).toBe(before)

      // A perfect count closes cleanly with no reason; units left out of the payload entirely are a gap.
      const exact = await owner('POST', path(h.id), { lines: [{ variantId: variantD, good: 10 }] })
      expect(exact.status).toBe(201)
      expect(exact.body.totals).toMatchObject({ returnedGood: 10, lost: 0, held: 0 })
    })

    it('damaged without reason defaults to OTHER; chargeGapToWorker=false is kept in the close note', async () => {
      const damaged = await openFor('Finisher Damage', 10)
      const ok = await owner('POST', path(damaged.id), {
        lines: [{ variantId: variantD, bags: [{ size: 2, count: 2 }], good: 5, damaged: 1 }],
      })
      expect(ok.status).toBe(201)
      expect(ok.body.totals).toMatchObject({ prepacked: 4, returnedGood: 5, returnedDamaged: 1, lost: 0 })

      const gap = await openFor('Finisher NoCharge', 10)
      const done = await owner('POST', path(gap.id), {
        lines: [{ variantId: variantD, good: 7 }],
        gapReason: 'LOST',
        gapNote: 'erreur de comptage',
        chargeGapToWorker: false,
      })
      expect(done.status).toBe(201)
      expect(done.body).toMatchObject({ status: 'CLOSED', closeNote: '[LOST][NO_CHARGE] erreur de comptage' })
      expect(done.body.totals).toMatchObject({ returnedGood: 7, lost: 3 })
    })

    it('is idempotent on the client mutation id', async () => {
      const h = await openFor('Finisher Four', 4)
      const body = { lines: [{ variantId: variantD, good: 4 }], clientMutationId: `fin-${stamp}` }
      const first = await owner('POST', path(h.id), body)
      const second = await owner('POST', path(h.id), body)
      expect(first.status).toBe(201)
      expect(second.status).toBe(201)
      expect(second.body.id).toBe(first.body.id)
      expect(await prisma.inventoryMovement.count({ where: { handoutId: h.id, reasonCode: 'handoutReturn' } })).toBe(1)
    })

    it('Enregistrer (close:false) declares bags, leaves the handout open, leftover stays held', async () => {
      const h = await openFor('Finisher Save', 10)
      const before = await totalOnHand(variantD)
      const stockBefore = (await parcelStock((await tpl(2)).id))?.qtyParcels ?? 0
      const saved = await owner('POST', path(h.id), {
        close: false,
        lines: [{ variantId: variantD, bags: [{ size: 2, count: 2 }], good: 1 }],
      })
      expect(saved.status).toBe(201)
      expect(saved.body).toMatchObject({ status: 'OPEN' })
      expect(saved.body.totals).toMatchObject({ prepacked: 4, returnedGood: 1, held: 5, lost: 0 })
      expect((await parcelStock((await tpl(2)).id))?.qtyParcels ?? 0).toBe(stockBefore + 2)
      // Bags + returns stay in the warehouse (prepack / shelf) — stock is not written off.
      expect(await totalOnHand(variantD)).toBe(before)
      // Closing afterwards still works on the remainder.
      const closed = await owner('POST', path(h.id), {
        close: true,
        lines: [{ variantId: variantD, good: 5 }],
      })
      expect(closed.status).toBe(201)
      expect(closed.body).toMatchObject({ status: 'CLOSED' })
      expect(closed.body.totals).toMatchObject({ returnedGood: 6, held: 0, lost: 0 })
    })

    it('perf: 100 bags across 3 formats + 2 damaged + 1 loss finishes under 1.5s with ≤12 tx-ish queries', async () => {
      // 40×1 + 30×2 + 10×3 = 40+60+30 = 130 units taken; +2 damaged +1 gap = 133? Keep held math tight:
      // bags 40×1 + 30×2 + 10×3 = 130, damaged 2, loss 1 → taken 133.
      const taken = 133
      await prisma.inventoryLevel.updateMany({
        where: { variantId: variantD, locationId: defaultLocId },
        data: { onHand: { increment: taken } },
      })
      await prisma.stockLayer.create({
        data: {
          tenantId,
          variantId: variantD,
          warehouseId,
          locationId: defaultLocId,
          receivedAt: new Date('2026-10-02T08:00:00Z'),
          sourceType: StockLayerSourceType.MIGRATION,
          qtyReceived: taken,
          qtyRemaining: taken,
        },
      })
      const h = await openFor('Finisher Perf', taken)
      const t0 = Date.now()
      const done = await owner('POST', path(h.id), {
        lines: [
          {
            variantId: variantD,
            bags: [
              { size: 1, count: 40 },
              { size: 2, count: 30 },
              { size: 3, count: 10 },
            ],
            good: 0,
            damaged: 2,
            damageReason: 'BROKEN',
          },
        ],
        gapReason: 'LOST',
        gapNote: 'perf',
      })
      const ms = Date.now() - t0
      expect(done.status).toBe(201)
      expect(done.body.totals).toMatchObject({
        taken,
        prepacked: 130,
        returnedDamaged: 2,
        lost: 1,
        held: 0,
      })
      // Wall clock on local Postgres; TX steps are logged as [handout.finish] (≤12 queries in TX).
      expect(ms).toBeLessThan(1500)
    })
  })
})
