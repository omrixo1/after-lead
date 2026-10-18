import { Injectable } from '@nestjs/common'
import type { AppConnection } from '@prisma/client'

import { AppRegistry } from './app-registry'
import { formatDurationFr } from './format-duration'
import { PublicApiUrlService } from './public-api-url.service'
import { ShopifyAdapter } from '../providers/shopify/shopify.adapter'

export type WebhookDiagnoseCheck = {
  name: string
  ok: boolean
  detail: string
  /** Action suggérée si FAIL. */
  fix?: string | null
}

const HEALTH_TIMEOUT_MS = 5_000
const SHOPIFY_LIST_TIMEOUT_MS = 8_000

@Injectable()
export class WebhookDiagnoseService {
  constructor(
    private readonly publicApi: PublicApiUrlService,
    private readonly registry: AppRegistry,
  ) {}

  async diagnoseShopify(connection: AppConnection): Promise<{
    checks: WebhookDiagnoseCheck[]
    generatedAt: string
  }> {
    const checks: WebhookDiagnoseCheck[] = []
    const publicUrl = this.publicApi.getBaseUrl()?.replace(/\/$/, '') ?? ''
    const expectedCallback = this.publicApi.webhookCallbackUrl()
    const port = process.env.PORT || '5001'

    // 1) Nest / API local
    const local = await curlHealth(`http://127.0.0.1:${port}/health`, HEALTH_TIMEOUT_MS)
    checks.push({
      name: 'Nest / API',
      ok: local.ok,
      detail: local.ok
        ? `http://127.0.0.1:${port}/health → ${local.code}`
        : `http://127.0.0.1:${port}/health → ${local.code || local.body}`,
      fix: local.ok ? null : 'Relancez l’API : npm run dev:api',
    })

    // 2) Tunnel / URL publique joignable (timeout court)
    if (!publicUrl) {
      checks.push({
        name: 'Tunnel / URL publique',
        ok: false,
        detail: 'PUBLIC_API_URL vide',
        fix: 'Relancez le tunnel : npm run dev:tunnel:launchd',
      })
    } else {
      const health = await curlHealth(`${publicUrl}/health`, HEALTH_TIMEOUT_MS)
      checks.push({
        name: 'Tunnel / URL publique',
        ok: health.ok,
        detail: health.ok
          ? `${publicUrl}/health → ${health.code}`
          : `${publicUrl}/health → ${health.code || health.body}`,
        fix: health.ok
          ? null
          : 'Relancez le tunnel : npm run dev:tunnel:launchd',
      })
    }

    // 3) Subscriptions Shopify = callback attendu
    if (connection.provider !== 'shopify') {
      checks.push({
        name: 'Subscriptions Shopify',
        ok: false,
        detail: 'Diagnostic réservé à Shopify',
        fix: null,
      })
    } else {
      try {
        const adapter = this.registry.get('shopify') as ShopifyAdapter
        const listed = await withTimeout(
          adapter.listWebhookSubscriptions(connection),
          SHOPIFY_LIST_TIMEOUT_MS,
          'Timeout liste webhooks Shopify',
        )
        const needed = ['ORDERS_CREATE', 'ORDERS_UPDATED', 'ORDERS_CANCELLED', 'APP_UNINSTALLED']
        const missing = needed.filter(
          (t) =>
            !listed.subscriptions.some((s) => s.topic === t && s.callbackUrl === expectedCallback),
        )
        const wrong = listed.subscriptions
          .filter((s) => needed.includes(s.topic) && s.callbackUrl !== expectedCallback)
          .map((s) => `${s.topic}→${s.callbackUrl}`)
        const ok = missing.length === 0 && wrong.length === 0
        checks.push({
          name: 'Subscriptions Shopify',
          ok,
          detail: ok
            ? `${listed.subscriptions.length} subs → ${expectedCallback}`
            : [
                missing.length ? `manquantes=[${missing.join(',')}]` : null,
                wrong.length ? `mauvais callback=[${wrong.join(',')}]` : null,
              ]
                .filter(Boolean)
                .join(' · ')
                .slice(0, 400),
          fix: ok
            ? null
            : 'Ré-enregistrez les webhooks (Ré-autoriser ou DEV_DOCTOR_REREGISTER=1 npm run dev:doctor)',
        })
      } catch (err) {
        checks.push({
          name: 'Subscriptions Shopify',
          ok: false,
          detail: err instanceof Error ? err.message : String(err),
          fix: 'Vérifiez le token Shopify (Ré-autoriser) et que l’API GraphQL répond',
        })
      }
    }

    // 4) Dernier webhook (silence vs sync)
    const webhookAt = connection.lastWebhookAt?.getTime() ?? null
    const syncAt = Math.max(
      connection.lastReconciledAt?.getTime() ?? 0,
      connection.lastSyncAt?.getTime() ?? 0,
    )
    const ageMs = webhookAt != null ? Date.now() - webhookAt : null
    const silent =
      webhookAt == null ||
      (ageMs != null && ageMs > 15 * 60_000 && syncAt > 0 && syncAt > webhookAt)
    checks.push({
      name: 'Dernier webhook',
      ok: !silent,
      detail:
        webhookAt == null
          ? 'jamais reçu'
          : `il y a ${formatDurationFr(ageMs!)}${
              syncAt > 0 ? ` · dernière sync il y a ${formatDurationFr(Date.now() - syncAt)}` : ''
            }${silent ? ' · SYNC-ONLY' : ''}`,
      fix: silent
        ? 'Corrigez tunnel + subscriptions, puis créez une commande test sur Shopify'
        : null,
    })

    return { checks, generatedAt: new Date().toISOString() }
  }
}

async function withTimeout<T>(p: Promise<T>, ms: number, message: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      p,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new Error(message)), ms)
      }),
    ])
  } finally {
    if (timer) clearTimeout(timer)
  }
}

async function curlHealth(
  url: string,
  timeoutMs = HEALTH_TIMEOUT_MS,
): Promise<{ ok: boolean; code: number; body: string }> {
  const ac = new AbortController()
  const t = setTimeout(() => ac.abort(), timeoutMs)
  try {
    const res = await fetch(url, { signal: ac.signal })
    const body = (await res.text()).slice(0, 120)
    return { ok: res.ok, code: res.status, body }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    const aborted = /abort/i.test(msg)
    return { ok: false, code: 0, body: aborted ? `timeout ${timeoutMs}ms` : msg }
  } finally {
    clearTimeout(t)
  }
}
