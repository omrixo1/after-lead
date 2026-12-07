process.env.E2E_SKIP_WEBHOOK_BOOT = '1'

import { INestApplication, UnauthorizedException } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { PrismaClient } from '@prisma/client'
import { createHmac } from 'crypto'

import { AppModule } from '../../app.module'
import { TurnstileService } from '../../auth/turnstile.service'
import type { RequestWithRawBody } from '../../common/raw-body'
import { SalesChannelsService } from '../../sales-channels/sales-channels.service'
import { seedTenantDefaults } from '../../tenant/tenant-seed'
import { ConnectionsService } from './connections.service'
import { CredentialsCryptoService } from './credentials-crypto'
import { GdprWebhooksController } from './gdpr-webhooks.controller'
import { WebhookIngestController } from './webhook-ingest.controller'

jest.setTimeout(180_000)

const prisma = new PrismaClient()
const stamp = `${Date.now()}`
const SHARED_PHONE = '+21698765432'

type Store = { key: 'a' | 'b'; id: string; shop: string; secret: string }

/**
 * Two Shopify stores in ONE workspace, each with its own custom app (own client secret, token,
 * webhook secret and /webhooks/shopify/:connectionId URL). Nothing is shared between them.
 */
describe('Two Shopify stores (one custom app each) in one workspace', () => {
  let app: INestApplication
  let ingest: WebhookIngestController
  let gdpr: GdprWebhooksController
  let crypto: CredentialsCryptoService
  let tenantId = ''
  const stores: Record<'a' | 'b', Store> = {
    a: { key: 'a', id: '', shop: `ms-a-${stamp}.myshopify.com`, secret: `whsec-a-${stamp}` },
    b: { key: 'b', id: '', shop: `ms-b-${stamp}.myshopify.com`, secret: `whsec-b-${stamp}` },
  }
  let seq = 0

  function signed(shop: string, secret: string, topic: string, payload: unknown): RequestWithRawBody {
    const raw = Buffer.from(JSON.stringify(payload))
    seq += 1
    return {
      rawBody: raw,
      body: payload,
      headers: {
        'x-shopify-topic': topic,
        'x-shopify-shop-domain': shop,
        'x-shopify-webhook-id': `ms-${stamp}-${seq}`,
        'x-shopify-hmac-sha256': createHmac('sha256', secret).update(raw).digest('base64'),
      },
    } as unknown as RequestWithRawBody
  }

  function send(target: Store, secret: string, topic: string, payload: unknown) {
    return ingest.ingestWithConnection('shopify', target.id, signed(target.shop, secret, topic, payload))
  }

  async function processed(connectionId: string) {
    for (let i = 0; i < 100; i += 1) {
      const open = await prisma.webhookReceipt.count({
        where: { connectionId, status: { in: ['PENDING', 'PROCESSING'] } },
      })
      if (open === 0) return
      await new Promise((r) => setTimeout(r, 50))
    }
    throw new Error(`receipts still open for ${connectionId}`)
  }

  const orderPayload = (id: string, phone = SHARED_PHONE) => ({
    id,
    name: `#MS${id.slice(-4)}`,
    created_at: new Date().toISOString(),
    currency: 'TND',
    email: null,
    financial_status: 'pending',
    gateway: 'Cash on Delivery (COD)',
    payment_gateway_names: ['Cash on Delivery (COD)'],
    total_line_items_price: '40.00',
    total_discounts: '0.00',
    subtotal_price: '40.00',
    total_shipping_price_set: { shop_money: { amount: '7.00', currency_code: 'TND' } },
    shipping_lines: [{ title: 'Livraison', price: '7.00' }],
    total_price: '47.00',
    shipping_address: {
      first_name: 'Client',
      last_name: 'Test',
      phone,
      address1: 'Rue du Lac',
      city: 'La Marsa',
      province: 'Tunis',
    },
    line_items: [
      { id: 1, product_id: 1, variant_id: 11, sku: `MS-${stamp}`, title: 'Produit', quantity: 1, price: '40.00', requires_shipping: true },
    ],
  })

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(TurnstileService)
      .useValue({ verifyTurnstileToken: async () => true })
      .compile()
    app = moduleRef.createNestApplication()
    await app.init()
    ingest = app.get(WebhookIngestController)
    gdpr = app.get(GdprWebhooksController)
    crypto = app.get(CredentialsCryptoService)
    const connections = app.get(ConnectionsService)

    tenantId = (await prisma.tenant.create({ data: { name: `MS ${stamp}`, slug: `ms-${stamp}` } })).id
    await seedTenantDefaults(prisma as never, tenantId)
    for (const store of Object.values(stores)) {
      const created = await connections.createPending({
        tenantId,
        provider: 'shopify',
        name: `Store ${store.key.toUpperCase()}`,
        externalAccountId: store.shop,
        credentials: {
          clientId: `client-${store.key}-${stamp}`,
          clientSecret: `client-secret-${store.key}-${stamp}`,
          accessToken: `shpat-${store.key}-${stamp}`,
          webhookSecret: store.secret,
          shop: store.shop,
          mode: 'oauth',
        },
        settings: { mode: 'oauth' },
        status: 'CONNECTED',
      })
      store.id = created.id
    }
  })

  afterAll(async () => {
    await prisma.orderStatusHistory.deleteMany({ where: { order: { tenantId } } })
    await prisma.order.deleteMany({ where: { tenantId } })
    await prisma.webhookReceipt.deleteMany({ where: { connection: { tenantId } } })
    await prisma.salesChannel.deleteMany({ where: { tenantId } })
    await prisma.appConnection.deleteMany({ where: { tenantId } })
    await prisma.connectionRequest.deleteMany({ where: { tenantId } })
    await prisma.user.deleteMany({ where: { email: `ms.${stamp}@example.com` } })
    await prisma.tenant.deleteMany({ where: { id: tenantId } }).catch(() => undefined)
    await prisma.$disconnect()
    await app.close()
  })

  it('each store keeps its own credentials (no global app or secret)', async () => {
    const rows = await prisma.appConnection.findMany({ where: { tenantId }, orderBy: { externalAccountId: 'asc' } })
    expect(rows).toHaveLength(2)
    const creds = rows.map((r) => crypto.decryptJson<{ webhookSecret: string; accessToken: string }>(r.credentialsEnc))
    expect(creds[0]!.webhookSecret).toBe(stores.a.secret)
    expect(creds[1]!.webhookSecret).toBe(stores.b.secret)
    expect(creds[0]!.accessToken).not.toBe(creds[1]!.accessToken)
  })

  it("a webhook is rejected with the other store's secret, on either route", async () => {
    await expect(send(stores.a, stores.b.secret, 'orders/create', orderPayload(`7${stamp}01`))).rejects.toBeInstanceOf(
      UnauthorizedException,
    )
    await expect(send(stores.b, stores.a.secret, 'orders/create', orderPayload(`7${stamp}02`))).rejects.toBeInstanceOf(
      UnauthorizedException,
    )
    // Store B's shop domain on store A's URL is refused even with A's secret.
    const crossed = signed(stores.b.shop, stores.a.secret, 'orders/create', orderPayload(`7${stamp}03`))
    await expect(ingest.ingestWithConnection('shopify', stores.a.id, crossed)).rejects.toBeInstanceOf(
      UnauthorizedException,
    )
    expect(await prisma.webhookReceipt.count({ where: { connection: { tenantId } } })).toBe(0)
  })

  it('each store is accepted with its own secret and its orders land on its own Boutique', async () => {
    expect(await send(stores.a, stores.a.secret, 'orders/create', orderPayload(`7${stamp}11`))).toMatchObject({ ok: true })
    expect(await send(stores.b, stores.b.secret, 'orders/create', orderPayload(`7${stamp}12`))).toMatchObject({ ok: true })
    await processed(stores.a.id)
    await processed(stores.b.id)

    const channelA = await prisma.salesChannel.findUniqueOrThrow({ where: { connectionId: stores.a.id } })
    const channelB = await prisma.salesChannel.findUniqueOrThrow({ where: { connectionId: stores.b.id } })
    expect(channelA.boutiqueId).not.toBe(channelB.boutiqueId)
    const boutiques = await prisma.boutique.findMany({ where: { id: { in: [channelA.boutiqueId, channelB.boutiqueId] } } })
    expect(boutiques.map((b) => b.tenantId)).toEqual([tenantId, tenantId])

    const orderA = await prisma.order.findFirstOrThrow({ where: { tenantId, externalId: `7${stamp}11` } })
    const orderB = await prisma.order.findFirstOrThrow({ where: { tenantId, externalId: `7${stamp}12` } })
    expect(orderA).toMatchObject({ connectionId: stores.a.id, boutiqueId: channelA.boutiqueId, salesChannelId: channelA.id })
    expect(orderB).toMatchObject({ connectionId: stores.b.id, boutiqueId: channelB.boutiqueId, salesChannelId: channelB.id })
  })

  it('customers/redact on store A only touches store A orders (same customer phone on B)', async () => {
    const payload = { shop_domain: stores.a.shop, customer: { phone: SHARED_PHONE } }
    const raw = Buffer.from(JSON.stringify(payload))
    const wrong = {
      rawBody: raw,
      body: payload,
      headers: {
        'x-shopify-shop-domain': stores.a.shop,
        'x-shopify-hmac-sha256': createHmac('sha256', stores.b.secret).update(raw).digest('base64'),
      },
    } as unknown as RequestWithRawBody
    await expect(gdpr.customersRedact(wrong)).rejects.toBeInstanceOf(UnauthorizedException)

    await gdpr.customersRedact(signed(stores.a.shop, stores.a.secret, 'customers/redact', payload))
    const orderA = await prisma.order.findFirstOrThrow({ where: { tenantId, externalId: `7${stamp}11` } })
    const orderB = await prisma.order.findFirstOrThrow({ where: { tenantId, externalId: `7${stamp}12` } })
    expect(orderA.customerPhone).not.toContain('98765432')
    expect(orderB.customerPhone).toContain('98765432')
    expect(orderB.shippingAddress).toBe('Rue du Lac')
  })

  it('a requested store shows as pending in the store menu until it is connected', async () => {
    const salesChannels = app.get(SalesChannelsService)
    const requestedById = (
      await prisma.user.create({ data: { email: `ms.${stamp}@example.com`, passwordHash: 'x', tenantId } })
    ).id
    const pendingShop = `ms-c-${stamp}.myshopify.com`
    await prisma.connectionRequest.createMany({
      data: [
        { tenantId, provider: 'shopify', externalAccountId: pendingShop, status: 'IN_PROGRESS', requestedById },
        { tenantId, provider: 'shopify', externalAccountId: stores.b.shop, status: 'REQUESTED', requestedById },
      ],
    })
    const options = await salesChannels.listOptions(tenantId)
    expect(options.pendingStores).toEqual([
      expect.objectContaining({ shopDomain: pendingShop, status: 'IN_PROGRESS' }),
    ])
    expect(options.boutiques.map((b) => b.shopDomain).filter(Boolean).sort()).toEqual(
      [stores.a.shop, stores.b.shop].sort(),
    )
    const restricted = await salesChannels.listOptions(tenantId, { boutiqueIds: [options.boutiques[0]!.id] })
    expect(restricted.pendingStores).toEqual([])
    await prisma.connectionRequest.deleteMany({ where: { tenantId } })
  })

  it('app/uninstalled on store A disconnects only store A; store B keeps working', async () => {
    await send(stores.a, stores.a.secret, 'app/uninstalled', { id: 1, domain: stores.a.shop })
    await processed(stores.a.id)

    const a = await prisma.appConnection.findUniqueOrThrow({ where: { id: stores.a.id } })
    const b = await prisma.appConnection.findUniqueOrThrow({ where: { id: stores.b.id } })
    expect(a.status).toBe('DISCONNECTED')
    expect(crypto.decryptJson<{ accessToken?: string }>(a.credentialsEnc).accessToken).toBeFalsy()
    expect(b.status).toBe('CONNECTED')
    const credsB = crypto.decryptJson<{ accessToken?: string; webhookSecret?: string }>(b.credentialsEnc)
    expect(credsB.accessToken).toBe(`shpat-b-${stamp}`)
    expect(credsB.webhookSecret).toBe(stores.b.secret)

    expect(await send(stores.a, stores.a.secret, 'orders/create', orderPayload(`7${stamp}21`))).toEqual({
      ok: true,
      ignored: 'not_connected',
    })
    expect(await send(stores.b, stores.b.secret, 'orders/create', orderPayload(`7${stamp}22`))).toMatchObject({ ok: true })
    await processed(stores.b.id)
    expect(await prisma.order.count({ where: { tenantId, externalId: `7${stamp}21` } })).toBe(0)
    expect(await prisma.order.findFirstOrThrow({ where: { tenantId, externalId: `7${stamp}22` } })).toMatchObject({
      connectionId: stores.b.id,
    })
  })

  it('shop/redact on store A wipes only store A orders and receipts', async () => {
    await gdpr.shopRedact(signed(stores.a.shop, stores.a.secret, 'shop/redact', { shop_domain: stores.a.shop }))
    const orderA = await prisma.order.findFirstOrThrow({ where: { tenantId, externalId: `7${stamp}11` } })
    expect(orderA.lines).toEqual([])
    const ordersB = await prisma.order.findMany({ where: { tenantId, connectionId: stores.b.id } })
    expect(ordersB.length).toBe(2)
    for (const o of ordersB) {
      expect((o.lines as unknown[]).length).toBe(1)
      expect(o.shippingAddress).toBe('Rue du Lac')
    }
    const receiptsB = await prisma.webhookReceipt.findMany({ where: { connectionId: stores.b.id } })
    expect(receiptsB.every((r) => r.payload !== null)).toBe(true)
  })
})
