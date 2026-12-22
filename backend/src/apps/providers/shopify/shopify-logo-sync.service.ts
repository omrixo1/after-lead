import { Injectable, Logger, Optional } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import type { AppConnection } from '@prisma/client'

import { jobTenantIds, jobTenantIdFilter } from '../../../common/jobs-scope'
import { PrismaService } from '../../../prisma/prisma.service'
import { resolveStoredLogoUrl } from '../../../tenant/logo-url'
import { CredentialsCryptoService } from '../../core/credentials-crypto'
import { ConnectionsService } from '../../core/connections.service'
import { shopifyGraphqlRequest } from './shopify-graphql'
import { ShopifyOfflineTokenService } from './shopify-offline-token.service'

const DEFAULT_API_VERSION = '2026-10'

type ShopifyCreds = {
  accessToken?: string
  shop?: string
  storefrontAccessToken?: string
}

const BRAND_QUERY = `query BrandLogo {
  shop {
    brand {
      squareLogo { image { url } }
      logo { image { url } }
    }
  }
}`

const CREATE_SF_TOKEN = `mutation StorefrontAccessTokenCreate($input: StorefrontAccessTokenInput!) {
  storefrontAccessTokenCreate(input: $input) {
    storefrontAccessToken { accessToken title }
    userErrors { field message }
  }
}`

/**
 * Resolve and cache a tenant workspace logo from Shopify Brand GraphQL only:
 * squareLogo.image.url, else logo.image.url. Never the shop domain, theme, or favicon.
 * Manual TenantCompany.logo still wins at read time (see pickWorkspaceLogo).
 */
@Injectable()
export class ShopifyLogoSyncService {
  private readonly logger = new Logger(ShopifyLogoSyncService.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly connections: ConnectionsService,
    private readonly crypto: CredentialsCryptoService,
    private readonly config: ConfigService,
    @Optional() private readonly tokens?: ShopifyOfflineTokenService,
  ) {}

  private apiVersion() {
    return this.config.get<string>('SHOPIFY_API_VERSION')?.trim() || DEFAULT_API_VERSION
  }

  /** After OAuth connect or daily cron — pick primary Shopify connection for the tenant. */
  async refreshForTenant(tenantId: string, preferredConnectionId?: string): Promise<string | null> {
    const connection = preferredConnectionId
      ? await this.prisma.appConnection.findFirst({
          where: { id: preferredConnectionId, tenantId, provider: 'shopify', status: 'CONNECTED' },
        })
      : await this.prisma.appConnection.findFirst({
          where: { tenantId, provider: 'shopify', status: 'CONNECTED' },
          orderBy: { updatedAt: 'desc' },
        })
    if (!connection) return null
    return this.refreshForConnection(connection)
  }

  async refreshForConnection(connection: AppConnection): Promise<string | null> {
    const shop = connection.externalAccountId?.trim().toLowerCase()
    if (!shop) return null
    if (this.tokens) {
      try {
        connection = await this.tokens.ensureFreshConnection(connection)
      } catch (err) {
        this.logger.warn(
          `logo sync token refresh connection=${connection.id}: ${err instanceof Error ? err.message : String(err)}`,
        )
        return null
      }
    }
    let creds: ShopifyCreds
    try {
      creds = this.crypto.decryptJson<ShopifyCreds>(connection.credentialsEnc)
    } catch (err) {
      this.logger.warn(
        `logo sync decrypt failed connection=${connection.id}: ${err instanceof Error ? err.message : String(err)}`,
      )
      return null
    }
    const accessToken = creds.accessToken?.trim()
    if (!accessToken) return null

    const fetched = await this.fetchBrandLogo(shop, accessToken, connection, creds)
    if (!fetched.ok) return null
    const url = await resolveStoredLogoUrl(fetched.url)

    await this.prisma.tenant.update({
      where: { id: connection.tenantId },
      data: {
        logoUrl: url,
        logoFetchedAt: new Date(),
      },
    })
    return url
  }

  /** Cron body: refresh all connected Shopify shops (respects JOBS_TENANT_ALLOWLIST). */
  async refreshAllConnected(): Promise<{ ok: number; fail: number }> {
    const ids = await jobTenantIds(this.prisma)
    const rows = await this.prisma.appConnection.findMany({
      where: {
        provider: 'shopify',
        status: 'CONNECTED',
        ...jobTenantIdFilter(ids),
      },
      orderBy: { updatedAt: 'desc' },
    })
    // One connection per tenant (most recently updated).
    const byTenant = new Map<string, AppConnection>()
    for (const row of rows) {
      if (!byTenant.has(row.tenantId)) byTenant.set(row.tenantId, row)
    }
    let ok = 0
    let fail = 0
    for (const conn of byTenant.values()) {
      try {
        await this.refreshForConnection(conn)
        ok += 1
      } catch (err) {
        fail += 1
        this.logger.warn(
          `logo sync tenant=${conn.tenantId}: ${err instanceof Error ? err.message : String(err)}`,
        )
      }
    }
    return { ok, fail }
  }

  private async ensureStorefrontToken(
    shop: string,
    adminToken: string,
    connection: AppConnection,
    creds: ShopifyCreds,
  ): Promise<string | null> {
    const existing = creds.storefrontAccessToken?.trim()
    if (existing) return existing
    try {
      const gqlArgs = {
        apiVersion: this.apiVersion(),
        operation: 'storefrontAccessTokenCreate',
        query: CREATE_SF_TOKEN,
        variables: { input: { title: 'After Lead brand logo' } },
        logger: this.logger,
      }
      const data = this.tokens
        ? await this.tokens.runGraphql<{
            storefrontAccessTokenCreate?: {
              storefrontAccessToken?: { accessToken?: string } | null
              userErrors?: Array<{ message?: string }>
            }
          }>(connection, gqlArgs)
        : await shopifyGraphqlRequest<{
            storefrontAccessTokenCreate?: {
              storefrontAccessToken?: { accessToken?: string } | null
              userErrors?: Array<{ message?: string }>
            }
          }>({
            shop,
            accessToken: adminToken,
            ...gqlArgs,
          })
      const token = data.data.storefrontAccessTokenCreate?.storefrontAccessToken?.accessToken?.trim()
      if (!token) {
        const msgs = data.data.storefrontAccessTokenCreate?.userErrors?.map((e) => e.message).filter(Boolean)
        this.logger.warn(`storefrontAccessTokenCreate empty: ${msgs?.join('; ') || 'no token'}`)
        return null
      }
      const latest = await this.prisma.appConnection.findUnique({ where: { id: connection.id } })
      const latestCreds = latest
        ? this.crypto.decryptJson<ShopifyCreds>(latest.credentialsEnc)
        : creds
      const nextCreds = { ...latestCreds, storefrontAccessToken: token }
      await this.connections.markConnected(connection.id, { credentials: nextCreds })
      return token
    } catch (err) {
      this.logger.warn(
        `storefrontAccessTokenCreate failed: ${err instanceof Error ? err.message : String(err)}`,
      )
      return null
    }
  }

  private async fetchBrandLogo(
    shop: string,
    adminToken: string,
    connection: AppConnection,
    creds: ShopifyCreds,
  ): Promise<{ ok: true; url: string | null } | { ok: false }> {
    const sfToken = await this.ensureStorefrontToken(shop, adminToken, connection, creds)
    if (!sfToken) return { ok: false }
    try {
      const res = await fetch(`https://${shop}/api/${this.apiVersion()}/graphql.json`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Shopify-Storefront-Access-Token': sfToken,
        },
        body: JSON.stringify({ query: BRAND_QUERY }),
      })
      if (!res.ok) {
        this.logger.warn(`Storefront brand HTTP ${res.status} shop=${shop}`)
        return { ok: false }
      }
      const json = (await res.json()) as {
        data?: {
          shop?: {
            brand?: {
              squareLogo?: { image?: { url?: string } | null } | null
              logo?: { image?: { url?: string } | null } | null
            } | null
          }
        }
        errors?: Array<{ message?: string }>
      }
      if (json.errors?.length) {
        this.logger.warn(`Storefront brand errors: ${json.errors.map((e) => e.message).join('; ')}`)
        if (!json.data?.shop) return { ok: false }
      }
      const brand = json.data?.shop?.brand
      const square = brand?.squareLogo?.image?.url?.trim()
      if (square) return { ok: true, url: square }
      const logo = brand?.logo?.image?.url?.trim()
      return { ok: true, url: logo || null }
    } catch (err) {
      this.logger.warn(`Storefront brand fetch: ${err instanceof Error ? err.message : String(err)}`)
      return { ok: false }
    }
  }
}
