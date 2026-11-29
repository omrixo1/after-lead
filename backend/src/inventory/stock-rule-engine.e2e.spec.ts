import { INestApplication, ValidationPipe } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import {
  InventoryMovementType,
  MembershipRole,
  OrderStatus,
  PrismaClient,
  StockSourceMode,
  UserStatus,
} from '@prisma/client'
import * as bcrypt from 'bcrypt'

import { AppModule } from '../app.module'
import { TurnstileService } from '../auth/turnstile.service'
import { OrderTransitionService } from '../orders/order-transition.service'
import { seedTenantDefaults } from '../tenant/tenant-seed'
import { StockService } from './stock.service'
import { WmsLocationService } from './wms-location.service'

jest.setTimeout(120_000)

const prisma = new PrismaClient()
const stamp = `${Date.now()}`
const password = 'StockRules!2026Aa'
const email = `stock.rules.${stamp}@example.com`
const emailB = `stock.rules.b.${stamp}@example.com`

/**
 * Moteur de règles de stock (compartiments) : chemins par défaut, règles
 * personnalisées, annulation des mouvements, contrôle qualité, validation,
 * version figée par commande et mode Boutique (miroir Shipper).
 */
describe('Stock rule engine', () => {
  let app: INestApplication
  let transitions: OrderTransitionService
  let stock: StockService
  let base = ''
  let token = ''
  let tokenB = ''
  let tenantId = ''
  let tenantBId = ''
  let userId = ''
  let warehouseId = ''

  async function call(
    method: string,
    path: string,
    body?: unknown,
    auth = token,
  ): Promise<{ status: number; body: Record<string, unknown> }> {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: {
        'content-type': 'application/json',
        ...(auth ? { authorization: `Bearer ${auth}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const text = await response.text()
    return { status: response.status, body: text ? (JSON.parse(text) as Record<string, unknown>) : {} }
  }

  async function makeVariant(onHand: number, tid = tenantId, whId = warehouseId) {
    const product = await prisma.product.create({
      data: { tenantId: tid, title: `Produit ${Math.random().toString(36).slice(2, 8)}` },
    })
    const variant = await prisma.variant.create({
      data: { tenantId: tid, productId: product.id, title: 'Unique', sku: `SKU-${Math.random().toString(36).slice(2, 8)}` },
    })
    let loc = await prisma.warehouseLocation.findUnique({
      where: { warehouseId_code: { warehouseId: whId, code: 'STOCK-GENERAL' } },
    })
    if (!loc) {
      const wh = await prisma.warehouse.findUniqueOrThrow({ where: { id: whId } })
      let zone = await prisma.warehouseZone.findUnique({
        where: { warehouseId_type: { warehouseId: whId, type: 'STORAGE' } },
      })
      if (!zone) {
        zone = await prisma.warehouseZone.create({
          data: {
            tenantId: wh.tenantId,
            warehouseId: whId,
            type: 'STORAGE',
            name: 'Stockage',
            sortOrder: 20,
          },
        })
      }
      loc = await prisma.warehouseLocation.create({
        data: {
          tenantId: wh.tenantId,
          warehouseId: whId,
          zoneId: zone.id,
          code: 'STOCK-GENERAL',
          isDefault: true,
          pickable: true,
        },
      })
    }
    await prisma.$transaction([
      prisma.inventoryLevel.create({
        data: { variantId: variant.id, warehouseId: whId, locationId: loc.id, onHand },
      }),
      prisma.stockLayer.create({
        data: {
          tenantId: tid,
          variantId: variant.id,
          warehouseId: whId,
          locationId: loc.id,
          receivedAt: new Date(),
          sourceType: 'MIGRATION',
          qtyReceived: onHand,
          qtyRemaining: onHand,
        },
      }),
    ])
    return variant.id
  }

  async function makeOrder(variantId: string, qty: number, tid = tenantId) {
    const order = await prisma.order.create({
      data: {
        tenantId: tid,
        source: 'manual',
        status: OrderStatus.PENDING,
        currency: 'TND',
        total: 50,
        isCod: true,
        customerName: 'Cliente Test',
        customerPhone: '+21622100187',
        shippingCity: 'Tunis',
        shippingAddress: 'Centre',
        lines: [
          {
            title: 'Article',
            quantity: qty,
            unitPrice: 25,
            variantId,
            mappingStatus: 'MAPPED',
            lineType: 'PRODUCT',
          },
        ],
      },
    })
    return order.id
  }

  async function levelOf(variantId: string) {
    return prisma.inventoryLevel.findFirstOrThrow({ where: { variantId } })
  }

  async function move(orderId: string, to: OrderStatus) {
    return transitions.transition(orderId, to, {
      tenantId,
      actorUserId: userId,
      source: 'shipping',
    })
  }

  async function shipOut(orderId: string) {
    await move(orderId, OrderStatus.CONFIRMED)
    await move(orderId, OrderStatus.PACKING)
    await move(orderId, OrderStatus.READY_TO_SHIP)
    await move(orderId, OrderStatus.SHIPPED)
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(TurnstileService)
      .useValue({ verifyTurnstileToken: async () => true })
      .compile()
    app = moduleRef.createNestApplication()
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    )
    await app.init()
    await app.listen(0)
    const address = app.getHttpServer().address()
    if (!address || typeof address === 'string') throw new Error('Port de test introuvable')
    base = `http://127.0.0.1:${address.port}`
    transitions = app.get(OrderTransitionService)
    stock = app.get(StockService)

    const hash = await bcrypt.hash(password, 12)
    const tenant = await prisma.tenant.create({ data: { name: `SR ${stamp}`, slug: `sr-${stamp}` } })
    const tenantB = await prisma.tenant.create({ data: { name: `SRB ${stamp}`, slug: `srb-${stamp}` } })
    tenantId = tenant.id
    tenantBId = tenantB.id
    const user = await prisma.user.create({
      data: { email, passwordHash: hash, status: UserStatus.ACTIVE, tenantId },
    })
    const userB = await prisma.user.create({
      data: { email: emailB, passwordHash: hash, status: UserStatus.ACTIVE, tenantId: tenantBId },
    })
    userId = user.id
    await prisma.membership.create({
      data: { userId: user.id, tenantId, role: MembershipRole.OWNER },
    })
    await prisma.membership.create({
      data: { userId: userB.id, tenantId: tenantBId, role: MembershipRole.OWNER },
    })
    const wh = await prisma.warehouse.create({
      data: { tenantId, name: 'Principal', isDefault: true, priority: 1 },
    })
    warehouseId = wh.id
    // Provisioning explicite (étapes + règles par défaut) : les lectures
    // ne sèment plus. L’entrepôt manuel ci-dessus est conservé tel quel.
    await seedTenantDefaults(prisma as never, tenantId)
    await seedTenantDefaults(prisma as never, tenantBId)

    const login = await call('POST', '/auth/login', { email, password, cfTurnstileToken: 'test' }, '')
    const loginB = await call('POST', '/auth/login', { email: emailB, password, cfTurnstileToken: 'test' }, '')
    expect(login.status).toBe(201)
    token = login.body.access_token as string
    tokenB = loginB.body.access_token as string
  })

  afterAll(async () => {
    const tids = [tenantId, tenantBId]
    await prisma.inventoryMovement.deleteMany({ where: { tenantId: { in: tids } } })
    await prisma.stockLayer.deleteMany({ where: { tenantId: { in: tids } } })
    await prisma.inventoryLevel.deleteMany({ where: { warehouse: { tenantId: { in: tids } } } })
    await prisma.stockRule.deleteMany({ where: { tenantId: { in: tids } } })
    await prisma.orderStatusHistory.deleteMany({ where: { order: { tenantId: { in: tids } } } })
    await prisma.order.deleteMany({ where: { tenantId: { in: tids } } })
    await prisma.variant.deleteMany({ where: { tenantId: { in: tids } } })
    await prisma.product.deleteMany({ where: { tenantId: { in: tids } } })
    await prisma.warehouse.deleteMany({ where: { tenantId: { in: tids } } })
    await prisma.orderStage.deleteMany({ where: { tenantId: { in: tids } } })
    await prisma.tenantInventorySettings.deleteMany({ where: { tenantId: { in: tids } } })
    await prisma.appConnection.deleteMany({ where: { tenantId: { in: tids } } })
    const users = await prisma.user.findMany({
      where: { email: { in: [email, emailB] } },
      select: { id: true },
    })
    const ids = users.map((u) => u.id)
    await prisma.membership.deleteMany({ where: { userId: { in: ids } } })
    await prisma.authSession.deleteMany({ where: { userId: { in: ids } } })
    await prisma.user.deleteMany({ where: { id: { in: ids } } })
    await prisma.tenant.deleteMany({ where: { id: { in: tids } } })
    await app?.close()
    await prisma.$disconnect()
  })

  it('provisioning : 6 règles par défaut avec phrases et mouvements', async () => {
    const res = await call('GET', '/inventory/stock-rules')
    expect(res.status).toBe(200)
    const items = res.body.items as Array<Record<string, unknown>>
    expect(items).toHaveLength(6)
    expect(items.every((r) => r.isDefault)).toBe(true)
    const reserve = items.find((r) => r.action === 'RESERVE')!
    expect(reserve.triggerLabel).toBe('Confirmée')
    expect(String(reserve.sentence)).toContain('sont réservés')
    expect(reserve.movement).toEqual({ kind: 'move', from: 'DISPONIBLE', to: 'ENGAGE' })
    const failed = items.find((r) => r.triggerStatus === 'DELIVERY_FAILED')!
    expect(failed.action).toBe('NONE')
    const qc = items.find((r) => r.action === 'TO_QC')!
    expect(qc.movement).toEqual({ kind: 'move', from: 'RETIRE', to: 'QC' })
  })

  it('chemin par défaut : Confirmée réserve, Expédiée sort du stock', async () => {
    const variantId = await makeVariant(10)
    const orderId = await makeOrder(variantId, 2)

    await move(orderId, OrderStatus.CONFIRMED)
    let level = await levelOf(variantId)
    expect(level.reserved).toBe(2)
    expect(level.onHand).toBe(10)

    await move(orderId, OrderStatus.PACKING)
    await move(orderId, OrderStatus.READY_TO_SHIP)
    await move(orderId, OrderStatus.SHIPPED)
    level = await levelOf(variantId)
    expect(level.onHand).toBe(8)
    expect(level.reserved).toBe(0)

    const moves = await prisma.inventoryMovement.findMany({
      where: { orderId },
      orderBy: { createdAt: 'asc' },
    })
    const reserve = moves.find((m) => m.type === InventoryMovementType.RESERVE)!
    expect(reserve.fromBucket).toBe('DISPONIBLE')
    expect(reserve.toBucket).toBe('ENGAGE')
    const ship = moves.find((m) => m.type === InventoryMovementType.SHIP)!
    expect(ship.fromBucket).toBe('ENGAGE')
    expect(ship.toBucket).toBe('RETIRE')
  })

  it('annulation après confirmation : tout est remis, idempotent', async () => {
    const variantId = await makeVariant(5)
    const orderId = await makeOrder(variantId, 3)
    await move(orderId, OrderStatus.CONFIRMED)
    expect((await levelOf(variantId)).reserved).toBe(3)

    await move(orderId, OrderStatus.CANCELLED)
    let level = await levelOf(variantId)
    expect(level.reserved).toBe(0)
    expect(level.onHand).toBe(5)

    // Seconde annulation des mouvements : aucun effet supplémentaire.
    const before = await prisma.inventoryMovement.count({ where: { orderId } })
    await stock.restockOrder({
      tenantId,
      orderId,
      lines: [
        { title: 'Article', quantity: 3, unitPrice: 25, variantId, mappingStatus: 'MAPPED', lineType: 'PRODUCT' },
      ],
    })
    expect(await prisma.inventoryMovement.count({ where: { orderId } })).toBe(before)
    level = await levelOf(variantId)
    expect(level.reserved).toBe(0)
    expect(level.onHand).toBe(5)
  })

  it('échec livraison : rien ne bouge, puis contrôle qualité et décisions', async () => {
    const variantId = await makeVariant(10)
    const orderId = await makeOrder(variantId, 2)
    await shipOut(orderId)
    let level = await levelOf(variantId)
    expect(level.onHand).toBe(8)

    await move(orderId, OrderStatus.DELIVERY_FAILED)
    level = await levelOf(variantId)
    expect(level.onHand).toBe(8)
    expect(level.qualityControl).toBe(0)

    await move(orderId, OrderStatus.RETURN_IN_TRANSIT)
    await move(orderId, OrderStatus.RETURN_QC)
    level = await levelOf(variantId)
    expect(level.onHand).toBe(10)
    expect(level.qualityControl).toBe(2)
    // Disponible = 10 − 0 engagé − 2 QC = 8.
    expect(level.onHand - level.reserved - level.qualityControl - level.damaged).toBe(8)

    // Décision QC « remettre en vente » via l’API Inventaire.
    const back = await call('POST', '/inventory/levels/bucket-move', {
      variantId,
      warehouseId,
      fromBucket: 'QC',
      toBucket: 'DISPONIBLE',
      qty: 2,
    })
    expect(back.status).toBe(201)
    level = await levelOf(variantId)
    expect(level.qualityControl).toBe(0)
    expect(level.onHand).toBe(10)
  })

  it('contrôle qualité KO : endommagé puis rebut', async () => {
    const variantId = await makeVariant(6)
    const orderId = await makeOrder(variantId, 2)
    await shipOut(orderId)
    await move(orderId, OrderStatus.DELIVERY_FAILED)
    await move(orderId, OrderStatus.RETURN_IN_TRANSIT)
    await move(orderId, OrderStatus.RETURN_QC)
    let level = await levelOf(variantId)
    expect(level.qualityControl).toBe(2)

    const damaged = await call('POST', '/inventory/levels/bucket-move', {
      variantId,
      warehouseId,
      fromBucket: 'QC',
      toBucket: 'ENDOMMAGE',
      qty: 2,
    })
    expect(damaged.status).toBe(201)
    level = await levelOf(variantId)
    expect(level.qualityControl).toBe(0)
    expect(level.damaged).toBe(2)
    expect(level.onHand).toBe(6)

    const scrap = await call('POST', '/inventory/levels/bucket-move', {
      variantId,
      warehouseId,
      fromBucket: 'ENDOMMAGE',
      toBucket: 'RETIRE',
      qty: 2,
    })
    expect(scrap.status).toBe(201)
    level = await levelOf(variantId)
    expect(level.damaged).toBe(0)
    expect(level.onHand).toBe(4)
  })

  it('retour direct sans contrôle qualité : remise en stock', async () => {
    const variantId = await makeVariant(7)
    const orderId = await makeOrder(variantId, 2)
    await shipOut(orderId)
    await move(orderId, OrderStatus.DELIVERY_FAILED)
    await move(orderId, OrderStatus.RETURN_IN_TRANSIT)
    await move(orderId, OrderStatus.RETURNED)
    const level = await levelOf(variantId)
    expect(level.onHand).toBe(7)
    expect(level.reserved).toBe(0)
    expect(level.qualityControl).toBe(0)
  })

  it('retour reçu avec décision « Endommagé » : la règle ne remet pas en vente', async () => {
    const variantId = await makeVariant(10)
    const orderId = await makeOrder(variantId, 2)
    await shipOut(orderId)
    await move(orderId, OrderStatus.DELIVERY_FAILED)
    await move(orderId, OrderStatus.RETURN_IN_TRANSIT)
    await transitions.transition(orderId, OrderStatus.RETURNED, {
      tenantId,
      actorUserId: userId,
      source: 'shipping',
      returnDecisions: [{ lineIndex: 0, mode: 'DAMAGED' }],
    })
    const level = await levelOf(variantId)
    expect(level.onHand).toBe(10)
    expect(level.damaged).toBe(2)
    expect(level.onHand - level.reserved - level.qualityControl - level.damaged).toBe(8)
    expect(
      await prisma.inventoryMovement.count({ where: { orderId, type: InventoryMovementType.RETURN_IN } }),
    ).toBe(0)
  })

  it('retour reçu mixte : une ligne remise en stock, l’autre endommagée', async () => {
    const goodId = await makeVariant(5)
    const badId = await makeVariant(5)
    const order = await prisma.order.create({
      data: {
        tenantId,
        source: 'manual',
        status: OrderStatus.PENDING,
        currency: 'TND',
        total: 50,
        isCod: true,
        customerName: 'Cliente Mixte',
        customerPhone: '+21622100189',
        shippingCity: 'Tunis',
        shippingAddress: 'Centre',
        lines: [
          { title: 'Bon', quantity: 1, unitPrice: 25, variantId: goodId, mappingStatus: 'MAPPED', lineType: 'PRODUCT' },
          { title: 'Abîmé', quantity: 1, unitPrice: 25, variantId: badId, mappingStatus: 'MAPPED', lineType: 'PRODUCT' },
        ],
      },
    })
    await shipOut(order.id)
    await move(order.id, OrderStatus.DELIVERY_FAILED)
    await move(order.id, OrderStatus.RETURN_IN_TRANSIT)
    await transitions.transition(order.id, OrderStatus.RETURNED, {
      tenantId,
      actorUserId: userId,
      source: 'shipping',
      returnDecisions: [
        { lineIndex: 0, variantId: goodId, mode: 'RETURN_IN' },
        { lineIndex: 1, variantId: badId, mode: 'DAMAGED' },
      ],
    })
    const good = await levelOf(goodId)
    expect(good.onHand).toBe(5)
    expect(good.damaged).toBe(0)
    const bad = await levelOf(badId)
    expect(bad.onHand).toBe(5)
    expect(bad.damaged).toBe(1)
  })

  it('scan « Endommagé » à la réception des retours : stock en endommagé', async () => {
    const variantId = await makeVariant(4)
    const orderId = await makeOrder(variantId, 1)
    await shipOut(orderId)
    await move(orderId, OrderStatus.DELIVERY_FAILED)
    await move(orderId, OrderStatus.RETURN_IN_TRANSIT)
    const res = await call('POST', '/shipping/scan/batch', {
      action: 'receive_return',
      orderIds: [orderId],
      returnMode: 'DAMAGED',
    })
    expect(res.status).toBe(201)
    expect((res.body.ok as unknown[]).length).toBe(1)
    const level = await levelOf(variantId)
    expect(level.onHand).toBe(4)
    expect(level.damaged).toBe(1)
    const order = await prisma.order.findUniqueOrThrow({ where: { id: orderId }, select: { status: true } })
    expect(order.status).toBe(OrderStatus.RETURNED)
  })

  it('validation : supprimer la remise en stock d’annulation est refusé', async () => {
    const res = await call('GET', '/inventory/stock-rules')
    const items = res.body.items as Array<{ id: string; triggerStatus: string; action: string }>
    const cancelRule = items.find((r) => r.triggerStatus === 'CANCELLED' && r.action === 'RESTOCK')!
    const del = await call('DELETE', `/inventory/stock-rules/${cancelRule.id}`)
    expect(del.status).toBe(400)
    expect(String((del.body as { message?: string }).message)).toContain('engagé')
  })

  it('validation : une seconde sortie de stock est refusée', async () => {
    const res = await call('POST', '/inventory/stock-rules', {
      triggerStatus: 'DELIVERED',
      action: 'DEDUCT',
    })
    expect(res.status).toBe(400)
    expect(String((res.body as { message?: string }).message)).toContain('seconde fois')
  })

  it('règle personnalisée : réserver à la préparation (règle par défaut transformée)', async () => {
    const list = await call('GET', '/inventory/stock-rules')
    const items = list.body.items as Array<{ id: string; action: string; triggerStatus: string }>
    const reserve = items.find((r) => r.action === 'RESERVE')!
    const custom = await call('PATCH', `/inventory/stock-rules/${reserve.id}`, {
      triggerStatus: 'PACKING',
      action: 'CUSTOM',
      fromBucket: 'DISPONIBLE',
      toBucket: 'ENGAGE',
    })
    expect(custom.status).toBe(200)

    const variantId = await makeVariant(9)
    const orderId = await makeOrder(variantId, 4)
    await move(orderId, OrderStatus.CONFIRMED)
    let level = await levelOf(variantId)
    expect(level.reserved).toBe(0)

    await move(orderId, OrderStatus.PACKING)
    level = await levelOf(variantId)
    expect(level.reserved).toBe(4)
    const adjust = await prisma.inventoryMovement.findFirst({
      where: { orderId, type: InventoryMovementType.ADJUST },
    })
    expect(adjust?.fromBucket).toBe('DISPONIBLE')
    expect(adjust?.toBucket).toBe('ENGAGE')

    // Restaurer la règle par défaut.
    const back = await call('PATCH', `/inventory/stock-rules/${reserve.id}`, {
      triggerStatus: 'CONFIRMED',
      action: 'RESERVE',
    })
    expect(back.status).toBe(200)
  })

  it('personnalisé avec annulation préalable : l’engagé est d’abord libéré', async () => {
    const list = await call('GET', '/inventory/stock-rules')
    const items = list.body.items as Array<{ id: string; action: string; triggerStatus: string }>
    const restock = items.find((r) => r.action === 'RESTOCK' && r.triggerStatus === 'CANCELLED')!
    const custom = await call('PATCH', `/inventory/stock-rules/${restock.id}`, {
      action: 'CUSTOM',
      fromBucket: 'ENGAGE',
      toBucket: 'DISPONIBLE',
      undoPrevious: true,
    })
    expect(custom.status).toBe(200)

    const variantId = await makeVariant(8)
    const orderId = await makeOrder(variantId, 2)
    await move(orderId, OrderStatus.CONFIRMED)
    expect((await levelOf(variantId)).reserved).toBe(2)

    await move(orderId, OrderStatus.CANCELLED)
    const level = await levelOf(variantId)
    // L’annulation préalable a libéré l’engagé ; le déplacement n’a plus rien à prendre.
    expect(level.reserved).toBe(0)
    expect(level.qualityControl).toBe(0)
    expect(level.onHand).toBe(8)
    const releases = await prisma.inventoryMovement.count({
      where: { orderId, type: InventoryMovementType.RELEASE },
    })
    expect(releases).toBeGreaterThan(0)

    const back = await call('PATCH', `/inventory/stock-rules/${restock.id}`, { action: 'RESTOCK' })
    expect(back.status).toBe(200)
  })

  it('ruleVersion : une commande en cours garde ses anciennes règles', async () => {
    const variantId = await makeVariant(10)
    const inFlight = await makeOrder(variantId, 2)
    await shipOut(inFlight)
    expect((await levelOf(variantId)).onHand).toBe(8)

    // Changement de règles APRÈS l’expédition : remise immédiate à l’échec.
    const list = await call('GET', '/inventory/stock-rules')
    const items = list.body.items as Array<{ id: string; triggerStatus: string }>
    const failedRule = items.find((r) => r.triggerStatus === 'DELIVERY_FAILED')!
    const changed = await call('PATCH', `/inventory/stock-rules/${failedRule.id}`, {
      action: 'RESTOCK',
    })
    expect(changed.status).toBe(200)

    // L’ancienne commande suit toujours « Ne rien faire » à l’échec.
    await move(inFlight, OrderStatus.DELIVERY_FAILED)
    expect((await levelOf(variantId)).onHand).toBe(8)

    // Une nouvelle commande, elle, est remise en stock dès l’échec.
    const fresh = await makeOrder(variantId, 1)
    await shipOut(fresh)
    expect((await levelOf(variantId)).onHand).toBe(7)
    await move(fresh, OrderStatus.DELIVERY_FAILED)
    expect((await levelOf(variantId)).onHand).toBe(8)

    const back = await call('PATCH', `/inventory/stock-rules/${failedRule.id}`, { action: 'NONE' })
    expect(back.status).toBe(200)
  })

  it('mode Boutique (miroir type Shipper) : aucun mouvement local', async () => {
    const whB = await prisma.warehouse.create({
      data: { tenantId: tenantBId, name: 'Miroir', isDefault: true, priority: 1, stockLocked: true },
    })
    const conn = await prisma.appConnection.create({
      data: {
        tenantId: tenantBId,
        provider: 'shopify',
        name: 'Boutique miroir',
        externalAccountId: `miroir-${stamp}`,
        credentialsEnc: 'x',
      },
    })
    await prisma.tenantInventorySettings.create({
      data: {
        tenantId: tenantBId,
        stockSourceMode: StockSourceMode.CHANNEL,
        masterConnectionId: conn.id,
      },
    })
    const variantId = await makeVariant(10, tenantBId, whB.id)
    const orderId = await makeOrder(variantId, 2, tenantBId)
    await transitions.transition(orderId, OrderStatus.CONFIRMED, {
      tenantId: tenantBId,
      actorUserId: userId,
      source: 'shipping',
    })
    const moves = await prisma.inventoryMovement.count({ where: { orderId } })
    expect(moves).toBe(0)
    // Tenant B also has the seeded default warehouse: read the mirror's level, not an arbitrary row.
    const level = await prisma.inventoryLevel.findFirstOrThrow({ where: { variantId, warehouseId: whB.id } })
    expect(level.onHand).toBe(10)
    expect(level.reserved).toBe(0)
    const allLevels = await prisma.inventoryLevel.findMany({ where: { variantId } })
    expect(allLevels.reduce((sum, l) => sum + l.reserved, 0)).toBe(0)

    // Et le déplacement manuel de compartiment refuse l’entrepôt verrouillé.
    const denied = await call(
      'POST',
      '/inventory/levels/bucket-move',
      { variantId, warehouseId: whB.id, fromBucket: 'QC', toBucket: 'DISPONIBLE', qty: 1 },
      tokenB,
    )
    expect(denied.status).toBe(403)
  })

  it('création de commande : étape de départ et frais par défaut', async () => {
    const stage = await call('POST', '/workflow/stages', {
      name: 'À appeler en premier',
      color: '#f97316',
      globalStatus: 'PENDING',
    })
    expect(stage.status).toBe(201)
    const stageId = (stage.body as { id: string }).id

    const patched = await call('PATCH', '/inventory/settings', {
      manualOrderStageId: stageId,
      manualOrderShippingFee: 7,
    })
    expect(patched.status).toBe(200)

    const created = await call('POST', '/orders', {
      customerName: 'Nouvelle Cliente',
      customerPhone: '+21622100188',
      shippingGov: 'Tunis',
      total: 40,
      lines: [{ title: 'Article libre', quantity: 1, unitPrice: 40 }],
    })
    expect(created.status).toBe(201)
    const orderId = (created.body as { id: string }).id
    const row = await prisma.order.findUniqueOrThrow({
      where: { id: orderId },
      select: { stageId: true, shippingFee: true },
    })
    expect(row.stageId).toBe(stageId)
    expect(Number(row.shippingFee)).toBe(7)

    // Sans gouvernorat : pas de frais par défaut tant que l’adresse n’est pas complétée.
    const noGov = await call('POST', '/orders', {
      customerName: 'Sans Gouvernorat',
      customerPhone: '+21622100189',
      total: 40,
      lines: [{ title: 'Article libre', quantity: 1, unitPrice: 40 }],
    })
    expect(noGov.status).toBe(201)
    const noGovRow = await prisma.order.findUniqueOrThrow({
      where: { id: (noGov.body as { id: string }).id },
      select: { shippingFee: true },
    })
    expect(Number(noGovRow.shippingFee)).toBe(0)

    await call('PATCH', '/inventory/settings', {
      manualOrderStageId: null,
      manualOrderShippingFee: 0,
    })
  })

  it('contrôle retour puis Retournée : la décision QC fait foi, stock compté une fois', async () => {
    const variantId = await makeVariant(10)
    const orderId = await makeOrder(variantId, 2)
    await shipOut(orderId)
    await move(orderId, OrderStatus.DELIVERY_FAILED)
    await move(orderId, OrderStatus.RETURN_IN_TRANSIT)
    await move(orderId, OrderStatus.RETURN_QC)
    let level = await levelOf(variantId)
    expect(level.onHand).toBe(10)
    expect(level.qualityControl).toBe(2)

    // Décisions QC : 1 remis en vente, 1 endommagé.
    const sell = await call('POST', '/inventory/levels/bucket-move', {
      variantId, warehouseId, fromBucket: 'QC', toBucket: 'DISPONIBLE', qty: 1,
    })
    expect(sell.status).toBe(201)
    const dmg = await call('POST', '/inventory/levels/bucket-move', {
      variantId, warehouseId, fromBucket: 'QC', toBucket: 'ENDOMMAGE', qty: 1,
    })
    expect(dmg.status).toBe(201)
    level = await levelOf(variantId)
    expect(level.qualityControl).toBe(0)
    expect(level.damaged).toBe(1)
    expect(level.onHand).toBe(10)

    const movesBefore = await prisma.inventoryMovement.count({ where: { orderId } })
    const backBefore = await prisma.inventoryMovement.count({
      where: {
        orderId,
        type: { in: [InventoryMovementType.RETURN_IN, InventoryMovementType.DAMAGED] },
      },
    })

    // La commande se clôt « Retournée » : aucun second mouvement de stock,
    // la décision QC (1 vendable, 1 endommagé) reste la vérité finale.
    await move(orderId, OrderStatus.RETURNED)
    level = await levelOf(variantId)
    expect(level.onHand).toBe(10)
    expect(level.reserved).toBe(0)
    expect(level.qualityControl).toBe(0)
    expect(level.damaged).toBe(1)
    // Disponible = 10 − 0 − 0 QC − 1 endommagé = 9 (pas 10 : l’endommagé
    // n’a pas été « remis en vente » par la clôture).
    expect(level.onHand - level.reserved - level.qualityControl - level.damaged).toBe(9)
    expect(await prisma.inventoryMovement.count({ where: { orderId } })).toBe(movesBefore)
    expect(
      await prisma.inventoryMovement.count({
        where: {
          orderId,
          type: { in: [InventoryMovementType.RETURN_IN, InventoryMovementType.DAMAGED] },
        },
      }),
    ).toBe(backBefore)
  })

  it('Retournée sans décision QC : le stock reste en contrôle qualité', async () => {
    const variantId = await makeVariant(6)
    const orderId = await makeOrder(variantId, 2)
    await shipOut(orderId)
    await move(orderId, OrderStatus.DELIVERY_FAILED)
    await move(orderId, OrderStatus.RETURN_IN_TRANSIT)
    await move(orderId, OrderStatus.RETURN_QC)
    let level = await levelOf(variantId)
    expect(level.qualityControl).toBe(2)
    expect(level.onHand).toBe(6)

    // Clôture sans décision : rien ne doit rentrer en Disponible tout seul.
    await move(orderId, OrderStatus.RETURNED)
    level = await levelOf(variantId)
    expect(level.onHand).toBe(6)
    expect(level.qualityControl).toBe(2)
    expect(level.damaged).toBe(0)
    expect(level.onHand - level.reserved - level.qualityControl - level.damaged).toBe(4)
  })

  it('changement d’entrepôt : la réserve suit la commande, statut non éligible refusé', async () => {
    const variantId = await makeVariant(5)
    const wh2 = await prisma.warehouse.create({
      data: { tenantId, name: `Secondaire ${stamp}`, priority: 9 },
    })
    await app.get(WmsLocationService).seedWarehouse(tenantId, wh2.id, prisma as never)
    const loc2 = await prisma.warehouseLocation.findUniqueOrThrow({
      where: { warehouseId_code: { warehouseId: wh2.id, code: 'STOCK-GENERAL' } },
    })
    await prisma.inventoryLevel.create({
      data: { variantId, warehouseId: wh2.id, locationId: loc2.id, onHand: 4 },
    })
    await prisma.stockLayer.create({
      data: {
        tenantId,
        variantId,
        warehouseId: wh2.id,
        locationId: loc2.id,
        receivedAt: new Date(),
        sourceType: 'MIGRATION',
        qtyReceived: 4,
        qtyRemaining: 4,
      },
    })

    const pendingId = await makeOrder(variantId, 1)
    await expect(
      stock.changeOrderWarehouse({ tenantId, orderId: pendingId, warehouseId: wh2.id }),
    ).rejects.toThrow()

    const orderId = await makeOrder(variantId, 2)
    await move(orderId, OrderStatus.CONFIRMED)
    const confirmed = await prisma.order.findUniqueOrThrow({ where: { id: orderId } })
    expect(confirmed.warehouseId).toBe(warehouseId)

    const res = await stock.changeOrderWarehouse({
      tenantId,
      orderId,
      warehouseId: wh2.id,
      actorUserId: userId,
    })
    expect(res).toEqual({ ok: true, warehouseId: wh2.id })
    const [lvl1, lvl2, after] = await Promise.all([
      prisma.inventoryLevel.findFirstOrThrow({ where: { variantId, warehouseId } }),
      prisma.inventoryLevel.findFirstOrThrow({ where: { variantId, warehouseId: wh2.id } }),
      prisma.order.findUniqueOrThrow({ where: { id: orderId } }),
    ])
    expect(lvl1.reserved).toBe(0)
    expect(lvl2.reserved).toBe(2)
    expect(after.warehouseId).toBe(wh2.id)

    // Same target again is a no-op.
    await expect(
      stock.changeOrderWarehouse({ tenantId, orderId, warehouseId: wh2.id }),
    ).resolves.toEqual({ ok: true, warehouseId: wh2.id })
  })

  it('après tous les mouvements : couches FIFO = onHand par emplacement', async () => {
    const drifts = await prisma.$queryRaw<
      Array<{ variantId: string; locationId: string; onHand: number; layerSum: number }>
    >`
      SELECT il."variantId", il."locationId", il."onHand",
             COALESCE(SUM(sl."qtyRemaining"), 0)::int AS "layerSum"
      FROM "InventoryLevel" il
      JOIN "Warehouse" w ON w.id = il."warehouseId"
      LEFT JOIN "StockLayer" sl
        ON sl."variantId" = il."variantId" AND sl."locationId" = il."locationId"
      WHERE w."tenantId" IN (${tenantId}, ${tenantBId})
      GROUP BY il."variantId", il."locationId", il."onHand"
      HAVING il."onHand" <> COALESCE(SUM(sl."qtyRemaining"), 0)
         AND il."onHand" > 0
      LIMIT 10
    `
    expect(drifts).toEqual([])
  })
})
