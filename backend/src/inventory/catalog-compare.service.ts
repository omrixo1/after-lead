import { BadRequestException, Injectable, Logger, Optional } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import type { AppConnection } from '@prisma/client'

import { ConnectionsService } from '../apps/core/connections.service'
import { CredentialsCryptoService } from '../apps/core/credentials-crypto'
import { sleepMs, respectShopifyThrottle } from '../apps/providers/shopify/shopify-orders-fetch'
import {
  mapGraphqlProductsPage,
  PRODUCTS_BULK_QUERY,
  SHOPIFY_PRODUCTS_PAGE_SIZE,
} from '../apps/providers/shopify/shopify-products-fetch'

const COMPARE_PAGE_SIZE = SHOPIFY_PRODUCTS_PAGE_SIZE
import {
  DEFAULT_SHOPIFY_API_VERSION,
} from '../apps/providers/shopify/shopify.adapter'
import {
  isShopifyGraphqlError,
  shopifyGraphqlRequest,
} from '../apps/providers/shopify/shopify-graphql'
import type { ShopifyCredentials } from '../apps/providers/shopify/shopify-verify'
import { isProviderAuthError } from '../apps/core/provider-auth-error'
import { ShopifyOfflineTokenService } from '../apps/providers/shopify/shopify-offline-token.service'
import { apiMessage } from '../common/api-text'
import { PrismaService } from '../prisma/prisma.service'
import { loadOfferInfo, offerAvailable } from './quantity-offers'
import { WarehouseService } from './warehouse.service'

export type CatalogCompareRow = {
  externalProductId: string
  externalVariantId: string
  productTitle: string
  variantTitle: string
  sku: string | null
  inventoryTracked: boolean
  shopifyAvailable: number | null
  afterLeadOnHand: number | null
  afterLeadReserved: number | null
  delta: number | null
  mismatch: boolean
  variantId: string | null
  productId: string | null
  note?: string
}

export type CatalogCompareResult = {
  connectionId: string
  shop: string
  compared: number
  mismatches: number
  missingInAfterLead: number
  untracked: number
  rows: CatalogCompareRow[]
}

@Injectable()
export class CatalogCompareService {
  private readonly logger = new Logger(CatalogCompareService.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly connections: ConnectionsService,
    private readonly crypto: CredentialsCryptoService,
    private readonly config: ConfigService,
    private readonly warehouses: WarehouseService,
    @Optional() private readonly tokens?: ShopifyOfflineTokenService,
  ) {}

  async compareConnection(connection: AppConnection): Promise<CatalogCompareResult> {
    if (connection.provider !== 'shopify') {
      throw new BadRequestException(apiMessage('inventory.shopifyCompareOnly'))
    }
    if (this.tokens) {
      connection = await this.tokens.ensureFreshConnection(connection)
    }
    const creds = this.crypto.decryptJson<ShopifyCredentials>(connection.credentialsEnc)
    if (!creds.accessToken || !creds.shop) {
      throw new BadRequestException(apiMessage('inventory.shopifyNoToken'))
    }

    const version =
      this.config.get<string>('SHOPIFY_API_VERSION')?.trim() || DEFAULT_SHOPIFY_API_VERSION
    const settings = (connection.settings ?? {}) as Record<string, unknown>
    const locationId =
      typeof settings.channelInventoryLocationId === 'string'
        ? settings.channelInventoryLocationId
        : null

    const shopifyVariants: Awaited<ReturnType<typeof mapGraphqlProductsPage>>['variants'] = []
    let cursor: string | null = null
    do {
      let result: Awaited<ReturnType<typeof shopifyGraphqlRequest>>
      try {
        const gqlArgs = {
          apiVersion: version,
          operation: 'ProductsPageCompare',
          query: PRODUCTS_BULK_QUERY,
          variables: { cursor, first: COMPARE_PAGE_SIZE },
          logger: this.logger,
          sleep: sleepMs,
        }
        result = this.tokens
          ? await this.tokens.runGraphql(connection, gqlArgs)
          : await shopifyGraphqlRequest({
              shop: creds.shop,
              accessToken: creds.accessToken,
              ...gqlArgs,
            })
      } catch (err) {
        if (isProviderAuthError(err)) {
          if (!/reconnexion requise/i.test(err.message)) {
            await this.connections.recordAuthFailure(connection.id, err.message).catch(() => undefined)
          }
          throw err
        }
        if (isShopifyGraphqlError(err)) throw new BadRequestException(err.message)
        throw err
      }
      const mapped = mapGraphqlProductsPage(
        { data: result.data, extensions: result.extensions },
        { locationId },
      )
      await respectShopifyThrottle({
        throttleStatus: mapped.throttleStatus,
        retryAfterSec: Number(result.headers.get('Retry-After') || 0) || null,
        sleep: sleepMs,
      })
      shopifyVariants.push(...mapped.variants)
      cursor = mapped.hasNextPage ? mapped.endCursor : null
    } while (cursor)

    const wh = await this.warehouses.ensureDefaultWarehouse(connection.tenantId)
    const mappings = await this.prisma.productMapping.findMany({
      where: { connectionId: connection.id, active: true },
      include: {
        variant: {
          include: {
            levels: { where: { warehouseId: wh.id } },
            product: { select: { id: true, title: true } },
          },
        },
      },
    })
    const byExtVariant = new Map(mappings.map((m) => [m.externalVariantId, m]))
    // Quantity offers hold no stock: compare Shopify against floor(base on hand / N).
    const offerInfo = await loadOfferInfo(
      this.prisma,
      mappings.flatMap((m) => (m.variantId ? [m.variantId] : [])),
    )
    const offerBaseLevels = offerInfo.size
      ? await this.prisma.inventoryLevel.findMany({
          where: {
            warehouseId: wh.id,
            variantId: { in: [...new Set([...offerInfo.values()].map((o) => o.baseVariantId))] },
          },
          select: { variantId: true, onHand: true, reserved: true },
        })
      : []
    const baseLevelById = new Map(offerBaseLevels.map((l) => [l.variantId, l]))

    const rows: CatalogCompareRow[] = []
    let mismatches = 0
    let missingInAfterLead = 0
    let untracked = 0

    for (const sv of shopifyVariants) {
      const map = byExtVariant.get(sv.externalVariantId)
      const level = map?.variant?.levels[0]
      const offer = map?.variantId ? offerInfo.get(map.variantId) : undefined
      const baseLevel = offer ? baseLevelById.get(offer.baseVariantId) : undefined
      const onHand = offer ? offerAvailable(baseLevel?.onHand ?? 0, offer.qty) : (level?.onHand ?? null)
      const reserved = offer ? null : (level?.reserved ?? null)
      const shopifyAvailable = sv.inventoryTracked === false ? null : (sv.channelOnHand ?? null)
      const tracked = sv.inventoryTracked !== false
      if (!tracked) untracked += 1

      let delta: number | null = null
      let mismatch = false
      let note: string | undefined

      if (!tracked) {
        note = 'Non suivi'
      } else if (!map?.variantId) {
        missingInAfterLead += 1
        mismatch = true
        note = 'Absent After Lead'
        delta = shopifyAvailable
      } else if (shopifyAvailable != null && onHand != null) {
        delta = shopifyAvailable - onHand
        mismatch = delta !== 0
      } else if (shopifyAvailable != null && onHand == null) {
        mismatch = shopifyAvailable !== 0
        delta = shopifyAvailable
        note = 'Pas de niveau stock AL'
      }

      if (mismatch) mismatches += 1

      rows.push({
        externalProductId: sv.externalProductId,
        externalVariantId: sv.externalVariantId,
        productTitle: sv.productTitle,
        variantTitle: sv.variantTitle,
        sku: sv.sku ?? null,
        inventoryTracked: tracked,
        shopifyAvailable,
        afterLeadOnHand: onHand,
        afterLeadReserved: reserved,
        delta,
        mismatch,
        variantId: map?.variantId ?? null,
        productId: map?.variant?.productId ?? null,
        note,
      })
    }

    rows.sort((a, b) => Number(b.mismatch) - Number(a.mismatch) || a.productTitle.localeCompare(b.productTitle))

    return {
      connectionId: connection.id,
      shop: creds.shop,
      compared: rows.length,
      mismatches,
      missingInAfterLead,
      untracked,
      rows,
    }
  }
}
