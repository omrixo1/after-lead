import { Injectable, Logger, OnModuleInit } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'

import { expectedWebhookCallbackUrl } from './webhook-routing'
import {
  normalizePublicApiBase,
  quickTunnelBlockReason,
  readPublicApiUrlFromEnvFile,
} from './public-api-url.util'

/**
 * Source de vérité PUBLIC_API_URL : fichier backend/.env (via ConfigService),
 * jamais un process.env shell stale / quick tunnel mort.
 */
@Injectable()
export class PublicApiUrlService implements OnModuleInit {
  private readonly logger = new Logger(PublicApiUrlService.name)
  private baseUrl = 'http://localhost:5001'
  private blockedReason: string | null = null

  constructor(private readonly config: ConfigService) {}

  onModuleInit() {
    const fileValue = readPublicApiUrlFromEnvFile()
    const processVal = process.env.PUBLIC_API_URL?.trim() || null
    const configVal = this.config.get<string>('PUBLIC_API_URL')?.trim() || null

    if (fileValue && processVal && normalizePublicApiBase(fileValue) !== normalizePublicApiBase(processVal)) {
      this.logger.warn(
        `PUBLIC_API_URL stale shell env: process.env=${processVal} .env=${fileValue} — using .env file value`,
      )
    }

    // Préférer le fichier .env quand présent (shell override dotenv sinon).
    const chosen = fileValue || configVal || 'http://localhost:5001'
    this.baseUrl = normalizePublicApiBase(chosen)

    const allow = this.allowQuickTunnel()
    const tunnelBlock = quickTunnelBlockReason(this.baseUrl, allow)
    if (tunnelBlock) {
      this.blockedReason = tunnelBlock
      this.logger.error(tunnelBlock)
    }
  }

  /** Base URL publique sans slash final. */
  getBaseUrl(): string {
    return this.baseUrl
  }

  /** Shared legacy URL, or this connection's own URL once it uses per-connection routing. */
  webhookCallbackUrl(connection?: { id: string; settings?: unknown } | null): string {
    return expectedWebhookCallbackUrl(this.baseUrl, 'shopify', connection)
  }

  /** Raison de blocage (quick tunnel, etc.) ou null. */
  getBlockedReason(): string | null {
    return this.blockedReason
  }

  assertUsableForWebhookRegistration(): void {
    const reason = quickTunnelBlockReason(this.baseUrl, this.allowQuickTunnel())
    if (reason) {
      this.blockedReason = reason
      throw new Error(reason)
    }
  }

  /**
   * GET {PUBLIC_API_URL}/health via DNS public, timeout 5s.
   * Retourne true seulement si HTTP 2xx.
   */
  async isPublicHealthReachable(timeoutMs = 5_000): Promise<boolean> {
    const url = `${this.baseUrl}/health`
    const ac = new AbortController()
    const timer = setTimeout(() => ac.abort(), timeoutMs)
    try {
      const res = await fetch(url, {
        method: 'GET',
        signal: ac.signal,
        redirect: 'follow',
        headers: { accept: 'application/json, text/plain, */*' },
      })
      return res.ok
    } catch (err) {
      this.logger.warn(
        `PUBLIC_API_URL health check failed url=${url}: ${err instanceof Error ? err.message : String(err)}`,
      )
      return false
    } finally {
      clearTimeout(timer)
    }
  }

  /** Attend jusqu’à maxWaitMs que /health réponde (boot Nest + tunnel). */
  async waitUntilPublicHealthReachable(opts?: {
    maxWaitMs?: number
    timeoutMs?: number
    intervalMs?: number
  }): Promise<boolean> {
    const maxWaitMs = opts?.maxWaitMs ?? 20_000
    const timeoutMs = opts?.timeoutMs ?? 5_000
    const intervalMs = opts?.intervalMs ?? 500
    const deadline = Date.now() + maxWaitMs
    while (Date.now() <= deadline) {
      if (await this.isPublicHealthReachable(timeoutMs)) return true
      await new Promise((r) => setTimeout(r, intervalMs))
    }
    return false
  }

  private allowQuickTunnel() {
    const v = this.config.get<string>('ALLOW_QUICK_TUNNEL')
    return v === '1' || v === 'true'
  }
}
