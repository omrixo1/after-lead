import { Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import type { AppConnection, Prisma } from '@prisma/client'

import { ConnectionsService } from '../apps/core/connections.service'
import { CredentialsCryptoService } from '../apps/core/credentials-crypto'
import {
  respectShopifyThrottle,
  sleepMs,
} from '../apps/providers/shopify/shopify-orders-fetch'
import {
  mapGraphqlProductsPage,
  PRODUCTS_BULK_QUERY,
  SHOPIFY_PRODUCTS_PAGE_SIZE,
} from '../apps/providers/shopify/shopify-products-fetch'
import { DEFAULT_SHOPIFY_API_VERSION } from '../apps/providers/shopify/shopify.adapter'
import type { ShopifyCredentials } from '../apps/providers/shopify/shopify-verify'
import { PrismaService } from '../prisma/prisma.service'
import { CatalogSyncService } from './catalog-sync.service'

@Injectable()
export class ShopifyCatalogSyncService {
  private readonly logger = new Logger(ShopifyCatalogSyncService.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly connections: ConnectionsService,
    private readonly crypto: CredentialsCryptoService,
    private readonly catalog: CatalogSyncService,
    private readonly config: ConfigService,
  ) {}

  async importConnection(
    connection: AppConnection,
    opts?: { importShopifyStock?: boolean },
  ): Promise<{ upserted: number }> {
    const creds = this.crypto.decryptJson<ShopifyCredentials>(connection.credentialsEnc)
    if (!creds.accessToken || !creds.shop) {
      throw new Error('Connexion Shopify sans token')
    }
    const version =
      this.config.get<string>('SHOPIFY_API_VERSION')?.trim() || DEFAULT_SHOPIFY_API_VERSION
    let cursor: string | null = null
    let upserted = 0
    let page = 0
    do {
      page += 1
      const res = await fetch(`https://${creds.shop}/admin/api/${version}/graphql.json`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Shopify-Access-Token': creds.accessToken,
        },
        body: JSON.stringify({
          query: PRODUCTS_BULK_QUERY,
          variables: { cursor, first: SHOPIFY_PRODUCTS_PAGE_SIZE },
        }),
      })
      const retryAfter = res.headers.get('Retry-After')
      const json = (await res.json()) as unknown
      const mapped = mapGraphqlProductsPage(json)
      await respectShopifyThrottle({
        throttleStatus: mapped.throttleStatus,
        retryAfterSec: retryAfter ? Number(retryAfter) : null,
        sleep: sleepMs,
      })
      if (!res.ok) {
        throw new Error(`Shopify products GraphQL HTTP ${res.status}`)
      }
      for (const input of mapped.variants) {
        await this.catalog.upsertCatalogVariant({
          tenantId: connection.tenantId,
          connectionId: connection.id,
          input,
          importShopifyStock: Boolean(opts?.importShopifyStock),
        })
        upserted += 1
      }
      cursor = mapped.hasNextPage ? mapped.endCursor : null
      this.logger.log(
        `Catalog sync ${connection.externalAccountId} page=${page} upserted=${upserted}`,
      )
    } while (cursor)

    await this.connections.touchSync(connection.id)
    const settings = (connection.settings ?? {}) as Record<string, unknown>
    await this.prisma.appConnection.update({
      where: { id: connection.id },
      data: {
        settings: {
          ...settings,
          importShopifyStock: Boolean(opts?.importShopifyStock),
          catalogSyncedAt: new Date().toISOString(),
        } as Prisma.InputJsonValue,
      },
    })

    return { upserted }
  }
}
