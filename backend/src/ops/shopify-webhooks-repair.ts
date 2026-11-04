/**
 * Re-align Shopify webhooks to https://api.afterlead.io for CONNECTED stores.
 * Dry-run by default. Writes only when CONFIRM=YES.
 *
 * Prod container (dry-run):
 *   docker exec after-lead-after-lead-backend-1 node dist/ops/shopify-webhooks-repair.js
 * Prod container (write):
 *   docker exec -e CONFIRM=YES after-lead-after-lead-backend-1 node dist/ops/shopify-webhooks-repair.js
 */
import { ConfigService } from '@nestjs/config'
import { NestFactory } from '@nestjs/core'
import { PrismaClient } from '@prisma/client'

import { AppModule } from '../app.module'
import { CredentialsCryptoService } from '../apps/core/credentials-crypto'
import { ShopifyAdapter } from '../apps/providers/shopify/shopify.adapter'
import { shopifyGraphqlRequest } from '../apps/providers/shopify/shopify-graphql'
import type { ShopifyCredentials } from '../apps/providers/shopify/shopify-verify'
import { planShopifyWebhookSync } from '../apps/providers/shopify/shopify-webhook-sync'
import {
  getExternalWebhookMutationBlockReason,
  PROD_PUBLIC_API_URL,
} from '../common/external-webhook-guard'
import { loadOpsEnv } from './load-ops-env'

loadOpsEnv()

const CONFIRM = (process.env.CONFIRM ?? '').trim() === 'YES'
const PROD_CALLBACK = `${PROD_PUBLIC_API_URL}/webhooks/shopify`
const DEFAULT_API_VERSION = '2026-10'

async function listSubscriptions(args: {
  shop: string
  accessToken: string
  apiVersion: string
}) {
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

async function main() {
  console.log(`Shopify webhook repair (${CONFIRM ? 'WRITE CONFIRM=YES' : 'DRY-RUN'})`)
  console.log(`Target callback: ${PROD_CALLBACK}`)

  if (CONFIRM) {
    const remote = (process.env.ALLOW_REMOTE_DB ?? '').trim().toLowerCase()
    const noJobs = (process.env.DISABLE_BACKGROUND_JOBS ?? '').trim().toLowerCase()
    if (['1', 'true', 'yes', 'on'].includes(remote)) {
      console.error('Refuse to write: ALLOW_REMOTE_DB is set. Run repair on the production server.')
      process.exit(1)
    }
    if (['1', 'true', 'yes', 'on'].includes(noJobs)) {
      console.error(
        'Refuse to write: DISABLE_BACKGROUND_JOBS is set. Run repair on the production server.',
      )
      process.exit(1)
    }
    process.env.PUBLIC_API_URL = PROD_PUBLIC_API_URL
    process.env.NODE_ENV = 'production'

    const block = getExternalWebhookMutationBlockReason(PROD_PUBLIC_API_URL)
    if (block) {
      console.error(`Refuse to write: ${block}`)
      console.error(
        `Run on the production server with NODE_ENV=production and PUBLIC_API_URL=${PROD_PUBLIC_API_URL}.`,
      )
      process.exit(1)
    }
  }

  const prisma = new PrismaClient()
  const crypto = new CredentialsCryptoService(new ConfigService())
  const apiVersion = process.env.SHOPIFY_API_VERSION?.trim() || DEFAULT_API_VERSION

  const connections = await prisma.appConnection.findMany({
    where: { provider: 'shopify', status: 'CONNECTED' },
    orderBy: [{ tenantId: 'asc' }, { externalAccountId: 'asc' }],
    include: { tenant: { select: { slug: true, name: true } } },
  })

  let wouldChange = 0
  let changed = 0
  let errors = 0

  let shopify: ShopifyAdapter | null = null
  let app: Awaited<ReturnType<typeof NestFactory.createApplicationContext>> | null = null
  if (CONFIRM) {
    process.env.E2E_SKIP_WEBHOOK_BOOT = '1'
    app = await NestFactory.createApplicationContext(AppModule, {
      logger: ['error', 'warn', 'log'],
    })
    shopify = app.get(ShopifyAdapter)
  }

  for (const conn of connections) {
    const label = `${conn.tenant.slug ?? conn.tenantId} / ${conn.externalAccountId}`
    let creds: ShopifyCredentials
    try {
      creds = crypto.decryptJson<ShopifyCredentials>(conn.credentialsEnc)
    } catch (err) {
      errors += 1
      console.log(`FAIL  ${label}: decrypt ${err instanceof Error ? err.message : err}`)
      continue
    }
    if (!creds.shop || !creds.accessToken) {
      errors += 1
      console.log(`FAIL  ${label}: missing shop/accessToken`)
      continue
    }

    try {
      const subs = await listSubscriptions({
        shop: creds.shop,
        accessToken: creds.accessToken,
        apiVersion,
      })
      const plan = planShopifyWebhookSync({
        callbackUrl: PROD_CALLBACK,
        subscriptions: subs,
      })
      const mutations = plan.filter((a) => a.op !== 'keep')
      if (!mutations.length) {
        console.log(`OK    ${label} — already aligned`)
        continue
      }
      wouldChange += 1
      console.log(`${CONFIRM ? 'WRITE' : 'PLAN '} ${label} — ${mutations.length} mutation(s)`)
      for (const a of mutations) {
        if (a.op === 'create') console.log(`  + create ${a.topic} → ${a.callbackUrl}`)
        else if (a.op === 'update') console.log(`  ~ update ${a.topic} → ${a.callbackUrl}`)
        else console.log(`  - delete ${a.topic} (${a.callbackUrl ?? 'null'})`)
      }

      if (CONFIRM && shopify) {
        const result = await shopify.registerWebhooksDetailed(conn)
        const ok = result.results.every((r) => r.ok)
        if (ok) {
          changed += 1
          console.log(`  synced → ${result.callbackUrl}`)
        } else {
          errors += 1
          const fail = result.results
            .filter((r) => !r.ok)
            .map((r) => `${r.topic}:${r.errors.join(',')}`)
            .join('; ')
          console.log(`  FAIL ${fail}`)
        }
      }
    } catch (err) {
      errors += 1
      console.log(`FAIL  ${label}: ${err instanceof Error ? err.message : err}`)
    }
  }

  console.log('---')
  console.log(
    `summary: stores=${connections.length} wouldChange=${wouldChange} changed=${changed} errors=${errors} mode=${CONFIRM ? 'WRITE' : 'DRY-RUN'}`,
  )

  if (app) await app.close()
  await prisma.$disconnect()
  if (errors) process.exitCode = 2
}

void main().catch(async (err) => {
  console.error(err)
  process.exit(1)
})
