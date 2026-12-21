import { Injectable } from '@nestjs/common'
import type { AppConnection } from '@prisma/client'

import { type ApiText, obsText } from '../../common/api-text'
import { AppRegistry } from './app-registry'
import { PublicApiUrlService } from './public-api-url.service'
import { ShopifyAdapter } from '../providers/shopify/shopify.adapter'
import { isConnectionSyncLate, readMissedByWebhook } from './connection-sync-health'

export type WebhookDiagnoseCheck = {
  name: string
  ok: boolean
  detail: string
  /** Action suggérée si FAIL. */
  fix?: string | null
  /** Translatable `name` / `detail` / `fix` (catalog code + params); the FR strings stay for older clients. */
  nameText?: ApiText
  detailText?: ApiText
  fixText?: ApiText
}

const HEALTH_TIMEOUT_MS = 5_000
const SHOPIFY_LIST_TIMEOUT_MS = 8_000
const LIST_TIMEOUT = obsText('detail', 'apps.diag.listTimeout')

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
    const expectedCallback = this.publicApi.webhookCallbackUrl(connection)
    const port = process.env.PORT || '5001'

    // 1) Nest / API local
    const local = await curlHealth(`http://127.0.0.1:${port}/health`, HEALTH_TIMEOUT_MS)
    checks.push({
      name: 'Nest / API',
      ok: local.ok,
      detail: local.ok
        ? `http://127.0.0.1:${port}/health → ${local.code}`
        : `http://127.0.0.1:${port}/health → ${local.code || local.body}`,
      ...(local.ok ? { fix: null } : obsText('fix', 'apps.diag.restartApi')),
    })

    // 2) Tunnel / URL publique joignable (timeout court)
    if (!publicUrl) {
      checks.push({
        ...obsText('name', 'apps.diag.tunnel'),
        ok: false,
        ...obsText('detail', 'apps.diag.publicUrlEmpty'),
        ...obsText('fix', 'apps.diag.restartTunnel'),
      })
    } else {
      const health = await curlHealth(`${publicUrl}/health`, HEALTH_TIMEOUT_MS)
      checks.push({
        ...obsText('name', 'apps.diag.tunnel'),
        ok: health.ok,
        detail: health.ok
          ? `${publicUrl}/health → ${health.code}`
          : `${publicUrl}/health → ${health.code || health.body}`,
        ...(health.ok ? { fix: null } : obsText('fix', 'apps.diag.restartTunnel')),
      })
    }

    // 3) Subscriptions Shopify = callback attendu
    if (connection.provider !== 'shopify') {
      checks.push({
        ...obsText('name', 'apps.diag.subscriptions'),
        ok: false,
        ...obsText('detail', 'apps.diag.shopifyOnly'),
        fix: null,
      })
    } else {
      try {
        const adapter = this.registry.get('shopify') as ShopifyAdapter
        const listed = await withTimeout(
          adapter.listWebhookSubscriptions(connection),
          SHOPIFY_LIST_TIMEOUT_MS,
          LIST_TIMEOUT.detail,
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
        const topics = missing.join(',')
        const callbacks = wrong.join(',').slice(0, 300)
        checks.push({
          ...obsText('name', 'apps.diag.subscriptions'),
          ok,
          ...(ok
            ? { detail: `${listed.subscriptions.length} subs → ${expectedCallback}` }
            : missing.length && wrong.length
              ? obsText('detail', 'apps.diag.missingAndWrong', { topics, callbacks })
              : missing.length
                ? obsText('detail', 'apps.diag.missingTopics', { topics })
                : obsText('detail', 'apps.diag.wrongCallback', { callbacks })),
          ...(ok ? { fix: null } : obsText('fix', 'apps.diag.reregister')),
        })
      } catch (err) {
        checks.push({
          ...obsText('name', 'apps.diag.subscriptions'),
          ok: false,
          ...(err instanceof Error && err.message === LIST_TIMEOUT.detail
            ? LIST_TIMEOUT
            : { detail: err instanceof Error ? err.message : String(err) }),
          ...obsText('fix', 'apps.diag.checkToken'),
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
    const silent = isConnectionSyncLate(connection)
    const missed = readMissedByWebhook(connection.settings)
    const flag = silent ? ` · missedByWebhook=${missed}` : ''
    checks.push({
      ...obsText('name', 'apps.diag.lastWebhook'),
      ok: !silent,
      ...(webhookAt == null
        ? obsText('detail', 'apps.diag.neverReceived')
        : syncAt > 0
          ? obsText('detail', 'apps.diag.lastWebhookAgeSync', {
              durationMs: ageMs!,
              syncDurationMs: Date.now() - syncAt,
              flag,
            })
          : obsText('detail', 'apps.diag.lastWebhookAge', { durationMs: ageMs!, flag })),
      ...(silent ? obsText('fix', 'apps.diag.fixSilent') : { fix: null }),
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
