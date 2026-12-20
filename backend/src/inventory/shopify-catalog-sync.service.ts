import { BadRequestException, Inject, Injectable, Logger, Optional, forwardRef } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import type { AppConnection, Prisma } from '@prisma/client'

import { AppRegistry } from '../apps/core/app-registry'
import { ConnectionsService } from '../apps/core/connections.service'
import { CredentialsCryptoService } from '../apps/core/credentials-crypto'
import {
  respectShopifyThrottle,
  sleepMs,
} from '../apps/providers/shopify/shopify-orders-fetch'
import {
  mapGraphqlProductsPage,
  PRODUCTS_BULK_QUERY,
  PRODUCTS_BULK_QUERY_LIGHT,
  SHOPIFY_PRODUCTS_PAGE_SIZE,
} from '../apps/providers/shopify/shopify-products-fetch'
import {
  DEFAULT_SHOPIFY_API_VERSION,
  ShopifyAdapter,
} from '../apps/providers/shopify/shopify.adapter'
import {
  isShopifyGraphqlError,
  shopifyGraphqlRequest,
} from '../apps/providers/shopify/shopify-graphql'
import type { ShopifyCredentials } from '../apps/providers/shopify/shopify-verify'
import { parseShopifyScopes, resolveShopifyScopesCsv } from '../apps/providers/shopify/shopify-scopes'
import { isProviderAuthError } from '../apps/core/provider-auth-error'
import { ShopifyOfflineTokenService } from '../apps/providers/shopify/shopify-offline-token.service'
import { apiMessage } from '../common/api-text'
import { OrderLineBackfillService } from '../orders/order-line-backfill.service'
import { PrismaService } from '../prisma/prisma.service'
import { CatalogSyncService } from './catalog-sync.service'
import { StockSourceMode } from '@prisma/client'

export type CatalogSyncResult = {
  upserted: number
  products: number
  variants: number
  mappings: number
  stockImported: number
  pages: number
}

@Injectable()
export class ShopifyCatalogSyncService {
  private readonly logger = new Logger(ShopifyCatalogSyncService.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly connections: ConnectionsService,
    private readonly crypto: CredentialsCryptoService,
    private readonly catalog: CatalogSyncService,
    private readonly config: ConfigService,
    private readonly registry: AppRegistry,
    @Optional()
    @Inject(forwardRef(() => OrderLineBackfillService))
    private readonly backfill?: OrderLineBackfillService,
    @Optional() private readonly tokens?: ShopifyOfflineTokenService,
  ) {}

  async importConnection(
    connection: AppConnection,
    opts?: { importChannelStock?: boolean },
  ): Promise<CatalogSyncResult> {
    if (this.tokens) {
      connection = await this.tokens.ensureFreshConnection(connection)
    }
    let creds = this.crypto.decryptJson<ShopifyCredentials>(connection.credentialsEnc)
    if (!creds.accessToken || !creds.shop) {
      throw new BadRequestException(apiMessage('inventory.shopifyNoToken'))
    }

    // Rafraîchir grantedScopes (badge « Permissions à mettre à jour »)
    try {
      const shopify = this.registry.get('shopify') as ShopifyAdapter
      const grantedScopes = await shopify.fetchGrantedScopes(connection)
      const requiredScopes = parseShopifyScopes(
        resolveShopifyScopesCsv(this.config.get<string>('SHOPIFY_SCOPES')),
      )
      const settings0 = (connection.settings ?? {}) as Record<string, unknown>
      connection = await this.prisma.appConnection.update({
        where: { id: connection.id },
        data: {
          settings: {
            ...settings0,
            grantedScopes,
            requiredScopes,
            scopesSyncedAt: new Date().toISOString(),
          } as Prisma.InputJsonValue,
        },
      })
      creds = this.crypto.decryptJson<ShopifyCredentials>(connection.credentialsEnc)
    } catch (err) {
      this.logger.warn(`scopes refresh: ${err instanceof Error ? err.message : String(err)}`)
    }

    const version =
      this.config.get<string>('SHOPIFY_API_VERSION')?.trim() || DEFAULT_SHOPIFY_API_VERSION
    const tenantSettings = await this.prisma.tenantInventorySettings.findUnique({
      where: { tenantId: connection.tenantId },
    })
    const isMasterChannel =
      tenantSettings?.stockSourceMode === StockSourceMode.CHANNEL &&
      tenantSettings.masterConnectionId === connection.id
    const importChannelStock = Boolean(opts?.importChannelStock) || isMasterChannel

    const locationId =
      tenantSettings?.channelInventoryLocationId?.trim() ||
      (typeof (connection.settings as Record<string, unknown> | null)?.channelInventoryLocationId ===
      'string'
        ? String(
            (connection.settings as Record<string, unknown>).channelInventoryLocationId,
          )
        : null)
    let cursor: string | null = null
    let upserted = 0
    let stockImported = 0
    let page = 0
    const productIds = new Set<string>()
    const pendingKits: Array<{
      erpVariantId: string
      components: Array<{ externalVariantId: string; qty: number }>
      requiresComponents?: boolean
    }> = []

    do {
      page += 1
      let result: Awaited<ReturnType<typeof shopifyGraphqlRequest>>
      try {
        const withStock = importChannelStock
        const gqlArgs = {
          apiVersion: version,
          operation: withStock ? 'ProductsPage' : 'ProductsPageLight',
          query: withStock ? PRODUCTS_BULK_QUERY : PRODUCTS_BULK_QUERY_LIGHT,
          variables: {
            cursor,
            first: withStock ? SHOPIFY_PRODUCTS_PAGE_SIZE : 25,
          },
          logger: this.logger,
          sleep: sleepMs,
        }
        result = this.tokens
          ? await this.tokens.runGraphql(connection, gqlArgs)
          : await shopifyGraphqlRequest({
              shop: creds.shop!,
              accessToken: creds.accessToken!,
              ...gqlArgs,
            })
      } catch (err) {
        if (isProviderAuthError(err)) {
          if (!/reconnexion requise/i.test(err.message)) {
            await this.connections.recordAuthFailure(connection.id, err.message).catch(() => undefined)
          }
          throw err
        }
        const message = err instanceof Error ? err.message : String(err)
        await this.connections.noteLastError(connection.id, message).catch(() => undefined)
        if (isShopifyGraphqlError(err)) {
          throw new BadRequestException(err.message)
        }
        throw err
      }

      const retryAfter = result.headers.get('Retry-After')
      const mapped = mapGraphqlProductsPage(
        {
          data: result.data,
          extensions: result.extensions,
        },
        { locationId },
      )
      await respectShopifyThrottle({
        throttleStatus: mapped.throttleStatus,
        retryAfterSec: retryAfter ? Number(retryAfter) : null,
        sleep: sleepMs,
      })

      if (!mapped.variants.length && !mapped.hasNextPage && page === 1) {
        this.logger.warn(
          `Catalog sync ${connection.externalAccountId}: 0 variantes (boutique vide)`,
        )
      }
      for (const input of mapped.variants) {
        productIds.add(input.externalProductId)
        const upsert = await this.catalog.upsertCatalogVariant({
          tenantId: connection.tenantId,
          connectionId: connection.id,
          input,
          importChannelStock,
        })
        upserted += 1
        if (upsert.stockImported) stockImported += 1
        if (
          upsert.variant &&
          (input.requiresComponents || (input.bundleComponents && input.bundleComponents.length > 0))
        ) {
          pendingKits.push({
            erpVariantId: upsert.variant.id,
            components: input.bundleComponents ?? [],
            requiresComponents: input.requiresComponents,
          })
        }
      }
      cursor = mapped.hasNextPage ? mapped.endCursor : null
      this.logger.log(
        `Catalog sync ${connection.externalAccountId} page=${page} upserted=${upserted}`,
      )
    } while (cursor)

    // Second pass: all channel variants are mapped, so kit components resolve.
    for (const kit of pendingKits) {
      await this.catalog.applyShopifyBundleComponents({
        tenantId: connection.tenantId,
        connectionId: connection.id,
        erpVariantId: kit.erpVariantId,
        components: kit.components,
        requiresComponents: kit.requiresComponents,
      })
    }

    await this.connections.touchSync(connection.id)
    const settings = (connection.settings ?? {}) as Record<string, unknown>
    const mappings = await this.prisma.productMapping.count({
      where: { connectionId: connection.id, active: true, variantId: { not: null } },
    })
    await this.prisma.appConnection.update({
      where: { id: connection.id },
      data: {
        settings: {
          ...settings,
          importChannelStock,
          catalogSyncedAt: new Date().toISOString(),
          lastCatalogSync: {
            upserted,
            products: productIds.size,
            variants: upserted,
            mappings,
            stockImported,
            at: new Date().toISOString(),
          },
        } as Prisma.InputJsonValue,
        lastError: null,
      },
    })

    if (this.backfill) {
      await this.backfill
        .backfillOrderLineMappings(connection.tenantId, {
          dryRun: false,
          reconcileReservations: true,
        })
        .catch((err) =>
          this.logger.warn(
            `backfill after catalog sync: ${err instanceof Error ? err.message : String(err)}`,
          ),
        )
    }

    return {
      upserted,
      products: productIds.size,
      variants: upserted,
      mappings,
      stockImported,
      pages: page,
    }
  }
}
