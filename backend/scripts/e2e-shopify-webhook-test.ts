/**
 * E2E: prove orders arrive via webhook only (no Sync/reconcile).
 * Requires Nest running with RECONCILE_DISABLED=true and tunnel PUBLIC_API_URL.
 */
import { config as loadDotenv } from 'dotenv'
import { resolve } from 'path'

// Load backend/.env BEFORE Nest so ConfigService sees the tunnel URL (not a stale shell env).
loadDotenv({ path: resolve(__dirname, '../.env'), override: true })
process.env.E2E_SKIP_WEBHOOK_BOOT = '1'

import { NestFactory } from '@nestjs/core'

import { AppModule } from '../src/app.module'
import { AppRegistry } from '../src/apps/core/app-registry'
import { CredentialsCryptoService } from '../src/apps/core/credentials-crypto'
import { ShopifyAdapter } from '../src/apps/providers/shopify/shopify.adapter'
import { PrismaService } from '../src/prisma/prisma.service'

type Step = { step: string; expected: string; actual: string; pass: boolean; extra?: string }

const NEW_URL = (process.env.PUBLIC_API_URL || '').replace(/\/$/, '')
const EXPECTED_CALLBACK = `${NEW_URL}/webhooks/shopify`
const PHONE = '+21622100300'
const TAG = 'e2e-webhook-test'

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
  if (!res.ok) throw new Error(`Shopify HTTP ${res.status}: ${JSON.stringify(json).slice(0, 500)}`)
  if ((json as { errors?: unknown[] }).errors?.length) {
    throw new Error(`Shopify GraphQL: ${JSON.stringify((json as { errors: unknown }).errors).slice(0, 800)}`)
  }
  return json
}

function printTable(steps: Step[]) {
  console.log('\n=== E2E RESULT TABLE ===')
  console.log('| step | expected | actual | pass |')
  console.log('|---|---|---|---|')
  for (const s of steps) {
    console.log(
      `| ${s.step} | ${s.expected.replace(/\|/g, '/')} | ${s.actual.replace(/\|/g, '/')} | ${s.pass ? 'PASS' : 'FAIL'} |`,
    )
    if (s.extra) console.log(`  extra: ${s.extra}`)
  }
}

async function main() {
  const steps: Step[] = []
  const fail = (step: string, expected: string, actual: string, extra?: string): never => {
    steps.push({ step, expected, actual, pass: false, extra })
    printTable(steps)
    console.error('\nSTOPPED on failure.')
    if (extra) console.error(extra)
    process.exit(1)
  }

  if (!NEW_URL.includes('trycloudflare.com')) {
    fail('env', 'PUBLIC_API_URL trycloudflare', NEW_URL || '(empty)')
  }

  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn', 'log'],
  })
  const prisma = app.get(PrismaService)
  const crypto = app.get(CredentialsCryptoService)
  const adapter = app.get(AppRegistry).get('shopify') as ShopifyAdapter

  const conn = await prisma.appConnection.findFirst({
    where: { provider: 'shopify', externalAccountId: 'afterlead-test.myshopify.com' },
  })
  if (!conn) fail('connection', 'afterlead-test CONNECTED', 'not found')

  const creds = crypto.decryptJson<{ accessToken?: string; shop?: string }>(conn.credentialsEnc)
  if (!creds.accessToken || !creds.shop) fail('token', 'accessToken+shop', 'missing')
  const shop = creds.shop
  const token = creds.accessToken
  const apiVersion = adapter.apiVersion()

  // 4. subscriptions
  const listed = await adapter.listWebhookSubscriptions(conn)
  const allMatch =
    listed.subscriptions.length >= 4 &&
    ['ORDERS_CREATE', 'ORDERS_UPDATED', 'ORDERS_CANCELLED', 'APP_UNINSTALLED'].every((t) =>
      listed.subscriptions.some((s) => s.topic === t && s.callbackUrl === EXPECTED_CALLBACK),
    )
  steps.push({
    step: '4.subscriptions',
    expected: `4 topics → ${EXPECTED_CALLBACK}`,
    actual: listed.subscriptions.map((s) => `${s.topic}=${s.callbackUrl}`).join('; '),
    pass: allMatch,
  })
  if (!allMatch) {
    printTable(steps)
    await app.close()
    process.exit(1)
  }

  // Find a variant
  const productsJson = await gql<{
    data?: {
      products?: {
        edges?: Array<{
          node?: {
            title?: string
            variants?: { edges?: Array<{ node?: { id?: string; price?: string } }> }
          }
        }>
      }
    }
  }>(
    shop,
    token,
    apiVersion,
    `{ products(first: 5) { edges { node { title variants(first: 1) { edges { node { id price } } } } } } }`,
  )
  const variant = productsJson.data?.products?.edges?.[0]?.node?.variants?.edges?.[0]?.node
  if (!variant?.id) fail('product', 'existing variant', 'none found', JSON.stringify(productsJson).slice(0, 400))
  const price = variant.price || '1.000'

  const tCreateShopify = Date.now()
  const createJson = await gql<{
    data?: {
      orderCreate?: {
        order?: { id?: string; name?: string; legacyResourceId?: string } | null
        userErrors?: Array<{ field?: string[]; message?: string }>
      }
    }
  }>(
    shop,
    token,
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
        note: 'e2e-webhook-test',
        lineItems: [{ variantId: variant.id, quantity: 1 }],
        shippingAddress: {
          firstName: 'Test',
          lastName: 'Webhook',
          address1: 'Avenue Habib Bourguiba',
          city: 'Tunis',
          countryCode: 'TN',
          phone: PHONE,
        },
        billingAddress: {
          firstName: 'Test',
          lastName: 'Webhook',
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

  const createErrors = createJson.data?.orderCreate?.userErrors ?? []
  const created = createJson.data?.orderCreate?.order
  if (!created?.id || createErrors.length) {
    fail(
      '6.orderCreate',
      'order created',
      JSON.stringify({ created, createErrors }).slice(0, 500),
      JSON.stringify(createJson).slice(0, 1000),
    )
  }
  const shopifyGid = created.id!
  const shopifyName = created.name || ''
  const legacyId = String(created.legacyResourceId || shopifyGid.replace(/\D/g, ''))
  steps.push({
    step: '6.orderCreate',
    expected: 'Shopify order created',
    actual: `${shopifyName} id=${legacyId}`,
    pass: true,
    extra: `gid=${shopifyGid}`,
  })

  // 7. poll create receipt + order
  let createReceipt: {
    id: string
    status: string
    topic: string
    createdAt: Date
    processedAt: Date | null
  } | null = null
  let orderRow: {
    id: string
    customerName: string
    customerPhone: string
    shippingCity: string
    total: unknown
    isCod: boolean
    source: string
    status: string
    externalId: string | null
  } | null = null

  const deadlineCreate = Date.now() + 60_000
  while (Date.now() < deadlineCreate) {
    const receipts = await prisma.webhookReceipt.findMany({
      where: {
        connectionId: conn.id,
        topic: { contains: 'orders/create', mode: 'insensitive' },
        OR: [
          { eventId: { contains: legacyId } },
          { payload: { path: ['id'], equals: Number(legacyId) } },
          { payload: { path: ['admin_graphql_api_id'], equals: shopifyGid } },
          { payload: { path: ['name'], equals: shopifyName } },
        ],
      },
      orderBy: { createdAt: 'desc' },
      take: 5,
    })
    createReceipt = receipts[0] ?? null
    if (!createReceipt) {
      // broader search by recent
      const recent = await prisma.webhookReceipt.findMany({
        where: {
          connectionId: conn.id,
          createdAt: { gte: new Date(tCreateShopify - 5000) },
          topic: { contains: 'create', mode: 'insensitive' },
        },
        orderBy: { createdAt: 'desc' },
        take: 10,
      })
      createReceipt =
        recent.find((r) => {
          const p = r.payload as Record<string, unknown>
          return String(p?.id) === legacyId || p?.admin_graphql_api_id === shopifyGid || p?.name === shopifyName
        }) ?? null
    }

    orderRow = await prisma.order.findFirst({
      where: {
        connectionId: conn.id,
        OR: [{ externalId: legacyId }, { externalId: shopifyGid }, { externalNumber: shopifyName }],
      },
    })

    if (createReceipt?.status === 'DONE' && orderRow) break
    await sleep(2000)
  }

  const createLatency =
    createReceipt?.processedAt && createReceipt.createdAt
      ? `${createReceipt.processedAt.getTime() - createReceipt.createdAt.getTime()}ms (receipt→DONE); shopify→receipt ${createReceipt.createdAt.getTime() - tCreateShopify}ms`
      : 'n/a'

  const createOk =
    !!createReceipt &&
    createReceipt.status === 'DONE' &&
    !!orderRow &&
    /test\s*webhook/i.test(orderRow.customerName) &&
    orderRow.customerPhone === PHONE &&
    /tunis/i.test(orderRow.shippingCity) &&
    orderRow.isCod === true &&
    orderRow.source === 'shopify'

  steps.push({
    step: '7.orders/create',
    expected: 'receipt DONE + Order name/phone/city/isCod/source',
    actual: createReceipt
      ? `receipt=${createReceipt.id} status=${createReceipt.status} order=${orderRow?.id} name=${orderRow?.customerName} phone=${orderRow?.customerPhone} city=${orderRow?.shippingCity} isCod=${orderRow?.isCod} source=${orderRow?.source} total=${orderRow?.total} status=${orderRow?.status}`
      : 'no receipt',
    pass: !!createOk,
    extra: `latency=${createLatency}`,
  })
  if (!createOk) {
    const nestTail = ''
    const recentAll = await prisma.webhookReceipt.findMany({
      where: { connectionId: conn.id },
      orderBy: { createdAt: 'desc' },
      take: 10,
      select: { id: true, topic: true, status: true, createdAt: true, lastError: true, eventId: true },
    })
    fail('7.orders/create', 'DONE + order', steps[steps.length - 1].actual, JSON.stringify({ recentAll }, null, 2))
  }

  // 8. orderUpdate city → Sousse
  const tUpdate = Date.now()
  const updateJson = await gql<{
    data?: {
      orderUpdate?: {
        order?: { id?: string } | null
        userErrors?: Array<{ message?: string }>
      }
    }
  }>(
    shop,
    token,
    apiVersion,
    `mutation($input: OrderInput!) {
      orderUpdate(input: $input) {
        userErrors { field message }
        order { id name }
      }
    }`,
    {
      input: {
        id: shopifyGid,
        shippingAddress: {
          firstName: 'Test',
          lastName: 'Webhook',
          address1: 'Avenue Habib Bourguiba',
          city: 'Sousse',
          countryCode: 'TN',
          phone: PHONE,
        },
      },
    },
  )
  const updateErrors = updateJson.data?.orderUpdate?.userErrors ?? []
  if (updateErrors.length || !updateJson.data?.orderUpdate?.order?.id) {
    fail('8.orderUpdate', 'city→Sousse', JSON.stringify(updateJson).slice(0, 600))
  }

  let updateReceipt: { id: string; status: string; createdAt: Date; processedAt: Date | null } | null = null
  let city = ''
  let statusAfterUpdate = ''
  const deadlineUpdate = Date.now() + 60_000
  while (Date.now() < deadlineUpdate) {
    const recent = await prisma.webhookReceipt.findMany({
      where: {
        connectionId: conn.id,
        createdAt: { gte: new Date(tUpdate - 2000) },
        topic: { contains: 'updated', mode: 'insensitive' },
      },
      orderBy: { createdAt: 'desc' },
      take: 10,
    })
    updateReceipt =
      recent.find((r) => {
        const p = r.payload as Record<string, unknown>
        return String(p?.id) === legacyId || p?.admin_graphql_api_id === shopifyGid
      }) ?? null

    const ord = await prisma.order.findFirst({
      where: { connectionId: conn.id, OR: [{ externalId: legacyId }, { externalNumber: shopifyName }] },
    })
    city = ord?.shippingCity ?? ''
    statusAfterUpdate = ord?.status ?? ''
    if (updateReceipt?.status === 'DONE' && /sousse/i.test(city)) break
    await sleep(2000)
  }

  const updateOk =
    !!updateReceipt &&
    updateReceipt.status === 'DONE' &&
    /sousse/i.test(city) &&
    statusAfterUpdate === 'PENDING'
  steps.push({
    step: '8.orders/updated',
    expected: 'receipt DONE + city=Sousse + status PENDING',
    actual: `receipt=${updateReceipt?.id} status=${updateReceipt?.status} city=${city} orderStatus=${statusAfterUpdate}`,
    pass: updateOk,
    extra: updateReceipt?.processedAt
      ? `receipt→DONE ${updateReceipt.processedAt.getTime() - updateReceipt.createdAt.getTime()}ms`
      : undefined,
  })
  if (!updateOk) {
    fail('8.orders/updated', 'DONE + Sousse', steps[steps.length - 1].actual, JSON.stringify(updateJson).slice(0, 400))
  }

  // 9. orderCancel
  const tCancel = Date.now()
  const cancelJson = await gql<{
    data?: {
      orderCancel?: {
        job?: { id?: string } | null
        orderCancelUserErrors?: Array<{ message?: string; code?: string }>
        userErrors?: Array<{ message?: string }>
      }
    }
  }>(
    shop,
    token,
    apiVersion,
    `mutation($orderId: ID!) {
      orderCancel(orderId: $orderId, reason: CUSTOMER, notifyCustomer: false, restock: true) {
        orderCancelUserErrors { field message code }
        job { id done }
      }
    }`,
    { orderId: shopifyGid },
  )
  const cancelUserErrors =
    cancelJson.data?.orderCancel?.orderCancelUserErrors ?? cancelJson.data?.orderCancel?.userErrors ?? []
  if (cancelUserErrors.length) {
    fail('9.orderCancel', 'cancel accepted', JSON.stringify(cancelJson).slice(0, 600))
  }
  steps.push({
    step: '9.orderCancel.api',
    expected: 'Shopify cancel accepted',
    actual: JSON.stringify(cancelJson.data?.orderCancel ?? {}).slice(0, 200),
    pass: true,
  })

  let cancelReceipt: { id: string; status: string; createdAt: Date; processedAt: Date | null } | null = null
  let orderStatus = ''
  const deadlineCancel = Date.now() + 60_000
  while (Date.now() < deadlineCancel) {
    const recent = await prisma.webhookReceipt.findMany({
      where: {
        connectionId: conn.id,
        createdAt: { gte: new Date(tCancel - 2000) },
        topic: { contains: 'cancel', mode: 'insensitive' },
      },
      orderBy: { createdAt: 'desc' },
      take: 10,
    })
    cancelReceipt =
      recent.find((r) => {
        const p = r.payload as Record<string, unknown>
        return String(p?.id) === legacyId || p?.admin_graphql_api_id === shopifyGid
      }) ?? null

    const ord = await prisma.order.findFirst({
      where: { connectionId: conn.id, OR: [{ externalId: legacyId }, { externalNumber: shopifyName }] },
    })
    orderStatus = ord?.status ?? ''
    if (cancelReceipt?.status === 'DONE' && orderStatus === 'CANCELLED') break
    await sleep(2000)
  }

  const cancelOk = !!cancelReceipt && cancelReceipt.status === 'DONE' && orderStatus === 'CANCELLED'
  steps.push({
    step: '9.orders/cancelled',
    expected: 'receipt DONE + Order CANCELLED',
    actual: `receipt=${cancelReceipt?.id} status=${cancelReceipt?.status} orderStatus=${orderStatus}`,
    pass: cancelOk,
    extra: cancelReceipt?.processedAt
      ? `receipt→DONE ${cancelReceipt.processedAt.getTime() - cancelReceipt.createdAt.getTime()}ms`
      : undefined,
  })

  printTable(steps)
  await app.close()
  if (!cancelOk) process.exit(1)
  console.log('\nE2E webhook-only test PASSED')
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
