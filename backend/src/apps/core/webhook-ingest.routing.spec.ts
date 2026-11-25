import { UnauthorizedException } from '@nestjs/common'
import { createHmac } from 'crypto'

import { OAUTH_STATE_SECRET, ShopifyAdapter } from '../providers/shopify/shopify.adapter'
import { WebhookIngestController } from './webhook-ingest.controller'
import {
  expectedWebhookCallbackUrl,
  shopDomainMatchesConnection,
  usesConnectionWebhookRoute,
} from './webhook-routing'

const SECRETS: Record<string, string> = { 'enc-a': 'secret-store-a', 'enc-b': 'secret-store-b' }

function connection(id: string, shop: string, enc: string, settings: unknown = null) {
  return {
    id,
    tenantId: 't1',
    provider: 'shopify',
    externalAccountId: shop,
    credentialsEnc: enc,
    status: 'CONNECTED',
    settings,
  }
}

const A = connection('conn-a', 'store-a.myshopify.com', 'enc-a', { webhookRouting: 'connection' })
const B = connection('conn-b', 'store-b.myshopify.com', 'enc-b')

function sign(body: Buffer, secret: string) {
  return createHmac('sha256', secret).update(body).digest('base64')
}

function build() {
  const crypto = { decryptJson: (enc: string) => ({ clientSecret: SECRETS[enc] }) }
  const connections = {
    findByProviderAccount: async (_p: string, shop: string) => [A, B].find((c) => c.externalAccountId === shop) ?? null,
  }
  const adapter = new ShopifyAdapter(
    connections as never,
    crypto as never,
    { get: (k: string) => (k === OAUTH_STATE_SECRET ? 'k' : k === 'PUBLIC_API_URL' ? 'https://api.example.com' : undefined) } as never,
  )
  const receipts: Array<{ connectionId: string }> = []
  const prisma = {
    appConnection: {
      findUnique: async ({ where }: { where: { id: string } }) => [A, B].find((c) => c.id === where.id) ?? null,
      update: async () => ({}),
    },
    webhookReceipt: {
      create: async ({ data }: { data: { connectionId: string } }) => {
        receipts.push(data)
        return { id: `r${receipts.length}` }
      },
    },
  }
  const kicked: string[] = []
  const controller = new WebhookIngestController(
    { tryGet: () => adapter } as never,
    prisma as never,
    { enqueueKick: (id: string) => kicked.push(id) } as never,
  )
  return { controller, receipts, kicked, adapter }
}

function req(body: object, secret: string, shop?: string) {
  const raw = Buffer.from(JSON.stringify(body))
  return {
    rawBody: raw,
    body,
    headers: {
      'x-shopify-hmac-sha256': sign(raw, secret),
      'x-shopify-webhook-id': `evt-${Math.random()}`,
      'x-shopify-topic': 'products/update',
      ...(shop ? { 'x-shopify-shop-domain': shop } : {}),
    },
  } as never
}

describe('per-connection Shopify webhook routing', () => {
  it('builds the shared URL by default and the dedicated URL once migrated', () => {
    expect(expectedWebhookCallbackUrl('https://api.x/', 'shopify', B)).toBe('https://api.x/webhooks/shopify')
    expect(expectedWebhookCallbackUrl('https://api.x', 'shopify', A)).toBe('https://api.x/webhooks/shopify/conn-a')
    expect(usesConnectionWebhookRoute(null)).toBe(false)
    expect(shopDomainMatchesConnection('', 'a.myshopify.com')).toBe(true)
    expect(shopDomainMatchesConnection('HTTPS://A.myshopify.com/', 'a.myshopify.com')).toBe(true)
    expect(shopDomainMatchesConnection('b.myshopify.com', 'a.myshopify.com')).toBe(false)
  })

  it('accepts a webhook signed with the connection\'s own secret', async () => {
    const { controller, receipts } = build()
    const res = await controller.ingestWithConnection('shopify', 'conn-a', req({ id: 1 }, SECRETS['enc-a'], A.externalAccountId))
    expect(res).toEqual({ ok: true })
    expect(receipts.map((r) => r.connectionId)).toEqual(['conn-a'])
  })

  it('rejects a webhook signed with another connection\'s secret', async () => {
    const { controller, receipts } = build()
    await expect(
      controller.ingestWithConnection('shopify', 'conn-a', req({ id: 2 }, SECRETS['enc-b'], A.externalAccountId)),
    ).rejects.toBeInstanceOf(UnauthorizedException)
    expect(receipts).toHaveLength(0)
  })

  it('rejects a mismatching shop-domain header on the dedicated route, even with a valid signature', async () => {
    const { controller, receipts } = build()
    await expect(
      controller.ingestWithConnection('shopify', 'conn-a', req({ id: 3 }, SECRETS['enc-a'], B.externalAccountId)),
    ).rejects.toBeInstanceOf(UnauthorizedException)
    expect(receipts).toHaveLength(0)
  })

  it('legacy shared route resolves by shop domain and still checks only that connection\'s secret', async () => {
    const { controller, receipts } = build()
    await controller.ingestProvider('shopify', req({ id: 4 }, SECRETS['enc-b'], B.externalAccountId))
    expect(receipts.map((r) => r.connectionId)).toEqual(['conn-b'])
    await expect(
      controller.ingestProvider('shopify', req({ id: 5 }, SECRETS['enc-a'], B.externalAccountId)),
    ).rejects.toBeInstanceOf(UnauthorizedException)
    expect(receipts).toHaveLength(1)
  })

  it('health reports missing scopes (incl. write_inventory), routing and API version', async () => {
    const { adapter } = build()
    const row = {
      ...A,
      settings: { webhookRouting: 'connection', grantedScopes: ['read_orders', 'write_orders'] },
      lastRegisteredCallbackUrl: 'https://api.example.com/webhooks/shopify',
      lastWebhookAt: null,
      lastBootResyncError: null,
      lastSyncAt: new Date('2026-11-01T00:00:00Z'),
      lastReconciledAt: null,
      lastError: null,
      lastReconcileError: null,
    }
    const health = await adapter.health(row as never)
    expect(health.scopes.writeInventory).toBe(false)
    expect(health.scopes.missing).toEqual(expect.arrayContaining(['write_inventory', 'read_products']))
    expect(health.scopes.ok).toBe(false)
    expect(health.webhooks.routing).toBe('connection')
    expect(health.webhooks.expectedCallbackUrl).toBe('https://api.example.com/webhooks/shopify/conn-a')
    expect(health.webhooks.registeredOk).toBe(false)
    expect(health.sync.lastSyncAt).toBe('2026-11-01T00:00:00.000Z')
    expect(adapter.apiVersionStatus(new Date('2027-08-01T00:00:00Z'))).toEqual({
      version: '2026-10',
      supportedUntil: '2027-10-01',
      daysLeft: 61,
      state: 'soon',
    })
    expect(adapter.apiVersionStatus(new Date('2027-11-01T00:00:00Z')).state).toBe('expired')
  })
})
