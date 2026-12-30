import { INestApplication, ValidationPipe } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import {
  AppConnectionStatus,
  MembershipRole,
  OrderStatus,
  PrismaClient,
  UserStatus,
  WmsPrepackAllocationStatus,
} from '@prisma/client'
import * as bcrypt from 'bcrypt'

import { AppModule } from '../app.module'
import { TurnstileService } from '../auth/turnstile.service'
import { PERMISSION_PRESETS } from '../team/permissions'

jest.setTimeout(120_000)

const prisma = new PrismaClient()
const stamp = `${Date.now()}`
const password = 'CancelOut!2026Aa'
const email = `cxl.agent.${stamp}@example.com`

describe('Confirmation cancel outcome (confirmation_agent, PARCEL_ONLY)', () => {
  let app: INestApplication
  let base = ''
  let tenantId = ''
  let token = ''
  let warehouseId = ''
  let variantId = ''
  let templateId = ''
  let connectionId = ''
  const orderIds: string[] = []

  async function call(method: string, path: string, body?: unknown) {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${token}`,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const text = await response.text()
    return { status: response.status, body: text ? (JSON.parse(text) as Record<string, unknown>) : {} }
  }

  async function login() {
    const response = await fetch(`${base}/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, password, cfTurnstileToken: 'test' }),
    })
    const json = (await response.json()) as { access_token?: string }
    expect(response.status).toBeLessThan(400)
    return String(json.access_token)
  }

  async function seedOrder(opts: {
    tag: string
    phone: string
    source?: string
    isLead?: boolean
    lines?: unknown[]
    connection?: boolean
  }) {
    const n = orderIds.length
    const row = await prisma.order.create({
      data: {
        tenantId,
        warehouseId,
        source: opts.source ?? 'manual',
        connectionId: opts.connection ? connectionId : null,
        externalId: `cxl-${stamp}-${opts.tag}-${n}`,
        externalNumber: opts.source === 'shopify' ? `#${1000 + n}` : `#M${n + 1}`,
        status: OrderStatus.PENDING,
        currency: 'TND',
        total: opts.isLead ? 0 : 50,
        shippingFee: 7,
        isCod: true,
        isLead: opts.isLead === true,
        customerName: 'Client Cancel',
        customerPhone: opts.phone,
        shippingCity: 'La Marsa',
        shippingAddress: '1 rue test',
        shippingGov: 'Tunis',
        lines: (opts.lines ?? [
          {
            title: 'Pack Duo',
            quantity: 1,
            unitPrice: 43,
            variantId,
            mappingStatus: 'MAPPED',
            lineType: 'PRODUCT',
          },
        ]) as object[],
      },
    })
    orderIds.push(row.id)
    return row
  }

  async function claim(orderId?: string) {
    await call('POST', '/confirmation/session/start')
    const q = orderId ? `?order=${encodeURIComponent(orderId)}` : ''
    const next = await call('GET', `/confirmation/next${q}`)
    expect(next.status).toBe(200)
    expect(next.body.order).toBeTruthy()
    return next.body.order as {
      id: string
      updatedAt?: string
      relatedOrders?: Array<{ id: string }>
    }
  }

  async function cancel(order: { id: string; updatedAt?: string }, orderIdsForOutcome?: string[]) {
    return call('POST', '/confirmation/outcome', {
      outcome: 'cancelled',
      reason: 'client_cancelled',
      orderIds: orderIdsForOutcome ?? [order.id],
      skipNext: false,
      clientMutationId: `cxl-${stamp}-${order.id}-${Date.now()}`,
      expectedUpdatedAt: order.updatedAt,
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

    tenantId = (await prisma.tenant.create({ data: { name: `CXL ${stamp}`, slug: `cxl-${stamp}` } })).id
    await prisma.tenantConfirmationSettings.create({
      data: { tenantId, workdayStart: '00:00', workdayEnd: '23:59' },
    })
    await prisma.tenantInventorySettings.create({
      data: { tenantId, reservationMode: 'PARCEL_ONLY', warehouseReleaseMode: 'MANUAL', wmsEnabled: true },
    })
    warehouseId = (
      await prisma.warehouse.create({
        data: { tenantId, name: 'Principal', code: `CXL-${stamp}`, isDefault: true },
      })
    ).id
    connectionId = (
      await prisma.appConnection.create({
        data: {
          tenantId,
          provider: 'shopify',
          name: 'Dolera-like',
          externalAccountId: `cxl-${stamp}.myshopify.com`,
          credentialsEnc: 'enc:{}',
          status: AppConnectionStatus.CONNECTED,
        },
      })
    ).id

    const product = await prisma.product.create({ data: { tenantId, title: 'Pack Duo' } })
    variantId = (
      await prisma.variant.create({
        data: { tenantId, productId: product.id, title: 'Default', sku: `CXL-${stamp}` },
      })
    ).id
    templateId = (
      await prisma.wmsPackTemplate.create({
        data: {
          tenantId,
          code: `PK-CXL-${stamp}`,
          name: 'Pack Duo',
          signature: `${variantId}:1`,
        },
      })
    ).id
    await prisma.wmsPrepackStock.create({
      data: { tenantId, warehouseId, templateId, qtyParcels: 5, qtyReserved: 0 },
    })

    const hash = await bcrypt.hash(password, 4)
    const user = await prisma.user.create({
      data: { email, passwordHash: hash, status: UserStatus.ACTIVE, tenantId, fullName: 'Agent CXL' },
    })
    await prisma.membership.create({ data: { userId: user.id, tenantId, role: MembershipRole.AGENT } })
    const team = await prisma.workTeam.create({
      data: {
        tenantId,
        name: 'Agent de confirmation',
        permissions: [...PERMISSION_PRESETS.confirmation_agent],
      },
    })
    await prisma.workTeamMember.create({ data: { teamId: team.id, userId: user.id } })
    token = await login()
  })

  afterAll(async () => {
    await prisma.wmsPrepackAllocation.deleteMany({ where: { tenantId } })
    await prisma.wmsPrepackStock.deleteMany({ where: { tenantId } })
    await prisma.wmsPackTemplate.deleteMany({ where: { tenantId } })
    await prisma.confirmationAttempt.deleteMany({ where: { tenantId } })
    await prisma.confirmationLock.deleteMany({ where: { tenantId } })
    await prisma.confirmationPhoneLock.deleteMany({ where: { tenantId } })
    await prisma.confirmationSession.deleteMany({ where: { tenantId } })
    await prisma.tenantConfirmationSettings.deleteMany({ where: { tenantId } })
    await prisma.tenantInventorySettings.deleteMany({ where: { tenantId } })
    await prisma.orderStatusHistory.deleteMany({ where: { order: { tenantId } } })
    await prisma.order.deleteMany({ where: { tenantId } })
    await prisma.variant.deleteMany({ where: { tenantId } })
    await prisma.product.deleteMany({ where: { tenantId } })
    await prisma.appConnection.deleteMany({ where: { tenantId } })
    await prisma.warehouse.deleteMany({ where: { tenantId } })
    await prisma.workTeamMember.deleteMany({ where: { team: { tenantId } } })
    await prisma.workTeam.deleteMany({ where: { tenantId } })
    const users = await prisma.user.findMany({ where: { tenantId }, select: { id: true } })
    const ids = users.map((u) => u.id)
    await prisma.authSession.deleteMany({ where: { userId: { in: ids } } })
    await prisma.membership.deleteMany({ where: { tenantId } })
    await prisma.user.deleteMany({ where: { id: { in: ids } } })
    await prisma.tenant.deleteMany({ where: { id: tenantId } })
    await app.close()
    await prisma.$disconnect()
  })

  beforeEach(async () => {
    await prisma.confirmationLock.deleteMany({ where: { tenantId } })
    await prisma.confirmationPhoneLock.deleteMany({ where: { tenantId } })
    await prisma.confirmationSession.deleteMany({ where: { tenantId } })
    await prisma.confirmationAttempt.deleteMany({ where: { tenantId } })
    if (orderIds.length) {
      await prisma.wmsPrepackAllocation.deleteMany({ where: { orderId: { in: orderIds } } })
      await prisma.order.updateMany({
        where: { id: { in: orderIds }, tenantId },
        data: { unreachableAt: new Date(), status: OrderStatus.CANCELLED, callbackAt: null },
      })
    }
    await prisma.wmsPrepackStock.updateMany({
      where: { tenantId, templateId },
      data: { qtyReserved: 0, qtyParcels: 5 },
    })
  })

  it('(a) cancels a plain Shopify order and returns the next card', async () => {
    const current = await seedOrder({
      tag: 'shopify',
      phone: `+21691${stamp.slice(-6)}`,
      source: 'shopify',
      connection: true,
    })
    await seedOrder({ tag: 'next-a', phone: `+21692${stamp.slice(-6)}` })
    const card = await claim(current.id)
    expect(card.id).toBe(current.id)
    const out = await cancel(card)
    expect({ status: out.status, message: out.body.message, code: out.body.messageCode }).toEqual({
      status: 201,
      message: undefined,
      code: undefined,
    })
    expect((await prisma.order.findUnique({ where: { id: current.id } }))?.status).toBe(OrderStatus.CANCELLED)
    expect((out.body.order as { id?: string } | null)?.id).toBeTruthy()
    expect((out.body.order as { id?: string } | null)?.id).not.toBe(current.id)
  })

  it('(b) cancels a lead order with no lines and returns the next card', async () => {
    const current = await seedOrder({
      tag: 'lead',
      phone: `+21693${stamp.slice(-6)}`,
      isLead: true,
      lines: [],
    })
    await seedOrder({ tag: 'next-b', phone: `+21694${stamp.slice(-6)}` })
    const card = await claim(current.id)
    expect(card.id).toBe(current.id)
    const out = await cancel(card)
    expect({ status: out.status, message: out.body.message, code: out.body.messageCode }).toEqual({
      status: 201,
      message: undefined,
      code: undefined,
    })
    expect((await prisma.order.findUnique({ where: { id: current.id } }))?.status).toBe(OrderStatus.CANCELLED)
    expect((out.body.order as { id?: string } | null)?.id).toBeTruthy()
    expect((out.body.order as { id?: string } | null)?.id).not.toBe(current.id)
  })

  it('(c) apply-all skips a sibling lead with no lock and a sibling already cancelled', async () => {
    const phone = `+21695${stamp.slice(-6)}`
    const current = await seedOrder({
      tag: 'apply-cur',
      phone,
      source: 'shopify',
      connection: true,
    })
    const lead = await seedOrder({ tag: 'apply-lead', phone, isLead: true, lines: [] })
    const gone = await seedOrder({ tag: 'apply-gone', phone })
    await seedOrder({ tag: 'next-c', phone: `+21696${stamp.slice(-6)}` })
    const card = await claim(current.id)
    expect(card.id).toBe(current.id)

    await prisma.confirmationLock.deleteMany({ where: { orderId: lead.id, tenantId } })
    await prisma.order.update({
      where: { id: gone.id },
      data: { status: OrderStatus.CANCELLED },
    })
    await prisma.confirmationLock.deleteMany({ where: { orderId: gone.id, tenantId } })

    const out = await cancel(card, [current.id, lead.id, gone.id])
    expect({ status: out.status, message: out.body.message, code: out.body.messageCode }).toEqual({
      status: 201,
      message: undefined,
      code: undefined,
    })
    expect((await prisma.order.findUnique({ where: { id: current.id } }))?.status).toBe(OrderStatus.CANCELLED)
    expect((await prisma.order.findUnique({ where: { id: lead.id } }))?.status).toBe(OrderStatus.CANCELLED)
    expect((await prisma.order.findUnique({ where: { id: gone.id } }))?.status).toBe(OrderStatus.CANCELLED)
    expect((out.body.order as { id?: string } | null)?.id).toBeTruthy()
    expect((out.body.order as { id?: string } | null)?.id).not.toBe(current.id)
  })

  it('(d) cancels an order with a reserved ready bag and releases the bag', async () => {
    const current = await seedOrder({
      tag: 'bag',
      phone: `+21697${stamp.slice(-6)}`,
      source: 'shopify',
      connection: true,
    })
    await prisma.wmsPrepackStock.update({
      where: { warehouseId_templateId: { warehouseId, templateId } },
      data: { qtyReserved: 1 },
    })
    await prisma.wmsPrepackAllocation.create({
      data: { tenantId, orderId: current.id, warehouseId, templateId },
    })
    await seedOrder({ tag: 'next-d', phone: `+21698${stamp.slice(-6)}` })
    const card = await claim(current.id)
    const out = await cancel(card)
    expect({ status: out.status, message: out.body.message, code: out.body.messageCode }).toEqual({
      status: 201,
      message: undefined,
      code: undefined,
    })
    expect((await prisma.order.findUnique({ where: { id: current.id } }))?.status).toBe(OrderStatus.CANCELLED)
    const alloc = await prisma.wmsPrepackAllocation.findFirst({ where: { orderId: current.id } })
    expect(alloc?.status).toBe(WmsPrepackAllocationStatus.RELEASED)
    const stock = await prisma.wmsPrepackStock.findUnique({
      where: { warehouseId_templateId: { warehouseId, templateId } },
    })
    expect(stock?.qtyReserved).toBe(0)
    expect((out.body.order as { id?: string } | null)?.id).not.toBe(current.id)
  })
})
