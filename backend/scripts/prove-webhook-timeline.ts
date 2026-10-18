/**
 * Crée une commande Shopify COD et affiche la ligne TIMELINE (cible < 3s shopify→emitted).
 */
import { config as loadDotenv } from 'dotenv'
import { resolve } from 'path'
import { readFileSync, existsSync } from 'fs'

loadDotenv({ path: resolve(__dirname, '../.env'), override: true })
process.env.E2E_SKIP_WEBHOOK_BOOT = '1'

import { NestFactory } from '@nestjs/core'
import { AppModule } from '../src/app.module'
import { AppRegistry } from '../src/apps/core/app-registry'
import { CredentialsCryptoService } from '../src/apps/core/credentials-crypto'
import { ShopifyAdapter } from '../src/apps/providers/shopify/shopify.adapter'
import { PrismaService } from '../src/prisma/prisma.service'

const TERM =
  process.env.NEST_TERMINAL_LOG ||
  '/Users/mac/.cursor/projects/Users-mac-Desktop-ERP/terminals/705002.txt'
const PHONE = '+21622100300'
const TAG = 'timeline-prove'

async function sleep(ms: number) {
  await new Promise((r) => setTimeout(r, ms))
}

async function gql<T>(
  shop: string,
  token: string,
  apiVersion: string,
  query: string,
  variables?: Record<string, unknown>,
): Promise<T> {
  const res = await fetch(`https://${shop}/admin/api/${apiVersion}/graphql.json`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Shopify-Access-Token': token,
    },
    body: JSON.stringify({ query, variables }),
  })
  const json = (await res.json()) as T & { errors?: Array<{ message?: string }> }
  if (!res.ok) throw new Error(`Shopify HTTP ${res.status}`)
  if (json.errors?.length) throw new Error(JSON.stringify(json.errors).slice(0, 800))
  return json
}

async function main() {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] })
  const prisma = app.get(PrismaService)
  const crypto = app.get(CredentialsCryptoService)
  const adapter = app.get(AppRegistry).get('shopify') as ShopifyAdapter

  const conn = await prisma.appConnection.findFirst({
    where: { provider: 'shopify', externalAccountId: 'afterlead-test.myshopify.com', status: 'CONNECTED' },
  })
  if (!conn) throw new Error('afterlead-test connection missing')

  const creds = crypto.decryptJson<{ accessToken?: string; shop?: string }>(conn.credentialsEnc)
  if (!creds.accessToken || !creds.shop) throw new Error('credentials missing')
  const apiVersion = adapter.apiVersion()

  const productsJson = await gql<{
    data?: {
      products?: {
        edges?: Array<{
          node?: { variants?: { edges?: Array<{ node?: { id?: string; price?: string } }> } }
        }>
      }
    }
  }>(
    creds.shop,
    creds.accessToken,
    apiVersion,
    `{ products(first: 5) { edges { node { variants(first: 1) { edges { node { id price } } } } } } }`,
  )
  const variant = productsJson.data?.products?.edges?.[0]?.node?.variants?.edges?.[0]?.node
  if (!variant?.id) throw new Error('no variant')
  const price = variant.price || '1.000'

  const logBefore = existsSync(TERM) ? readFileSync(TERM, 'utf8').length : 0
  const t0 = Date.now()

  const createJson = await gql<{
    data?: {
      orderCreate?: {
        order?: { id?: string; name?: string; legacyResourceId?: string } | null
        userErrors?: Array<{ message?: string }>
      }
    }
  }>(
    creds.shop,
    creds.accessToken,
    apiVersion,
    `mutation($order: OrderCreateOrderInput!) {
      orderCreate(order: $order) {
        userErrors { field message }
        order { id name legacyResourceId }
      }
    }`,
    {
      order: {
        currency: 'TND',
        financialStatus: 'PENDING',
        tags: [TAG],
        note: 'timeline-prove',
        lineItems: [{ variantId: variant.id, quantity: 1 }],
        shippingAddress: {
          firstName: 'Timeline',
          lastName: 'Prove',
          address1: 'Avenue Habib Bourguiba',
          city: 'Tunis',
          countryCode: 'TN',
          phone: PHONE,
        },
        billingAddress: {
          firstName: 'Timeline',
          lastName: 'Prove',
          address1: 'Avenue Habib Bourguiba',
          city: 'Tunis',
          countryCode: 'TN',
          phone: PHONE,
        },
        transactions: [
          {
            kind: 'SALE',
            status: 'PENDING',
            gateway: 'Cash on Delivery (COD)',
            amountSet: { shopMoney: { amount: price, currencyCode: 'TND' } },
          },
        ],
      },
    },
  )

  const created = createJson.data?.orderCreate?.order
  const errs = createJson.data?.orderCreate?.userErrors ?? []
  if (!created?.id || errs.length) {
    throw new Error(`orderCreate failed: ${JSON.stringify({ created, errs }).slice(0, 500)}`)
  }
  const legacyId = String(created.legacyResourceId || created.id.replace(/\D/g, ''))
  const name = created.name || ''
  console.log(`Shopify created ${name} ext=${legacyId} at t+${Date.now() - t0}ms`)

  let order: { id: string; createdAt: Date; createdAtExternal: Date | null; externalId: string | null } | null =
    null
  let timelineLine: string | null = null
  const deadline = Date.now() + 45_000
  while (Date.now() < deadline) {
    order = await prisma.order.findFirst({
      where: {
        connectionId: conn.id,
        OR: [{ externalId: legacyId }, { externalNumber: name }],
      },
      select: { id: true, createdAt: true, createdAtExternal: true, externalId: true },
    })
    if (existsSync(TERM)) {
      const chunk = readFileSync(TERM, 'utf8').slice(logBefore)
      const hit = chunk
        .split('\n')
        .filter((l) => l.includes('TIMELINE') && (l.includes(legacyId) || l.includes('orders/create')))
        .pop()
      if (hit) timelineLine = hit
    }
    if (order && timelineLine) break
    await sleep(500)
  }

  const lagS =
    order?.createdAtExternal != null
      ? (order.createdAt.getTime() - order.createdAtExternal.getTime()) / 1000
      : null
  const wallS = order ? (order.createdAt.getTime() - t0) / 1000 : null

  console.log('--- RESULT ---')
  console.log(
    JSON.stringify(
      {
        shopifyName: name,
        externalId: legacyId,
        orderId: order?.id ?? null,
        lag_s: lagS != null ? Number(lagS.toFixed(2)) : null,
        wall_create_to_db_s: wallS != null ? Number(wallS.toFixed(2)) : null,
        target_ok: lagS != null ? lagS < 3 : false,
      },
      null,
      2,
    ),
  )
  console.log('TIMELINE:')
  console.log(timelineLine ?? '(not found in Nest log yet)')

  await app.close()
  process.exit(order && lagS != null && lagS < 3 ? 0 : 1)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
