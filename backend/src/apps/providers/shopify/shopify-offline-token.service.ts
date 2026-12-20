import { Injectable, Logger } from '@nestjs/common'
import type { AppConnection, Prisma } from '@prisma/client'

import { PrismaService } from '../../../prisma/prisma.service'
import { jobTenantIdFilter, jobTenantIds } from '../../../common/jobs-scope'
import { CredentialsCryptoService } from '../../core/credentials-crypto'
import { isProviderAuthError, ProviderAuthError } from '../../core/provider-auth-error'
import { readShopifyErrorResponse } from './shopify-http-error'
import {
  accessTokenNeedsRefresh,
  applyShopifyTokenResponse,
  isExpiringOfflineToken,
  isLegacyNonExpiringToken,
  isNonExpiringTokenRejected,
  isShopifyRefreshRejectedStatus,
  refreshTokenIsExpired,
  refreshTokenNeedsJobRefresh,
  SHOPIFY_RECONNECT_REQUIRED_MESSAGE,
  shopifyOfflineTokenKind,
  shopifyReconnectRequired,
  type ShopifyOfflineCredentials,
  type ShopifyTokenEndpointResponse,
} from './shopify-offline-token'
import { shopifyGraphqlRequest, type ShopifyGraphqlRequestArgs, type ShopifyGraphqlResponse } from './shopify-graphql'

type FetchLike = typeof fetch

const REFRESH_TX_TIMEOUT_MS = 20_000
const REFRESH_TX_MAX_WAIT_MS = 10_000

@Injectable()
export class ShopifyOfflineTokenService {
  private readonly logger = new Logger(ShopifyOfflineTokenService.name)
  private readonly inflight = new Map<string, Promise<AppConnection>>()
  fetchImpl: FetchLike = globalThis.fetch

  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CredentialsCryptoService,
  ) {}

  decrypt(connection: { credentialsEnc: string }): ShopifyOfflineCredentials {
    return this.crypto.decryptJson<ShopifyOfflineCredentials>(connection.credentialsEnc)
  }

  publicFlags(connection: {
    provider: string
    credentialsEnc?: string
    lastError?: string | null
    authFailureCount?: number
  }) {
    if (connection.provider !== 'shopify' || !connection.credentialsEnc) {
      return { shopifyOfflineToken: null as 'expiring' | 'legacy' | null, shopifyReconnectRequired: false }
    }
    try {
      const creds = this.decrypt({ credentialsEnc: connection.credentialsEnc })
      return {
        shopifyOfflineToken: shopifyOfflineTokenKind(creds),
        shopifyReconnectRequired:
          shopifyReconnectRequired(creds) || /reconnexion requise/i.test(connection.lastError ?? ''),
      }
    } catch {
      return { shopifyOfflineToken: null, shopifyReconnectRequired: false }
    }
  }

  /** Refresh if the access token expires in < 5 min. Legacy non-expiring tokens are unchanged. */
  async ensureFreshConnection(connection: AppConnection, opts?: { force?: boolean }): Promise<AppConnection> {
    const creds = this.safeDecrypt(connection)
    if (!creds) return connection
    if (creds.refreshRejected || refreshTokenIsExpired(creds)) {
      await this.markReconnectRequired(connection.id)
      throw new ProviderAuthError(SHOPIFY_RECONNECT_REQUIRED_MESSAGE, 401)
    }
    if (isLegacyNonExpiringToken(creds) || !isExpiringOfflineToken(creds)) return connection
    if (!opts?.force && !accessTokenNeedsRefresh(creds)) return connection
    return this.refreshSerialized(connection.id, Boolean(opts?.force))
  }

  async runGraphql<T>(
    connection: AppConnection,
    args: Omit<ShopifyGraphqlRequestArgs, 'shop' | 'accessToken'> & { shop?: string; accessToken?: string },
  ): Promise<ShopifyGraphqlResponse<T>> {
    const fresh = await this.ensureFreshConnection(connection)
    const creds = this.decrypt(fresh)
    if (!creds.shop || !creds.accessToken) {
      throw new ProviderAuthError(SHOPIFY_RECONNECT_REQUIRED_MESSAGE, 401)
    }
    try {
      return await shopifyGraphqlRequest<T>({
        ...args,
        shop: args.shop || creds.shop,
        accessToken: creds.accessToken,
      })
    } catch (err) {
      if (!isProviderAuthError(err) || err.statusCode !== 401) {
        if (isProviderAuthError(err) && err.statusCode === 403 && isNonExpiringTokenRejected(err.message)) {
          await this.markReconnectRequired(fresh.id)
          throw new ProviderAuthError(SHOPIFY_RECONNECT_REQUIRED_MESSAGE, 403)
        }
        throw err
      }
      if (isLegacyNonExpiringToken(creds)) throw err
      const retried = await this.ensureFreshConnection(fresh, { force: true })
      const next = this.decrypt(retried)
      if (!next.shop || !next.accessToken) throw err
      return shopifyGraphqlRequest<T>({
        ...args,
        shop: args.shop || next.shop,
        accessToken: next.accessToken,
      })
    }
  }

  async refreshDueConnections(): Promise<{ checked: number; refreshed: number; reconnect: number; failed: number }> {
    const ids = await jobTenantIds(this.prisma)
    // tenant-scope-ignore: platform job scans Shopify connections (allowlist via jobTenantIdFilter)
    const rows = await this.prisma.appConnection.findMany({
      where: { provider: 'shopify', status: { in: ['CONNECTED', 'ERROR'] }, ...jobTenantIdFilter(ids) },
    })
    let refreshed = 0
    let reconnect = 0
    let failed = 0
    for (const row of rows) {
      try {
        const creds = this.safeDecrypt(row)
        if (!creds || isLegacyNonExpiringToken(creds) || !isExpiringOfflineToken(creds)) continue
        if (creds.refreshRejected || refreshTokenIsExpired(creds)) {
          await this.markReconnectRequired(row.id)
          reconnect += 1
          continue
        }
        if (!refreshTokenNeedsJobRefresh(creds) && !accessTokenNeedsRefresh(creds)) continue
        await this.ensureFreshConnection(row, {
          force: refreshTokenNeedsJobRefresh(creds) && !accessTokenNeedsRefresh(creds),
        })
        refreshed += 1
      } catch (err) {
        if (isProviderAuthError(err)) reconnect += 1
        else {
          failed += 1
          this.logger.warn(`token refresh ${row.id}: ${err instanceof Error ? err.message : String(err)}`)
        }
      }
    }
    return { checked: rows.length, refreshed, reconnect, failed }
  }

  async markReconnectRequired(
    connectionId: string,
    db: Prisma.TransactionClient | PrismaService = this.prisma,
  ): Promise<void> {
    const row = await db.appConnection.findUnique({ where: { id: connectionId } })
    if (!row) return
    if (row.status === 'ERROR' && /reconnexion requise/i.test(row.lastError ?? '')) return
    let creds: ShopifyOfflineCredentials | null = null
    try {
      creds = this.decrypt(row)
    } catch {
      creds = null
    }
    await db.appConnection.update({
      where: { id: connectionId },
      data: {
        status: 'ERROR',
        lastError: SHOPIFY_RECONNECT_REQUIRED_MESSAGE,
        authFailureCount: Math.max(row.authFailureCount, 1),
        ...(creds ? { credentialsEnc: this.crypto.encryptJson({ ...creds, refreshRejected: true }) } : {}),
      },
    })
  }

  private safeDecrypt(connection: AppConnection): ShopifyOfflineCredentials | null {
    try {
      return this.decrypt(connection)
    } catch {
      return null
    }
  }

  private refreshSerialized(connectionId: string, force: boolean): Promise<AppConnection> {
    const existing = this.inflight.get(connectionId)
    if (existing) return existing
    const pending = this.refreshLocked(connectionId, force).finally(() => {
      this.inflight.delete(connectionId)
    })
    this.inflight.set(connectionId, pending)
    return pending
  }

  private async refreshLocked(connectionId: string, force: boolean): Promise<AppConnection> {
    const run = async (db: Prisma.TransactionClient | PrismaService) => {
      const row = await db.appConnection.findUnique({ where: { id: connectionId } })
      if (!row) return { kind: 'missing' as const }
      const creds = this.decrypt(row)
      if (creds.refreshRejected || refreshTokenIsExpired(creds)) {
        return { kind: 'reconnect' as const }
      }
      if (!force && !accessTokenNeedsRefresh(creds)) return { kind: 'ok' as const, row }
      try {
        const next = await this.exchangeRefreshToken(row, creds, db)
        return { kind: 'ok' as const, row: next }
      } catch (err) {
        if (isProviderAuthError(err)) return { kind: 'reconnect' as const }
        throw err
      }
    }

    const result =
      typeof this.prisma.$transaction === 'function'
        ? await this.prisma.$transaction(
            async (tx) => {
              await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`shopify-token:${connectionId}`}, 0))`
              return run(tx)
            },
            { timeout: REFRESH_TX_TIMEOUT_MS, maxWait: REFRESH_TX_MAX_WAIT_MS },
          )
        : await run(this.prisma)

    if (result.kind === 'ok') return result.row
    await this.markReconnectRequired(connectionId)
    throw new ProviderAuthError(SHOPIFY_RECONNECT_REQUIRED_MESSAGE, 401)
  }

  private async exchangeRefreshToken(
    connection: AppConnection,
    creds: ShopifyOfflineCredentials,
    db: Prisma.TransactionClient | PrismaService,
  ): Promise<AppConnection> {
    const shop = creds.shop?.trim()
    const refreshToken = creds.refreshToken?.trim()
    if (!shop || !refreshToken || !creds.clientId || !creds.clientSecret) {
      throw new ProviderAuthError(SHOPIFY_RECONNECT_REQUIRED_MESSAGE, 401)
    }

    const body = new URLSearchParams({
      client_id: creds.clientId,
      client_secret: creds.clientSecret,
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
    })
    let res: Response
    try {
      res = await this.fetchImpl(`https://${shop}/admin/oauth/access_token`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'application/json',
        },
        body,
      })
    } catch (err) {
      this.logger.warn(
        `Shopify refresh transport ${connection.id}: ${err instanceof Error ? err.message : String(err)}`,
      )
      throw err
    }

    if (!res.ok) {
      const detail = await readShopifyErrorResponse(res, 'oauthRefreshToken')
      this.logger.error(`Shopify ${detail.message}`)
      if (isShopifyRefreshRejectedStatus(res.status, detail.body) || res.status === 401) {
        throw new ProviderAuthError(SHOPIFY_RECONNECT_REQUIRED_MESSAGE, 401)
      }
      throw new Error(detail.message)
    }

    const json = (await res.json()) as ShopifyTokenEndpointResponse
    if (!json.access_token) {
      throw new ProviderAuthError(SHOPIFY_RECONNECT_REQUIRED_MESSAGE, 401)
    }
    const next = applyShopifyTokenResponse(creds, json)
    return db.appConnection.update({
      where: { id: connection.id },
      data: { credentialsEnc: this.crypto.encryptJson(next as Record<string, unknown>) },
    })
  }
}
