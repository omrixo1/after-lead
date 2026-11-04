/**
 * Read-only audit of Shopify webhook subscriptions for CONNECTED stores.
 * Flags any callback URL that does not point at https://api.afterlead.io.
 *
 * Prod container:
 *   docker exec after-lead-after-lead-backend-1 node dist/ops/shopify-webhooks-audit.js
 *
 * Local (after npm run build -w erp-backend):
 *   npm run shopify:webhooks:audit
 */
import { ConfigService } from '@nestjs/config'
import { PrismaClient } from '@prisma/client'

import { CredentialsCryptoService } from '../apps/core/credentials-crypto'
import { shopifyGraphqlRequest } from '../apps/providers/shopify/shopify-graphql'
import type { ShopifyCredentials } from '../apps/providers/shopify/shopify-verify'
import { PROD_PUBLIC_API_URL } from '../common/external-webhook-guard'
import { loadOpsEnv } from './load-ops-env'

loadOpsEnv()

const DEFAULT_API_VERSION = '2026-10'
const PROD_CALLBACK_PREFIX = `${PROD_PUBLIC_API_URL}/`

type SubRow = { id: string; topic: string; callbackUrl: string | null }

async function listSubscriptions(args: {
  shop: string
  accessToken: string
  apiVersion: string
}): Promise<SubRow[]> {
  const res = await shopifyGraphqlRequest<{
    webhookSubscriptions?: {
      edges?: Array<{
        node?: {
          id?: string
          topic?: string
          endpoint?: { callbackUrl?: string }
        }
      }>
    }
  }>({
    shop: args.shop,
    accessToken: args.accessToken,
    apiVersion: args.apiVersion,
    operation: 'webhookSubscriptions',
    query: `{
      webhookSubscriptions(first: 50) {
        edges {
          node {
            id
            topic
            endpoint {
              __typename
              ... on WebhookHttpEndpoint { callbackUrl }
            }
          }
        }
      }
    }`,
  })
  return (res.data.webhookSubscriptions?.edges ?? []).map((edge) => {
    const node = edge.node ?? {}
    return {
      id: node.id ?? '',
      topic: node.topic ?? '',
      callbackUrl: node.endpoint?.callbackUrl ?? null,
    }
  })
}

function isProdCallback(url: string | null): boolean {
  if (!url) return false
  return (
    url === `${PROD_PUBLIC_API_URL}/webhooks/shopify` || url.startsWith(PROD_CALLBACK_PREFIX)
  )
}

async function main() {
  const prisma = new PrismaClient()
  const crypto = new CredentialsCryptoService(new ConfigService())
  const apiVersion = process.env.SHOPIFY_API_VERSION?.trim() || DEFAULT_API_VERSION

  const connections = await prisma.appConnection.findMany({
    where: { provider: 'shopify', status: 'CONNECTED' },
    orderBy: [{ tenantId: 'asc' }, { externalAccountId: 'asc' }],
    select: {
      id: true,
      tenantId: true,
      name: true,
      externalAccountId: true,
      credentialsEnc: true,
      lastRegisteredCallbackUrl: true,
      tenant: { select: { name: true, slug: true } },
    },
  })

  console.log(`Shopify webhook audit (read-only)`)
  console.log(`Expected callback base: ${PROD_PUBLIC_API_URL}`)
  console.log(`Connected stores: ${connections.length}`)
  console.log('')

  let flaggedStores = 0
  let flaggedHooks = 0
  let errors = 0

  for (const conn of connections) {
    const label = `${conn.tenant.slug ?? conn.tenantId} / ${conn.externalAccountId}`
    let creds: ShopifyCredentials
    try {
      creds = crypto.decryptJson<ShopifyCredentials>(conn.credentialsEnc)
    } catch (err) {
      errors += 1
      console.log(`FAIL  ${label}`)
      console.log(`  cannot decrypt credentials: ${err instanceof Error ? err.message : err}`)
      console.log('')
      continue
    }
    if (!creds.shop || !creds.accessToken) {
      errors += 1
      console.log(`FAIL  ${label}`)
      console.log(`  missing shop or accessToken`)
      console.log('')
      continue
    }

    try {
      const subs = await listSubscriptions({
        shop: creds.shop,
        accessToken: creds.accessToken,
        apiVersion,
      })
      const bad = subs.filter((s) => !isProdCallback(s.callbackUrl))
      if (bad.length) {
        flaggedStores += 1
        flaggedHooks += bad.length
      }
      const mark = bad.length ? 'FLAG' : 'OK  '
      console.log(`${mark}  ${label}  (hooks=${subs.length}, bad=${bad.length})`)
      console.log(`  lastRegisteredCallbackUrl=${conn.lastRegisteredCallbackUrl ?? '(null)'}`)
      if (!subs.length) {
        console.log(`  (no webhook subscriptions returned)`)
      }
      for (const s of subs) {
        const ok = isProdCallback(s.callbackUrl)
        console.log(`  ${ok ? '  ' : '!!'} ${s.topic.padEnd(28)} ${s.callbackUrl ?? '(null)'}`)
      }
      console.log('')
    } catch (err) {
      errors += 1
      console.log(`FAIL  ${label}`)
      console.log(`  ${err instanceof Error ? err.message : err}`)
      console.log('')
    }
  }

  console.log('---')
  console.log(
    `summary: stores=${connections.length} flaggedStores=${flaggedStores} flaggedHooks=${flaggedHooks} errors=${errors}`,
  )
  await prisma.$disconnect()
  if (errors) process.exitCode = 2
  else if (flaggedStores) process.exitCode = 1
}

void main().catch(async (err) => {
  console.error(err)
  process.exit(1)
})
