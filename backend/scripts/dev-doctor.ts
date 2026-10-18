/**
 * Dev health check — one-line OK/FAIL each.
 * Usage: npm run dev:doctor
 * Optional: DEV_DOCTOR_REREGISTER=1 to force Shopify webhook re-register.
 */
import { config as loadDotenv } from 'dotenv'
import { resolve } from 'path'

loadDotenv({ path: resolve(__dirname, '../.env'), override: true })
process.env.E2E_SKIP_WEBHOOK_BOOT = '1'

import { NestFactory } from '@nestjs/core'

import { AppModule } from '../src/app.module'
import { AppRegistry } from '../src/apps/core/app-registry'
import { PrismaService } from '../src/prisma/prisma.service'
import { PublicApiUrlService } from '../src/apps/core/public-api-url.service'
import { ShopifyAdapter } from '../src/apps/providers/shopify/shopify.adapter'

type Line = { name: string; ok: boolean; detail: string }

function print(lines: Line[]) {
  let failed = 0
  for (const l of lines) {
    const tag = l.ok ? 'OK  ' : 'FAIL'
    if (!l.ok) failed += 1
    console.log(`${tag}  ${l.name}: ${l.detail}`)
  }
  console.log(failed === 0 ? '\nAll checks passed.' : `\n${failed} check(s) failed.`)
  return failed
}

async function curlHealth(url: string, timeoutMs = 8000): Promise<{ ok: boolean; code: number; body: string }> {
  const ac = new AbortController()
  const t = setTimeout(() => ac.abort(), timeoutMs)
  try {
    const res = await fetch(url, { signal: ac.signal })
    const body = (await res.text()).slice(0, 120)
    return { ok: res.ok, code: res.status, body }
  } catch (err) {
    return { ok: false, code: 0, body: err instanceof Error ? err.message : String(err) }
  } finally {
    clearTimeout(t)
  }
}

function ageMin(d: Date | null | undefined): number | null {
  if (!d) return null
  return Math.round((Date.now() - d.getTime()) / 60_000)
}

async function main() {
  const lines: Line[] = []
  const port = process.env.PORT || '5001'
  const publicUrl = (process.env.PUBLIC_API_URL || '').replace(/\/$/, '')
  const expectedCallback = publicUrl ? `${publicUrl}/webhooks/shopify` : ''

  // 1. Nest up
  const local = await curlHealth(`http://127.0.0.1:${port}/health`, 3000)
  lines.push({
    name: 'Nest up',
    ok: local.ok,
    detail: local.ok
      ? `http://127.0.0.1:${port}/health → ${local.code}`
      : `http://127.0.0.1:${port}/health → ${local.code || local.body}`,
  })

  // 2. DB local (from Nest context / env)
  const dbUrl = process.env.DATABASE_URL || ''
  const dbLocal =
    /127\.0\.0\.1|localhost/.test(dbUrl) && /\/afterlead(?:\?|$)/.test(dbUrl) && !/supabase\.co/.test(dbUrl)
  lines.push({
    name: 'DB local',
    ok: dbLocal,
    detail: dbLocal
      ? 'DATABASE_URL → 127.0.0.1/afterlead'
      : `DATABASE_URL not local afterlead (${dbUrl.replace(/:[^:@/]+@/, ':***@').slice(0, 80)})`,
  })

  // 3. Tunnel reachable from outside
  const pub = publicUrl
    ? await curlHealth(`${publicUrl}/health`, 8000)
    : { ok: false, code: 0, body: 'PUBLIC_API_URL empty' }
  lines.push({
    name: 'Tunnel public',
    ok: pub.ok,
    detail: publicUrl
      ? `${publicUrl}/health → ${pub.code || pub.body}`
      : 'PUBLIC_API_URL empty',
  })

  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error'],
  })
  try {
    const prisma = app.get(PrismaService)
    const publicApi = app.get(PublicApiUrlService)
    const adapter = app.get(AppRegistry).get('shopify') as ShopifyAdapter

    const conn = await prisma.appConnection.findFirst({
      where: {
        provider: 'shopify',
        OR: [
          { externalAccountId: 'afterlead-test.myshopify.com' },
          { externalAccountId: { contains: 'afterlead-test' } },
        ],
        status: 'CONNECTED',
      },
      orderBy: { updatedAt: 'desc' },
    })

    if (!conn) {
      lines.push({
        name: 'Webhook subscriptions',
        ok: false,
        detail: 'no CONNECTED afterlead-test connection',
      })
      lines.push({
        name: 'Last webhook age',
        ok: false,
        detail: 'no connection',
      })
    } else {
      const expected = publicApi.webhookCallbackUrl()
      let subsDetail = ''
      let subsOk = false
      try {
        if (process.env.DEV_DOCTOR_REREGISTER === '1') {
          if (!pub.ok) {
            subsDetail = 'skip reregister — tunnel unreachable'
          } else {
            const reg = await adapter.registerWebhooksDetailed(conn)
            const ok = reg.results.every((r) => r.ok)
            subsDetail = `reregister ${ok ? 'OK' : 'FAIL'} callback=${reg.callbackUrl} · ${reg.results
              .map((r) => `${r.topic}:${r.action ?? '?'}:${r.ok ? 'ok' : r.errors.join(',')}`)
              .join('; ')}`
            subsOk = ok
          }
        }
        const listed = await adapter.listWebhookSubscriptions(conn)
        const needed = ['ORDERS_CREATE', 'ORDERS_UPDATED', 'ORDERS_CANCELLED', 'APP_UNINSTALLED']
        const missing = needed.filter(
          (t) => !listed.subscriptions.some((s) => s.topic === t && s.callbackUrl === expected),
        )
        const extra = listed.subscriptions
          .filter((s) => needed.includes(s.topic) && s.callbackUrl !== expected)
          .map((s) => `${s.topic}→${s.callbackUrl}`)
        if (!subsDetail) {
          subsOk = missing.length === 0 && extra.length === 0
          subsDetail = subsOk
            ? `${listed.subscriptions.length} subs → ${expected}`
            : `missing=[${missing.join(',')}] wrong=[${extra.join(',')}] have=${listed.subscriptions
                .map((s) => `${s.topic}=${s.callbackUrl}`)
                .join('; ')}`
        } else if (!subsOk) {
          /* keep reregister detail */
        } else {
          subsOk = missing.length === 0
        }
      } catch (err) {
        subsOk = false
        subsDetail = err instanceof Error ? err.message : String(err)
      }
      lines.push({
        name: 'Webhook subscriptions',
        ok: subsOk,
        detail: subsDetail.slice(0, 400),
      })

      const age = ageMin(conn.lastWebhookAt)
      const reconcileAge = ageMin(conn.lastReconciledAt)
      // FAIL if no webhook ever, or webhook older than 30 min while reconcile newer than webhook
      const silent =
        age == null ||
        (age > 30 &&
          conn.lastReconciledAt != null &&
          conn.lastWebhookAt != null &&
          conn.lastReconciledAt > conn.lastWebhookAt)
      lines.push({
        name: 'Last webhook age',
        ok: !silent,
        detail:
          age == null
            ? 'never'
            : `${age} min ago` +
              (reconcileAge != null ? ` · last reconcile ${reconcileAge} min ago` : '') +
              (silent ? ' · SYNC-ONLY (tunnel/webhooks dead?)' : ''),
      })
    }
  } finally {
    await app.close()
  }

  process.exit(print(lines) === 0 ? 0 : 1)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
