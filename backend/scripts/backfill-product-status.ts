/**
 * Align Product.status with Shopify channel status (ACTIVE | DRAFT | ARCHIVED).
 *
 * Default = dry-run (writes NOTHING). Show the report, then re-run with --apply
 * only after ProductStatus.DRAFT is migrated on the DB and you explicitly OK.
 *
 *   npx ts-node --transpile-only --compiler-options '{"module":"CommonJS"}' \
 *     scripts/backfill-product-status.ts --tenant=vea
 *   npx ts-node ... scripts/backfill-product-status.ts --apply --tenant=vea
 */
process.env.DISABLE_BACKGROUND_JOBS = 'true'
process.env.DEV_API_CONNECTION_LIMIT = process.env.DEV_API_CONNECTION_LIMIT || '3'
process.env.DEV_API_SESSION_CONNECTION_LIMIT = process.env.DEV_API_SESSION_CONNECTION_LIMIT || '1'

import 'dotenv/config'
import { mkdirSync, writeFileSync } from 'fs'
import { join } from 'path'
import { NestFactory } from '@nestjs/core'

import { AppModule } from '../src/app.module'
import { AppRegistry } from '../src/apps/core/app-registry'
import { CredentialsCryptoService } from '../src/apps/core/credentials-crypto'
import { mapChannelProductStatus } from '../src/inventory/inventory.types'
import { PrismaService } from '../src/prisma/prisma.service'
import {
  DEFAULT_SHOPIFY_API_VERSION,
  ShopifyAdapter,
} from '../src/apps/providers/shopify/shopify.adapter'
import { shopifyGraphqlRequest } from '../src/apps/providers/shopify/shopify-graphql'

type Row = {
  productId: string
  title: string
  from: string
  to: string
  shopify: string
  connectionId: string
}

async function fetchShopifyStatuses(
  shop: string,
  accessToken: string,
  apiVersion: string,
): Promise<Map<string, 'ACTIVE' | 'DRAFT' | 'ARCHIVED'>> {
  const out = new Map<string, 'ACTIVE' | 'DRAFT' | 'ARCHIVED'>()
  let cursor: string | null = null
  for (let page = 0; page < 80; page++) {
    const res = await shopifyGraphqlRequest<{
      products: {
        pageInfo: { hasNextPage: boolean; endCursor: string | null }
        edges: Array<{ node: { legacyResourceId: string; status: string } }>
      }
    }>({
      shop,
      accessToken,
      apiVersion,
      operation: 'ProductStatusPage',
      query: `
        query StatusPage($cursor: String) {
          products(first: 50, after: $cursor, sortKey: UPDATED_AT) {
            pageInfo { hasNextPage endCursor }
            edges { node { legacyResourceId status } }
          }
        }
      `,
      variables: { cursor },
    })
    for (const e of res.data.products.edges) {
      const raw = String(e.node.status ?? 'ACTIVE').toUpperCase()
      const st =
        raw === 'ARCHIVED' || raw === 'DRAFT' || raw === 'ACTIVE'
          ? (raw as 'ACTIVE' | 'DRAFT' | 'ARCHIVED')
          : 'ACTIVE'
      out.set(String(e.node.legacyResourceId), st)
    }
    if (!res.data.products.pageInfo.hasNextPage) break
    cursor = res.data.products.pageInfo.endCursor
  }
  return out
}

async function main() {
  const apply = process.argv.includes('--apply')
  const only = process.argv
    .find((a) => a.startsWith('--tenant='))
    ?.slice('--tenant='.length)
    .split(',')
    .filter(Boolean)
  if (!only?.length) throw new Error('Requires --tenant=vea (allowlisted test tenants only)')
  if (apply && !only.every((s) => s === 'vea' || s === 'wms-demo-test')) {
    throw new Error('--apply is only allowed for vea / wms-demo-test')
  }

  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] })
  const prisma = app.get(PrismaService)
  const crypto = app.get(CredentialsCryptoService)
  const adapter = app.get(AppRegistry).get('shopify') as ShopifyAdapter
  const apiVersion = adapter.apiVersion?.() ?? DEFAULT_SHOPIFY_API_VERSION

  const tenants = await prisma.tenant.findMany({
    where: { slug: { in: only } },
    select: { id: true, slug: true },
  })
  if (!tenants.length) throw new Error(`No tenant for slug(s): ${only.join(',')}`)

  const report: Array<{ tenant: string; wouldChange: number; applied: number; rows: Row[] }> = []

  for (const t of tenants) {
    const connections = await prisma.appConnection.findMany({
      where: { tenantId: t.id, provider: 'shopify', status: 'CONNECTED' },
      select: { id: true, name: true, credentialsEnc: true },
    })
    const byExternal = new Map<string, { shopify: 'ACTIVE' | 'DRAFT' | 'ARCHIVED'; connectionId: string }>()
    let shopifyOk = false
    for (const c of connections) {
      if (!c.credentialsEnc) continue
      try {
        const creds = crypto.decryptJson<{ accessToken?: string; shop?: string }>(c.credentialsEnc)
        if (!creds.accessToken || !creds.shop) {
          console.warn(`  skip connection ${c.id}: missing shop/token`)
          continue
        }
        const statuses = await fetchShopifyStatuses(creds.shop, creds.accessToken, apiVersion)
        for (const [extId, st] of statuses) {
          byExternal.set(`${c.id}:${extId}`, { shopify: st, connectionId: c.id })
        }
        shopifyOk = true
      } catch (err) {
        console.warn(
          `  skip connection ${c.id}: ${err instanceof Error ? err.message : String(err)}`,
        )
      }
    }
    if (!shopifyOk) {
      console.warn(
        `  ${t.slug}: could not read Shopify (credentials). Falling back to title heuristics for the report only.`,
      )
    }

    const products = await prisma.product.findMany({
      where: { tenantId: t.id },
      select: {
        id: true,
        title: true,
        status: true,
        channelLinks: { select: { connectionId: true, externalProductId: true } },
      },
    })

    const rows: Row[] = []
    for (const p of products) {
      let desired: 'ACTIVE' | 'DRAFT' | 'ARCHIVED' | null = null
      let shopifyRaw = ''
      let connectionId = ''
      for (const cp of p.channelLinks) {
        const hit = byExternal.get(`${cp.connectionId}:${cp.externalProductId}`)
        if (!hit) continue
        const mapped = mapChannelProductStatus(hit.shopify)
        if (!desired || mapped === 'ARCHIVED' || (mapped === 'DRAFT' && desired === 'ACTIVE')) {
          desired = mapped
          shopifyRaw = hit.shopify
          connectionId = hit.connectionId
        }
      }
      // Local-only fallback when Shopify credentials cannot be decrypted (dev key ≠ prod key).
      if (!desired && !shopifyOk) {
        const title = p.title.toLowerCase()
        if (/\bdraft\b/.test(title)) {
          desired = 'DRAFT'
          shopifyRaw = 'DRAFT (title heuristic)'
        } else if (/\barchived\b/.test(title)) {
          desired = 'ARCHIVED'
          shopifyRaw = 'ARCHIVED (title heuristic)'
        }
      }
      if (!desired || desired === p.status) continue
      rows.push({
        productId: p.id,
        title: p.title,
        from: p.status,
        to: desired,
        shopify: shopifyRaw,
        connectionId,
      })
    }

    let applied = 0
    if (apply && rows.length) {
      if (!shopifyOk) {
        throw new Error(
          `${t.slug}: refusing --apply with title heuristics only. Fix APP_CREDENTIALS_ENCRYPTION_KEY (prod fingerprint) or reconnect Shopify, then re-run dry-run.`,
        )
      }
      for (const r of rows) {
        await prisma.product.update({
          where: { id: r.productId },
          data: { status: r.to as 'ACTIVE' | 'DRAFT' | 'ARCHIVED' },
        })
        applied += 1
      }
    }

    report.push({ tenant: t.slug, wouldChange: rows.length, applied, rows })
    console.log(
      `${apply ? 'APPLIED' : 'DRY-RUN'} ${t.slug}: ${rows.length} product(s) would change` +
        (apply ? ` · updated ${applied}` : ''),
    )
    for (const r of rows.slice(0, 50)) {
      console.log(`  ${r.from} → ${r.to}  [Shopify ${r.shopify}]  ${r.title}`)
    }
    if (rows.length > 50) console.log(`  … +${rows.length - 50} more`)
  }

  const dir = join(__dirname, '../logs')
  mkdirSync(dir, { recursive: true })
  const file = join(dir, `backfill-product-status-${Date.now()}.json`)
  writeFileSync(
    file,
    JSON.stringify({ mode: apply ? 'apply' : 'dry-run', at: new Date().toISOString(), report }, null, 2),
  )
  console.log(`Wrote ${file}`)
  await app.close()
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
