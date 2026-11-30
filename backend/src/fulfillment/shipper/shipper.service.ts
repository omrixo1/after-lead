import { BadRequestException, Inject, Injectable, Logger, OnModuleInit, Optional, forwardRef } from '@nestjs/common'
import {
  FulfillmentConfirmationBy,
  FulfillmentSendTrigger,
  FulfillmentServiceMode,
  OrderStatus,
  WebhookReceiptStatus,
  type FulfillmentAccount,
  type Order,
} from '@prisma/client'
import { randomBytes } from 'crypto'

import { CredentialsCryptoService } from '../../apps/core/credentials-crypto'
import { PublicApiUrlService } from '../../apps/core/public-api-url.service'
import { apiMessage } from '../../common/api-text'
import { isShipperFulfillmentEnabled } from '../../common/feature-flags'
import { getExternalWebhookMutationBlockReason } from '../../common/external-webhook-guard'
import { storedReason } from '../../common/stored-reason'
import { StockService } from '../../inventory/stock.service'
import { seedWarehouseLocations } from '../../inventory/wms-location.service'
import { OrderChangeHooks, type OrderChange } from '../../orders/order-change-hooks.service'
import { OrderTransitionService } from '../../orders/order-transition.service'
import { PrismaService } from '../../prisma/prisma.service'
import { ShippingCostService } from '../../shipping/shipping-cost.service'
import { ShipperClient, type ShipperFetch, type ShipperResponse } from './shipper-client'
import { resolveShipperAddress, type ShipperDivision } from './shipper-divisions'
import {
  buildShipperOrderBody,
  frenchShipperError,
  newWebhookSecret,
  SHIPPER_CONFIRMATION_TAG,
  SHIPPER_DELIVERY_PRODUCT_NAME,
  SHIPPER_DELIVERY_PRODUCT_SKU,
  shipperExternalOrderId,
  shipperPhones,
  verifyShipperSignature,
} from './shipper-payload'
import { mapShipperContactTask } from './shipper-confirmation'
import { ShipperProductLinkService } from './shipper-product-links.service'
import { CarrierStageMappingService } from '../carrier-stage-mapping.service'
import type { PatchShipperSettingsDto } from './dto/patch-shipper-settings.dto'
import { mapShipperStatus } from './shipper-status'
import { DEFAULT_BASE_DELIVERY_FEE } from '../../shipping/shipping-cost.logic'
import { ShippingTariffService } from '../../shipping/shipping-tariff.service'
import { reasonWithCode } from '../../common/stored-reason'

type SendPurpose = 'fulfillment' | 'delivery' | 'confirmation'

/**
 * Shipper API / webhooks : pas de champ coût transporteur exposé
 * (order.status, shipment.status, tracking_numbers uniquement).
 * Les frais viennent donc de la grille tarifaire (ESTIMATE).
 */

/** `fulfillmentError` marker: a send is in flight, or its outcome at Shipper is unknown (hidden in the UI). */
const SENDING = 'SENDING'
/** Past this age a SENDING marker is checked at Shipper before the order can be sent again. */
export const STALE_SENDING_MS = 10 * 60_000
const UNCERTAIN_SEND = 'Réponse Shipper incertaine : vérification automatique en cours'
/** Per-tenant send settings read on every order change; refreshed after this long. */
const SEND_SETTINGS_TTL_MS = 60_000

type SendSettings = Pick<FulfillmentAccount, 'id' | 'sendTrigger' | 'sendStageId'>

type ProductRow = {
  uuid: string
  name: string
  sku?: string | null
  available_qte?: number
  variants?: Array<{ uuid: string; name: string; sku?: string | null; available_qte?: number }>
}

function pickDeliveryProductId(rows: ProductRow[]): string | null {
  const wantName = SHIPPER_DELIVERY_PRODUCT_NAME.toLowerCase()
  const wantSku = SHIPPER_DELIVERY_PRODUCT_SKU.toLowerCase()
  for (const p of rows) {
    const name = (p.name ?? '').trim().toLowerCase()
    const sku = (p.sku ?? '').trim().toLowerCase()
    const variant =
      p.variants?.find((v) => (v.sku ?? '').trim().toLowerCase() === wantSku) ?? null
    if (name === wantName || sku === wantSku || variant) {
      return variant?.uuid ?? p.variants?.[0]?.uuid ?? p.uuid
    }
  }
  return null
}

export const SETTINGS_SELECT = {
  preferWhenStock: true,
  serviceMode: true,
  confirmationBy: true,
  sendTrigger: true,
  sendStageId: true,
  autoFulfill: true,
  storeName: true,
  deliveryProductExternalId: true,
  genericParcel: true,
} as const

const SHIPPER_CARRIER_KEY = 'shipper'

@Injectable()
export class ShipperService implements OnModuleInit {
  private readonly logger = new Logger(ShipperService.name)
  private readonly sendSettings = new Map<string, { value: SendSettings | null; at: number }>()
  private linkService?: ShipperProductLinkService

  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CredentialsCryptoService,
    private readonly publicApi: PublicApiUrlService,
    private readonly transitions: OrderTransitionService,
    private readonly stageMappings: CarrierStageMappingService,
    private readonly stock: StockService,
    @Optional()
    @Inject(forwardRef(() => ShippingCostService))
    private readonly shippingCosts?: ShippingCostService,
    @Optional()
    @Inject(forwardRef(() => ShippingTariffService))
    private readonly tariffs?: ShippingTariffService,
    @Optional() private readonly changeHooks?: OrderChangeHooks,
  ) {}

  /** Order lines → Shipper products (stateless: built on first use so manual constructions keep working). */
  private get productLinks(): ShipperProductLinkService {
    return (this.linkService ??= new ShipperProductLinkService(this.prisma))
  }

  onModuleInit() {
    this.changeHooks?.register('shipper.autoSend', (change) => this.onOrderChange(change))
  }

  /** Send trigger: entering CONFIRMED (ON_CONFIRMATION) or the chosen stage (ON_STAGE).
   *  Confirmation by Shipper: entering PENDING always auto-sends (independent of sendTrigger). */
  async onOrderChange(change: OrderChange) {
    if (change.toStatus === OrderStatus.PENDING && change.fromStatus !== OrderStatus.PENDING) {
      await this.maybeSendForConfirmation(change.tenantId, change.orderId)
    }
    // Fulfillment (3PL) auto-send is disabled: the scan modal is the only way to send.
    if (!isShipperFulfillmentEnabled()) return
    const settings = await this.cachedSendSettings(change.tenantId)
    if (!settings) return
    const confirmed =
      settings.sendTrigger === FulfillmentSendTrigger.ON_CONFIRMATION &&
      change.toStatus === OrderStatus.CONFIRMED &&
      change.fromStatus !== OrderStatus.CONFIRMED
    const atStage =
      settings.sendTrigger === FulfillmentSendTrigger.ON_STAGE &&
      settings.sendStageId != null &&
      change.toStageId === settings.sendStageId &&
      change.fromStageId !== change.toStageId
    if (confirmed || atStage) await this.maybeAutoSend(change.tenantId, change.orderId)
  }

  private async cachedSendSettings(tenantId: string): Promise<SendSettings | null> {
    const hit = this.sendSettings.get(tenantId)
    if (hit && Date.now() - hit.at < SEND_SETTINGS_TTL_MS) return hit.value
    const value = await this.prisma.fulfillmentAccount.findFirst({
      where: { tenantId, provider: 'shipper', status: 'CONNECTED' },
      select: { id: true, sendTrigger: true, sendStageId: true },
    })
    this.sendSettings.set(tenantId, { value, at: Date.now() })
    return value
  }

  async updateSettings(tenantId: string, dto: PatchShipperSettingsDto) {
    const account = await this.prisma.fulfillmentAccount.findUniqueOrThrow({
      where: { tenantId_provider: { tenantId, provider: 'shipper' } },
    })
    if (dto.serviceMode === FulfillmentServiceMode.FULFILLMENT && !isShipperFulfillmentEnabled()) {
      throw new BadRequestException(apiMessage('apps.shipperFulfillmentDisabled'))
    }
    const nextMode = dto.serviceMode ?? account.serviceMode
    const manualDeliveryProduct =
      dto.deliveryProductExternalId !== undefined
        ? dto.deliveryProductExternalId?.trim() || null
        : undefined
    let resolvedDeliveryProduct = manualDeliveryProduct
    if (manualDeliveryProduct) {
      resolvedDeliveryProduct = await this.assertDeliveryProductUuid(account.id, manualDeliveryProduct)
    } else if (
      nextMode === FulfillmentServiceMode.DELIVERY_ONLY &&
      (dto.genericParcel ?? account.genericParcel) &&
      !account.deliveryProductExternalId
    ) {
      // The generic parcel needs « Colis After Lead » on Shipper; the real products do not.
      resolvedDeliveryProduct = await this.ensureDeliveryProduct(account.id)
    }
    const sendTrigger = dto.sendTrigger ?? account.sendTrigger
    const sendStageId = dto.sendStageId !== undefined ? dto.sendStageId : account.sendStageId
    if (sendTrigger === FulfillmentSendTrigger.ON_STAGE) {
      if (!sendStageId) throw new BadRequestException(apiMessage('apps.shipperSendStageRequired'))
      const stage = await this.prisma.orderStage.findFirst({
        where: { id: sendStageId, tenantId, enabled: true, globalStatus: OrderStatus.CONFIRMED },
        select: { id: true },
      })
      if (!stage) throw new BadRequestException(apiMessage('apps.shipperSendStageInvalid'))
    }
    const storeName = dto.storeName !== undefined ? dto.storeName?.trim() || null : undefined
    const autoFulfill =
      nextMode === FulfillmentServiceMode.DELIVERY_ONLY
        ? false
        : dto.autoFulfill != null
          ? dto.autoFulfill
          : undefined
    const updated = await this.prisma.fulfillmentAccount.update({
      where: { id: account.id },
      data: {
        ...(dto.preferWhenStock != null ? { preferWhenStock: dto.preferWhenStock } : {}),
        ...(dto.serviceMode ? { serviceMode: dto.serviceMode } : {}),
        ...(dto.confirmationBy ? { confirmationBy: dto.confirmationBy } : {}),
        ...(dto.genericParcel != null ? { genericParcel: dto.genericParcel } : {}),
        ...(autoFulfill !== undefined ? { autoFulfill } : {}),
        ...(storeName !== undefined ? { storeName } : {}),
        ...(resolvedDeliveryProduct !== undefined
          ? { deliveryProductExternalId: resolvedDeliveryProduct }
          : {}),
        sendTrigger,
        sendStageId: sendTrigger === FulfillmentSendTrigger.ON_STAGE ? sendStageId : null,
        autoSend: sendTrigger !== FulfillmentSendTrigger.MANUAL,
      },
      select: SETTINGS_SELECT,
    })
    if (dto.serviceMode === FulfillmentServiceMode.DELIVERY_ONLY) {
      // Stock is managed in After Lead only: drop the Shipper quantities kept from the 3PL mode.
      await this.prisma.fulfillmentProductMapping.updateMany({
        where: { accountId: account.id, availableQty: { not: 0 } },
        data: { availableQty: 0 },
      })
      await this.upsertShipperCarrierAccount(tenantId, account.id)
    } else if (
      dto.serviceMode === FulfillmentServiceMode.FULFILLMENT &&
      account.serviceMode === FulfillmentServiceMode.DELIVERY_ONLY
    ) {
      await this.deactivateShipperCarrierAccount(tenantId)
    }
    this.sendSettings.delete(tenantId)
    return updated
  }

  /** Resolve & cache the Shipper catalog UUID for « Colis After Lead » (API cannot create products). */
  async ensureDeliveryProduct(accountId: string, fetchImpl?: ShipperFetch): Promise<string> {
    const account = await this.prisma.fulfillmentAccount.findUniqueOrThrow({ where: { id: accountId } })
    if (account.deliveryProductExternalId) return account.deliveryProductExternalId
    const id = await this.resolveDeliveryProduct(accountId, fetchImpl)
    await this.prisma.fulfillmentAccount.update({
      where: { id: accountId },
      data: { deliveryProductExternalId: id },
    })
    return id
  }

  async resolveDeliveryProduct(accountId: string, fetchImpl?: ShipperFetch): Promise<string> {
    const account = await this.prisma.fulfillmentAccount.findUniqueOrThrow({ where: { id: accountId } })
    if (account.deliveryProductExternalId) return account.deliveryProductExternalId
    const key = this.crypto.decryptUtf8(account.credentialsEnc)
    const client = this.client(key, fetchImpl)
    // LIVE catalog (paginated) — search?q= often misses SKUs that exist in GET /products.
    const hit = await this.findDeliveryProductInLiveCatalog(client)
    if (hit) return hit
    throw new BadRequestException(apiMessage('apps.shipperDeliveryProductMissing'))
  }

  /** Confirm a pasted catalog UUID exists before saving (GET /products/{uuid}). */
  async assertDeliveryProductUuid(
    accountId: string,
    uuid: string,
    fetchImpl?: ShipperFetch,
  ): Promise<string> {
    const id = uuid.trim()
    if (!id) throw new BadRequestException(apiMessage('apps.shipperDeliveryProductMissing'))
    const account = await this.prisma.fulfillmentAccount.findUniqueOrThrow({ where: { id: accountId } })
    const key = this.crypto.decryptUtf8(account.credentialsEnc)
    const client = this.client(key, fetchImpl)
    const res = await client.request('GET', `/products/${encodeURIComponent(id)}`)
    if (res.status >= 400) {
      throw new BadRequestException(apiMessage('apps.shipperDeliveryProductInvalid'))
    }
    const body = res.body as { uuid?: string; data?: { uuid?: string } } | null
    const resolved = body?.uuid ?? body?.data?.uuid ?? id
    return resolved
  }

  private async findDeliveryProductInLiveCatalog(client: {
    request: (method: string, path: string) => Promise<{ status: number; body: unknown }>
  }): Promise<string | null> {
    let page = 1
    let last = 1
    do {
      const res = await client.request('GET', `/products?per_page=100&page=${page}`)
      if (res.status >= 400) return null
      const payload = res.body as { data?: ProductRow[]; pagination?: { last_page?: number } }
      last = payload.pagination?.last_page ?? 1
      const found = pickDeliveryProductId(payload.data ?? [])
      if (found) return found
      page += 1
    } while (page <= last)
    return null
  }

  /** The CarrierAccount « shipper » (same credentials as the integration) the carrier pickers and sends use. */
  async upsertShipperCarrierAccount(tenantId: string, fulfillmentAccountId: string): Promise<string> {
    const account = await this.prisma.fulfillmentAccount.findUniqueOrThrow({
      where: { id: fulfillmentAccountId },
    })
    const apiKey = this.crypto.decryptUtf8(account.credentialsEnc)
    const credentialsEnc = this.crypto.encryptJson({ apiKey })
    const existing = await this.prisma.carrierAccount.findFirst({
      where: { tenantId, carrierKey: SHIPPER_CARRIER_KEY },
      orderBy: { createdAt: 'asc' },
    })
    let carrierId: string
    if (existing) {
      await this.prisma.carrierAccount.update({
        where: { id: existing.id },
        data: { credentialsEnc, active: true, name: existing.name || 'Shipper' },
      })
      carrierId = existing.id
    } else {
      const count = await this.prisma.carrierAccount.count({ where: { tenantId } })
      const created = await this.prisma.carrierAccount.create({
        data: {
          tenantId,
          carrierKey: SHIPPER_CARRIER_KEY,
          name: 'Shipper',
          credentialsEnc,
          isDefault: count === 0,
          defaultDeliveryFee: DEFAULT_BASE_DELIVERY_FEE,
          active: true,
        },
      })
      carrierId = created.id
    }
    await this.tariffs?.ensureTariff(tenantId, { carrierAccountId: carrierId }).catch((err) =>
      this.logger.warn(`Shipper tariff: ${err instanceof Error ? err.message : err}`),
    )
    return carrierId
  }

  private async deactivateShipperCarrierAccount(tenantId: string) {
    const rows = await this.prisma.carrierAccount.findMany({
      where: { tenantId, carrierKey: SHIPPER_CARRIER_KEY },
      select: { id: true },
    })
    if (!rows.length) return
    const ids = rows.map((r) => r.id)
    await this.prisma.carrierAccount.updateMany({
      where: { tenantId, carrierKey: SHIPPER_CARRIER_KEY },
      data: { active: false, isDefault: false },
    })
    // A default that points at a deactivated Shipper would silently fall back to « any carrier »: clear it.
    await this.prisma.tenantShippingSettings.updateMany({
      where: { tenantId, defaultCarrierAccountId: { in: ids } },
      data: { defaultCarrierAccountId: null },
    })
  }

  client(apiKey: string, fetchImpl?: ShipperFetch) {
    return new ShipperClient(apiKey, fetchImpl ?? defaultFetch)
  }

  async testKey(apiKey: string, fetchImpl?: ShipperFetch) {
    const res = await this.client(apiKey, fetchImpl).request('GET', '/countries')
    if (res.status === 401 || res.status === 403) {
      throw new BadRequestException('Clé API Shipper refusée')
    }
    if (res.status >= 400) throw new BadRequestException(frenchShipperError(res.status, res.body))
    const countries = Array.isArray(res.body) ? res.body : []
    const tn = countries.find((c) => (c as { code?: string }).code === 'TN') as { name?: string } | undefined
    return { ok: true as const, country: tn?.name ?? 'Tunisia' }
  }

  /**
   * Connect (or reconnect) the Shipper account. A new connection is « Livraison uniquement » (Shipper is a carrier,
   * our own warehouse prepares the parcels): no Shipper warehouse, no stock sync, and a CarrierAccount "shipper" with
   * the same credentials so Shipper shows up as a carrier everywhere. The 3PL warehouse setup only runs for an account
   * in FULFILLMENT mode (FEATURE_SHIPPER_FULFILLMENT). The « Colis After Lead » (AL-PARCEL) product is checked here:
   * a missing product never fails the connection, it is reported so the merchant can create it before the first send.
   */
  async connect(args: {
    tenantId: string
    apiKey: string
    fetchImpl?: ShipperFetch
    /** FULFILLMENT is honoured only when FEATURE_SHIPPER_FULFILLMENT is on. */
    serviceMode?: FulfillmentServiceMode
  }) {
    const key = args.apiKey.trim()
    if (key.length < 8) throw new BadRequestException('Clé API requise')
    const probe = await this.testKey(key, args.fetchImpl)
    const secret = newWebhookSecret()
    const previous = await this.prisma.fulfillmentAccount.findUnique({
      where: { tenantId_provider: { tenantId: args.tenantId, provider: 'shipper' } },
      select: { serviceMode: true },
    })
    const requested =
      args.serviceMode === FulfillmentServiceMode.FULFILLMENT && isShipperFulfillmentEnabled()
        ? FulfillmentServiceMode.FULFILLMENT
        : FulfillmentServiceMode.DELIVERY_ONLY
    // A reconnect keeps the mode the account is in, except 3PL when that mode is switched off.
    const mode =
      previous && (previous.serviceMode === FulfillmentServiceMode.DELIVERY_ONLY || isShipperFulfillmentEnabled())
        ? previous.serviceMode
        : requested
    const account = await this.prisma.fulfillmentAccount.upsert({
      where: { tenantId_provider: { tenantId: args.tenantId, provider: 'shipper' } },
      create: {
        tenantId: args.tenantId,
        provider: 'shipper',
        name: 'Shipper',
        status: 'CONNECTED',
        credentialsEnc: this.crypto.encryptUtf8(key),
        webhookSecretEnc: this.crypto.encryptUtf8(secret),
        orgName: probe.country,
        serviceMode: mode,
        autoFulfill: mode === FulfillmentServiceMode.FULFILLMENT,
      },
      update: {
        status: 'CONNECTED',
        credentialsEnc: this.crypto.encryptUtf8(key),
        webhookSecretEnc: this.crypto.encryptUtf8(secret),
        disconnectedAt: null,
        orgName: probe.country,
        serviceMode: mode,
        ...(mode === FulfillmentServiceMode.DELIVERY_ONLY ? { autoFulfill: false } : {}),
      },
    })
    let warehouseId: string | null = account.warehouseId
    if (mode === FulfillmentServiceMode.FULFILLMENT) {
      let warehouse = account.warehouseId
        ? await this.prisma.warehouse.findFirst({ where: { id: account.warehouseId, tenantId: args.tenantId } })
        : await this.prisma.warehouse.findFirst({ where: { tenantId: args.tenantId, code: 'SHIPPER' } })
      if (!warehouse) {
        warehouse = await this.prisma.warehouse.create({
          data: {
            tenantId: args.tenantId,
            name: 'Shipper',
            code: 'SHIPPER',
            kind: 'EXTERNAL_FULFILLMENT',
            stockLocked: true,
            active: true,
          },
        })
        await seedWarehouseLocations(this.prisma, args.tenantId, warehouse.id, { internal: false })
      } else {
        warehouse = await this.prisma.warehouse.update({
          where: { id: warehouse.id },
          data: { name: 'Shipper', kind: 'EXTERNAL_FULFILLMENT', stockLocked: true, active: true, archivedAt: null },
        })
      }
      await this.prisma.fulfillmentAccount.update({
        where: { id: account.id },
        data: { warehouseId: warehouse.id },
      })
      warehouseId = warehouse.id
    }
    this.sendSettings.delete(args.tenantId)
    await this.registerWebhooks(account.id, secret, args.fetchImpl)
    await this.refreshDivisions(account.id, args.fetchImpl)
    if (mode === FulfillmentServiceMode.FULFILLMENT) {
      await this.syncProducts(account.id, args.fetchImpl)
      return {
        accountId: account.id,
        warehouseId,
        orgName: probe.country,
        serviceMode: mode,
        carrierAccountId: null as string | null,
        deliveryProduct: { status: 'unchecked' as const, id: null as string | null },
      }
    }
    // Delivery only: link the After Lead variants to the products created on Shipper (SKU = Référence). A catalog
    // that cannot be read now does not block the connection: « Synchroniser les produits Shipper » retries it.
    await this.syncProducts(account.id, args.fetchImpl).catch((err) =>
      this.logger.warn(`Shipper sync produits impossible: ${err instanceof Error ? err.message : err}`),
    )
    const deliveryProduct = account.genericParcel
      ? await this.checkDeliveryProduct(account.id, args.fetchImpl)
      : { status: 'unchecked' as const, id: null as string | null }
    const carrierAccountId = await this.upsertShipperCarrierAccount(args.tenantId, account.id)
    return {
      accountId: account.id,
      warehouseId,
      orgName: probe.country,
      serviceMode: mode,
      carrierAccountId,
      deliveryProduct,
    }
  }

  /**
   * Is « Colis After Lead » (AL-PARCEL) in the Shipper catalog? Reads the live catalog and caches the UUID when found;
   * never throws on « missing » (the caller shows the steps), only on an unreachable Shipper.
   */
  async checkDeliveryProduct(
    accountId: string,
    fetchImpl?: ShipperFetch,
  ): Promise<{ status: 'ok' | 'missing'; id: string | null }> {
    try {
      const id = await this.ensureDeliveryProduct(accountId, fetchImpl)
      return { status: 'ok', id }
    } catch (err) {
      if (err instanceof BadRequestException) return { status: 'missing', id: null }
      throw err
    }
  }

  async disconnect(tenantId: string, fetchImpl?: ShipperFetch) {
    const account = await this.requireAccount(tenantId)
    const key = this.crypto.decryptUtf8(account.credentialsEnc)
    const ids = Array.isArray(account.webhookRemoteIds) ? (account.webhookRemoteIds as number[]) : []
    const client = this.client(key, fetchImpl)
    for (const id of ids) {
      await client.request('DELETE', `/webhooks/${id}`).catch(() => undefined)
    }
    await this.prisma.fulfillmentAccount.update({
      where: { id: account.id },
      data: { status: 'DISCONNECTED', disconnectedAt: new Date(), webhookRemoteIds: [] },
    })
    this.sendSettings.delete(tenantId)
    if (account.warehouseId) {
      await this.prisma.warehouse.update({
        where: { id: account.warehouseId },
        data: { active: false },
      })
    }
    await this.deactivateShipperCarrierAccount(tenantId)
    return { ok: true as const }
  }

  /**
   * Reads the WHOLE Shipper catalog, then (1) refreshes the stored products, (2) links each After Lead variant to the
   * Shipper product (or option) whose Référence equals its SKU, (3) deactivates products that left the catalog.
   * Nothing is written when the catalog cannot be read completely. A Référence shared by several Shipper products,
   * and links made by hand, are never auto-linked / overwritten.
   */
  async syncProducts(accountId: string, fetchImpl?: ShipperFetch) {
    const account = await this.prisma.fulfillmentAccount.findUniqueOrThrow({ where: { id: accountId } })
    const key = this.crypto.decryptUtf8(account.credentialsEnc)
    const client = this.client(key, fetchImpl)
    type Row = {
      externalProductId: string
      externalVariantId: string
      sku: string | null
      name: string
      qty: number
    }
    const catalog: Row[] = []
    let page = 1
    let last = 1
    do {
      const res = await client.request('GET', `/products?per_page=100&page=${page}`)
      if (res.status >= 400) throw new BadRequestException(frenchShipperError(res.status, res.body))
      const payload = res.body as { data?: ProductRow[]; pagination?: { last_page?: number } }
      last = payload.pagination?.last_page ?? 1
      for (const product of payload.data ?? []) {
        if (product.variants?.length) {
          for (const v of product.variants) {
            catalog.push({
              externalProductId: product.uuid,
              externalVariantId: v.uuid,
              sku: (v.sku || product.sku || '').trim() || null,
              name: `${product.name} ${v.name}`.trim(),
              qty: v.available_qte ?? product.available_qte ?? 0,
            })
          }
        } else {
          catalog.push({
            externalProductId: product.uuid,
            externalVariantId: product.uuid,
            sku: (product.sku ?? '').trim() || null,
            name: product.name,
            qty: product.available_qte ?? 0,
          })
        }
      }
      page += 1
    } while (page <= last)

    // Packs are sent as their components: only physical, non-pack variants are linked.
    const variants = await this.prisma.variant.findMany({
      where: { tenantId: account.tenantId, sku: { not: null }, isBundle: false },
      select: { id: true, sku: true },
    })
    const bySku = new Map<string, string>()
    for (const v of variants) {
      const k = (v.sku ?? '').trim().toLowerCase()
      if (k) bySku.set(k, v.id)
    }
    const skuCount = new Map<string, number>()
    for (const r of catalog) {
      const k = r.sku?.toLowerCase()
      if (k) skuCount.set(k, (skuCount.get(k) ?? 0) + 1)
    }
    const existing = await this.prisma.fulfillmentProductMapping.findMany({
      where: { accountId },
      select: { externalVariantId: true, manualLink: true, variantId: true },
    })
    const existingBy = new Map(existing.map((e) => [e.externalVariantId, e]))
    const manualVariants = new Set(existing.filter((e) => e.manualLink && e.variantId).map((e) => e.variantId!))
    const deliveryOnly = account.serviceMode === FulfillmentServiceMode.DELIVERY_ONLY
    // Delivery only: stock lives in After Lead alone (Shipper products have 0 by design). The quantities the catalog
    // returns are never stored, never used.
    const qtyOf = (row: Row) => (deliveryOnly ? 0 : row.qty)
    const linkedNow = new Set<string>()
    for (const row of catalog) {
      const k = row.sku?.toLowerCase()
      let variantId: string | null = k && skuCount.get(k) === 1 ? (bySku.get(k) ?? null) : null
      // One After Lead variant = one Shipper product: a hand-made link (or an earlier SKU match) wins.
      if (variantId && (manualVariants.has(variantId) || linkedNow.has(variantId))) variantId = null
      const prev = existingBy.get(row.externalVariantId)
      if (variantId) linkedNow.add(variantId)
      // Delivery only: the SKU is the rule, so a link whose SKU no longer matches goes away (hand-made ones stay).
      const relink = prev?.manualLink ? {} : variantId ? { variantId } : deliveryOnly ? { variantId: null } : {}
      await this.prisma.fulfillmentProductMapping.upsert({
        where: { accountId_externalVariantId: { accountId, externalVariantId: row.externalVariantId } },
        create: {
          accountId,
          externalProductId: row.externalProductId,
          externalVariantId: row.externalVariantId,
          externalSku: row.sku,
          name: row.name,
          availableQty: qtyOf(row),
          variantId,
        },
        update: {
          externalSku: row.sku,
          name: row.name,
          availableQty: qtyOf(row),
          ...relink,
          active: true,
        },
      })
    }
    // Products deleted on Shipper are no longer linkable (the whole catalog was read).
    await this.prisma.fulfillmentProductMapping.updateMany({
      where: { accountId, active: true, externalVariantId: { notIn: catalog.map((r) => r.externalVariantId) } },
      data: { active: false },
    })
    if (!deliveryOnly) await this.syncStock(accountId)
    await this.prisma.fulfillmentAccount.update({
      where: { id: accountId },
      data: { lastProductSyncAt: new Date() },
    })
    return {
      products: catalog.length,
      linked: await this.prisma.fulfillmentProductMapping.count({
        where: { accountId, active: true, variantId: { not: null } },
      }),
    }
  }

  async syncStock(accountId: string) {
    const account = await this.prisma.fulfillmentAccount.findUniqueOrThrow({ where: { id: accountId } })
    // Delivery only: stock is managed in After Lead alone. Never read from Shipper, never written into any warehouse,
    // never pushed to Shipper (the only stock flow is the 3PL mode, Shipper → After Lead).
    if (account.serviceMode !== FulfillmentServiceMode.FULFILLMENT) return
    if (!account.warehouseId) return
    const rows = await this.prisma.fulfillmentProductMapping.findMany({
      where: { accountId, variantId: { not: null }, active: true },
    })
    // available affiché = onHand (available_qte) − réservations des commandes
    // confirmées pas encore envoyées. L’envoi libère la réservation.
    for (const row of rows) {
      if (!row.variantId) continue
      await this.stock.applyChannelOnHandTarget({
        tenantId: account.tenantId,
        variantId: row.variantId,
        warehouseId: account.warehouseId,
        targetOnHand: row.availableQty,
        reason: storedReason('shipperSync').reason,
      })
    }
    await this.prisma.fulfillmentAccount.update({
      where: { id: accountId },
      data: { lastStockSyncAt: new Date() },
    })
  }

  async refreshDivisions(accountId: string, fetchImpl?: ShipperFetch) {
    const account = await this.prisma.fulfillmentAccount.findUniqueOrThrow({ where: { id: accountId } })
    const key = this.crypto.decryptUtf8(account.credentialsEnc)
    const client = this.client(key, fetchImpl)
    const top = await client.request('GET', '/countries/TN/divisions?level=1')
    if (top.status >= 400) throw new BadRequestException(frenchShipperError(top.status, top.body))
    const level1 = ((top.body as { divisions?: ShipperDivision[] }).divisions ?? []) as ShipperDivision[]
    const level2: ShipperDivision[] = []
    for (const gov of level1) {
      const child = await client.request('GET', `/countries/TN/divisions?level=2&parent_id=${gov.id}`)
      if (child.status >= 400) continue
      level2.push(...(((child.body as { divisions?: ShipperDivision[] }).divisions ?? []) as ShipperDivision[]))
    }
    await this.prisma.fulfillmentAccount.update({
      where: { id: accountId },
      data: { divisionsJson: { level1, level2 }, divisionsCachedAt: new Date() },
    })
    return { level1, level2 }
  }

  async divisions(tenantId: string) {
    const account = await this.prisma.fulfillmentAccount.findFirst({
      where: { tenantId, provider: 'shipper', status: 'CONNECTED' },
    })
    const cached = account?.divisionsJson as { level1?: ShipperDivision[]; level2?: ShipperDivision[] } | null
    return { level1: cached?.level1 ?? [], level2: cached?.level2 ?? [] }
  }

  async maybeAutoSend(tenantId: string, orderId: string) {
    if (!isShipperFulfillmentEnabled()) return
    const account = await this.prisma.fulfillmentAccount.findFirst({
      where: { tenantId, provider: 'shipper', status: 'CONNECTED' },
    })
    // DELIVERY_ONLY uses the carrier prepare path, not fulfillment auto-send.
    if (
      !account?.warehouseId ||
      account.sendTrigger === FulfillmentSendTrigger.MANUAL ||
      account.serviceMode === FulfillmentServiceMode.DELIVERY_ONLY
    ) {
      return
    }
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, tenantId },
      select: { warehouseId: true, status: true, fulfillmentExternalId: true },
    })
    if (!order || order.fulfillmentExternalId || order.warehouseId !== account.warehouseId) return
    if (order.status !== 'CONFIRMED') return
    await this.sendOrders({ tenantId, orderIds: [orderId] })
  }

  private async maybeSendForConfirmation(tenantId: string, orderId: string) {
    const account = await this.prisma.fulfillmentAccount.findFirst({
      where: { tenantId, provider: 'shipper', status: 'CONNECTED' },
      select: { id: true, confirmationBy: true },
    })
    if (!account) return
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, tenantId },
      select: {
        id: true,
        status: true,
        fulfillmentExternalId: true,
        tags: true,
        boutiqueId: true,
        boutique: { select: { confirmationBy: true } },
      },
    })
    if (!order || order.status !== OrderStatus.PENDING || order.fulfillmentExternalId) return
    if (order.tags.includes(SHIPPER_CONFIRMATION_TAG)) return
    const by = order.boutique?.confirmationBy ?? (order.boutiqueId ? null : account.confirmationBy)
    if (by !== FulfillmentConfirmationBy.PROVIDER) return
    await this.sendForConfirmation({ tenantId, orderIds: [orderId] })
  }

  async sendOrders(args: { tenantId: string; orderIds: string[]; actorUserId?: string; fetchImpl?: ShipperFetch }) {
    if (!isShipperFulfillmentEnabled()) {
      throw new BadRequestException(apiMessage('apps.shipperFulfillmentDisabled'))
    }
    const account = await this.requireAccount(args.tenantId)
    const key = this.crypto.decryptUtf8(account.credentialsEnc)
    const client = this.client(key, args.fetchImpl)
    const divisions = await this.divisions(args.tenantId)
    const level2ByParent = new Map<number, ShipperDivision[]>()
    for (const row of divisions.level2) {
      const list = level2ByParent.get(row.parent_id ?? 0) ?? []
      list.push(row)
      level2ByParent.set(row.parent_id ?? 0, list)
    }
    const tenant = await this.prisma.tenant.findUnique({ where: { id: args.tenantId }, select: { name: true } })
    const storeName = account.storeName?.trim() || tenant?.name?.trim() || 'After Lead'
    const results: Array<{ orderId: string; ok: boolean; error?: string; shipperOrderId?: string }> = []
    for (const orderId of args.orderIds) {
      results.push(
        await this.sendOne({
          account,
          orderId,
          client,
          level1: divisions.level1,
          level2ByParent,
          storeName,
          actorUserId: args.actorUserId,
        }),
      )
    }
    return { results }
  }

  /**
   * Carrier path (DELIVERY_ONLY): create a single COD parcel at Shipper.
   * Idempotent when fulfillmentExternalId + trackingNumber already set.
   */
  async createDeliveryOnlyParcel(args: {
    tenantId: string
    orderId: string
    actorUserId?: string
    fetchImpl?: ShipperFetch
  }): Promise<{ trackingNumber: string; carrierRef: string }> {
    const account = await this.requireAccount(args.tenantId)
    if (account.serviceMode !== FulfillmentServiceMode.DELIVERY_ONLY) {
      throw new BadRequestException(apiMessage('apps.shipperDeliveryOnlyRequiresProduct'))
    }
    const existing = await this.prisma.order.findFirst({
      where: { id: args.orderId, tenantId: args.tenantId },
      select: { fulfillmentExternalId: true, trackingNumber: true },
    })
    if (existing?.fulfillmentExternalId && existing.trackingNumber) {
      return { trackingNumber: existing.trackingNumber, carrierRef: existing.fulfillmentExternalId }
    }
    // Only the generic parcel needs « Colis After Lead » on Shipper; the real products are linked by SKU.
    if (account.genericParcel) await this.ensureDeliveryProduct(account.id, args.fetchImpl)
    const fresh = await this.requireAccount(args.tenantId)
    const key = this.crypto.decryptUtf8(fresh.credentialsEnc)
    const client = this.client(key, args.fetchImpl)
    const divisions = await this.divisions(args.tenantId)
    const level2ByParent = new Map<number, ShipperDivision[]>()
    for (const row of divisions.level2) {
      const list = level2ByParent.get(row.parent_id ?? 0) ?? []
      list.push(row)
      level2ByParent.set(row.parent_id ?? 0, list)
    }
    const tenant = await this.prisma.tenant.findUnique({ where: { id: args.tenantId }, select: { name: true } })
    const storeName = fresh.storeName?.trim() || tenant?.name?.trim() || 'After Lead'
    const result = await this.sendOne({
      account: fresh,
      orderId: args.orderId,
      client,
      level1: divisions.level1,
      level2ByParent,
      storeName,
      actorUserId: args.actorUserId,
      purpose: 'delivery',
    })
    if (!result.ok || !result.shipperOrderId) {
      throw new BadRequestException(result.error || 'Envoi Shipper impossible')
    }
    const order = await this.prisma.order.findUniqueOrThrow({
      where: { id: args.orderId },
      select: { trackingNumber: true, fulfillmentExternalId: true },
    })
    const tracking = order.trackingNumber || result.shipperOrderId
    if (!order.trackingNumber) {
      await this.prisma.order.update({
        where: { id: args.orderId },
        data: { trackingNumber: tracking },
      })
    }
    return { trackingNumber: tracking, carrierRef: order.fulfillmentExternalId || result.shipperOrderId }
  }

  /** Send PENDING orders to Shipper for provider confirmation (with_confirmation=true). */
  async sendForConfirmation(args: {
    tenantId: string
    orderIds: string[]
    actorUserId?: string
    fetchImpl?: ShipperFetch
  }) {
    const account = await this.requireAccount(args.tenantId)
    if (account.serviceMode === FulfillmentServiceMode.DELIVERY_ONLY && account.genericParcel) {
      await this.ensureDeliveryProduct(account.id, args.fetchImpl)
    }
    const fresh = await this.requireAccount(args.tenantId)
    const key = this.crypto.decryptUtf8(fresh.credentialsEnc)
    const client = this.client(key, args.fetchImpl)
    const divisions = await this.divisions(args.tenantId)
    const level2ByParent = new Map<number, ShipperDivision[]>()
    for (const row of divisions.level2) {
      const list = level2ByParent.get(row.parent_id ?? 0) ?? []
      list.push(row)
      level2ByParent.set(row.parent_id ?? 0, list)
    }
    const tenant = await this.prisma.tenant.findUnique({ where: { id: args.tenantId }, select: { name: true } })
    const storeName = fresh.storeName?.trim() || tenant?.name?.trim() || 'After Lead'
    const results: Array<{ orderId: string; ok: boolean; error?: string; shipperOrderId?: string }> = []
    for (const orderId of args.orderIds) {
      const order = await this.prisma.order.findFirst({
        where: { id: orderId, tenantId: args.tenantId },
        select: {
          id: true,
          status: true,
          fulfillmentExternalId: true,
          boutiqueId: true,
          boutique: { select: { confirmationBy: true } },
        },
      })
      if (!order) {
        results.push({ orderId, ok: false, error: 'Commande introuvable' })
        continue
      }
      if (order.status !== OrderStatus.PENDING) {
        results.push({ orderId, ok: false, error: 'Statut non éligible' })
        continue
      }
      const by = order.boutique?.confirmationBy ?? (order.boutiqueId ? null : fresh.confirmationBy)
      if (by !== FulfillmentConfirmationBy.PROVIDER) {
        results.push({ orderId, ok: false, error: 'Confirmation After Lead' })
        continue
      }
      if (order.fulfillmentExternalId) {
        results.push({ orderId, ok: true, shipperOrderId: order.fulfillmentExternalId })
        continue
      }
      results.push(
        await this.sendOne({
          account: fresh,
          orderId,
          client,
          level1: divisions.level1,
          level2ByParent,
          storeName,
          actorUserId: args.actorUserId,
          purpose: 'confirmation',
        }),
      )
    }
    return { results }
  }

  /** PENDING PROVIDER orders not yet sent (covers ingest creates without OrderChangeHooks). */
  async drainPendingConfirmations(accountId: string, fetchImpl?: ShipperFetch) {
    const account = await this.prisma.fulfillmentAccount.findUniqueOrThrow({ where: { id: accountId } })
    if (account.status !== 'CONNECTED') return
    const or: Array<Record<string, unknown>> = [
      { boutique: { confirmationBy: FulfillmentConfirmationBy.PROVIDER } },
    ]
    if (account.confirmationBy === FulfillmentConfirmationBy.PROVIDER) {
      or.push({ boutiqueId: null })
    }
    const orders = await this.prisma.order.findMany({
      where: {
        tenantId: account.tenantId,
        status: OrderStatus.PENDING,
        fulfillmentExternalId: null,
        NOT: { tags: { has: SHIPPER_CONFIRMATION_TAG } },
        OR: or,
      },
      select: { id: true },
      take: 20,
      orderBy: { createdAt: 'asc' },
    })
    if (!orders.length) return
    await this.sendForConfirmation({
      tenantId: account.tenantId,
      orderIds: orders.map((o) => o.id),
      fetchImpl,
    })
  }

  private async sendOne(args: {
    account: {
      id: string
      tenantId: string
      warehouseId: string | null
      autoFulfill: boolean
      serviceMode: FulfillmentServiceMode
      deliveryProductExternalId: string | null
      genericParcel: boolean
    }
    orderId: string
    client: ShipperClient
    level1: ShipperDivision[]
    level2ByParent: Map<number, ShipperDivision[]>
    storeName: string
    actorUserId?: string
    purpose?: SendPurpose
  }) {
    const order = await this.prisma.order.findFirst({
      where: { id: args.orderId, tenantId: args.account.tenantId },
    })
    if (!order) return { orderId: args.orderId, ok: false, error: 'Commande introuvable' }
    if (order.fulfillmentExternalId) {
      return { orderId: order.id, ok: true, shipperOrderId: order.fulfillmentExternalId }
    }
    // A SENDING marker means an earlier attempt may have created the order at Shipper.
    const stale = order.fulfillmentError === SENDING
    if (stale && order.updatedAt.getTime() > Date.now() - STALE_SENDING_MS) {
      return { orderId: order.id, ok: false, error: 'Envoi déjà en cours' }
    }
    const claimed = await this.prisma.order.updateMany({
      // `{ not: SENDING }` alone never matches NULL in SQL.
      where: stale
        ? { id: order.id, fulfillmentExternalId: null, fulfillmentError: SENDING, updatedAt: order.updatedAt }
        : {
            id: order.id,
            fulfillmentExternalId: null,
            OR: [{ fulfillmentError: null }, { fulfillmentError: { not: SENDING } }],
          },
      data: { fulfillmentError: SENDING, fulfillmentAccountId: args.account.id },
    })
    if (claimed.count === 0) {
      const again = await this.prisma.order.findUnique({ where: { id: order.id } })
      if (again?.fulfillmentExternalId) {
        return { orderId: order.id, ok: true, shipperOrderId: again.fulfillmentExternalId }
      }
      return { orderId: order.id, ok: false, error: 'Envoi déjà en cours' }
    }
    const purpose: SendPurpose =
      args.purpose ??
      (args.account.serviceMode === FulfillmentServiceMode.DELIVERY_ONLY ? 'delivery' : 'fulfillment')
    if (stale) {
      const remoteId = await this.findRemoteOrder(args.client, order)
      if (remoteId === undefined) {
        return { orderId: order.id, ok: false, error: 'Vérification Shipper impossible, réessayez plus tard' }
      }
      if (remoteId) {
        await this.recordSent({
          order,
          shipperId: remoteId,
          account: args.account,
          actorUserId: args.actorUserId,
          purpose,
          client: args.client,
        })
        return { orderId: order.id, ok: true, shipperOrderId: remoteId }
      }
    }
    const address = resolveShipperAddress({
      governorate: order.shippingGov,
      city: order.shippingCity,
      storedDivision2: order.fulfillmentDivision2,
      level1: args.level1,
      level2ByParent: args.level2ByParent,
    })
    if (address.needsDelegation || !address.division1 || !address.division2) {
      await this.prisma.order.update({
        where: { id: order.id },
        data: { fulfillmentError: 'Délégation à préciser', fulfillmentDivision1: address.division1 },
      })
      return { orderId: order.id, ok: false, error: 'Délégation à préciser' }
    }
    const deliveryOnly = args.account.serviceMode === FulfillmentServiceMode.DELIVERY_ONLY
    const items: Array<{ id: string; quantity: number; total_price: number }> = []
    if (deliveryOnly && args.account.genericParcel) {
      // Setting « Envoyer un colis générique »: one parcel « Colis After Lead » for the whole amount.
      const productId =
        args.account.deliveryProductExternalId || (await this.ensureDeliveryProduct(args.account.id))
      items.push({ id: productId, quantity: 1, total_price: Number(order.total) })
    } else if (deliveryOnly) {
      // The order's real products, each created by hand on Shipper. The scan pre-check already told the packer what
      // is missing; this is the safety net for every other way of sending.
      const plan = await this.productLinks.plan(args.account.tenantId, args.account.id, order)
      if (plan.problems.length) {
        const message = `Produit non créé sur Shipper : ${[...new Set(plan.problems.map((p) => p.label))].join(', ')}`
        await this.failSend(order.id, message)
        return { orderId: order.id, ok: false, error: message }
      }
      if (!plan.items.length) {
        await this.failSend(order.id, 'Aucun article physique à expédier')
        return { orderId: order.id, ok: false, error: 'Aucun article physique à expédier' }
      }
      items.push(...plan.items)
    } else {
      const lines = Array.isArray(order.lines) ? (order.lines as Array<Record<string, unknown>>) : []
      let skippedNonPhysical = 0
      for (const line of lines) {
        if (line.lineType === 'CUSTOM') continue
        // Non physique (carte cadeau / digital) : jamais expédié.
        if (line.requiresShipping === false) {
          skippedNonPhysical += 1
          continue
        }
        const variantId = typeof line.variantId === 'string' ? line.variantId : null
        if (variantId) {
          const variant = await this.prisma.variant.findFirst({
            where: { id: variantId, tenantId: args.account.tenantId },
            select: { requiresShipping: true },
          })
          if (variant && variant.requiresShipping === false) {
            skippedNonPhysical += 1
            continue
          }
        }
        if (!variantId) {
          await this.failSend(order.id, 'Produit non lié à Shipper')
          return { orderId: order.id, ok: false, error: 'Produit non lié à Shipper' }
        }
        const mapping = await this.prisma.fulfillmentProductMapping.findFirst({
          where: { accountId: args.account.id, variantId, active: true },
        })
        if (!mapping) {
          await this.failSend(order.id, 'Produit non lié à Shipper')
          return { orderId: order.id, ok: false, error: 'Produit non lié à Shipper' }
        }
        const qty = Number(line.quantity ?? 1)
        const unit = Number(line.unitPrice ?? 0)
        items.push({ id: mapping.externalVariantId, quantity: qty, total_price: qty * unit })
      }
      if (!items.length) {
        if (skippedNonPhysical > 0) {
          await this.failSend(order.id, 'Aucun article physique à expédier')
          return { orderId: order.id, ok: false, error: 'Aucun article physique à expédier' }
        }
        await this.failSend(order.id, 'Produit non lié à Shipper')
        return { orderId: order.id, ok: false, error: 'Produit non lié à Shipper' }
      }
    }
    const withConfirmation = purpose === 'confirmation'
    const autoFulfill =
      purpose === 'confirmation'
        ? args.account.autoFulfill && args.account.serviceMode === FulfillmentServiceMode.FULFILLMENT
        : deliveryOnly
          ? false
          : args.account.autoFulfill
    const frontend = process.env.FRONTEND_URL?.replace(/\/$/, '') || 'http://localhost:3003'
    const body = buildShipperOrderBody({
      name: order.customerName,
      phone: order.customerPhone,
      phone2: order.customerPhone2,
      address1: order.shippingAddress || order.shippingCity || 'Adresse',
      division1: address.division1,
      division2: address.division2,
      items,
      shippingTotal: Number(order.shippingFee ?? 0),
      isCod: order.isCod,
      storeName: args.storeName,
      autoFulfill,
      withConfirmation,
      externalOrderId: shipperExternalOrderId(order),
      externalOrderUrl: `${frontend}/app/orders/${order.id}`,
    })
    // Timeouts and 5xx may still have created the order: keep SENDING so the
    // next attempt (or the reconcile cron) looks it up before sending again.
    let res: ShipperResponse
    try {
      res = await args.client.request('POST', '/orders', body)
    } catch (err) {
      this.logger.warn(`Shipper envoi ${order.id} incertain: ${err instanceof Error ? err.message : err}`)
      return { orderId: order.id, ok: false, error: UNCERTAIN_SEND }
    }
    if (res.status >= 400 && res.status < 500) {
      const message = frenchShipperError(res.status, res.body)
      await this.failSend(order.id, message)
      return { orderId: order.id, ok: false, error: message }
    }
    const createdId = (res.body as { id?: number } | null)?.id
    if (res.status >= 500 || createdId == null) {
      this.logger.warn(`Shipper envoi ${order.id} incertain: HTTP ${res.status}`)
      return { orderId: order.id, ok: false, error: UNCERTAIN_SEND }
    }
    const shipperId = String(createdId)
    await this.recordSent({
      order,
      shipperId,
      account: args.account,
      address,
      actorUserId: args.actorUserId,
      purpose,
      client: args.client,
    })
    return { orderId: order.id, ok: true, shipperOrderId: shipperId }
  }

  private async recordSent(args: {
    order: Order
    shipperId: string
    account: { id: string; tenantId: string; warehouseId: string | null }
    address?: { division1: string | null; division2: string | null }
    actorUserId?: string
    purpose: SendPurpose
    client?: ShipperClient
  }) {
    const { order } = args
    const skipAtFulfillment = args.purpose === 'delivery' || args.purpose === 'confirmation'
    let trackingNumber: string | null = null
    if (args.purpose === 'delivery' && args.client) {
      trackingNumber = await this.fetchTracking(args.client, args.shipperId)
    }
    const tags =
      args.purpose === 'confirmation'
        ? Array.from(new Set([...(order.tags ?? []), SHIPPER_CONFIRMATION_TAG]))
        : undefined
    const reasonCode =
      args.purpose === 'confirmation'
        ? 'sendToShipperConfirm'
        : args.purpose === 'delivery'
          ? 'sendToShipperDelivery'
          : 'sendToShipper'
    await this.prisma.order.update({
      where: { id: order.id },
      data: {
        fulfillmentExternalId: args.shipperId,
        fulfillmentError: null,
        ...(args.address
          ? { fulfillmentDivision1: args.address.division1, fulfillmentDivision2: args.address.division2 }
          : {}),
        ...(trackingNumber ? { trackingNumber } : {}),
        ...(tags ? { tags } : {}),
        // Delivery-only / confirmation keep our local warehouse; only full
        // fulfillment reassigns the order to Shipper's managed warehouse.
        ...(args.purpose === 'fulfillment' ? { warehouseId: args.account.warehouseId } : {}),
        fulfillmentAccountId: args.account.id,
        ...(args.purpose !== 'confirmation' ? { shipmentSyncedAt: new Date() } : {}),
      },
    })
    // Pas de coût dans l’API Shipper → grille tarifaire (ESTIMATE).
    await this.shippingCosts
      ?.applyEstimateFromTariff(order.id)
      .catch((err) =>
        this.logger.warn(
          `Shipper tarif ${order.id}: ${err instanceof Error ? err.message : err}`,
        ),
      )
    if (skipAtFulfillment) {
      await this.prisma.orderStatusHistory.create({
        data: {
          orderId: order.id,
          fromStatus: order.status,
          toStatus: order.status,
          actorUserId: args.actorUserId ?? null,
          ...reasonWithCode(storedReason(reasonCode).reason),
        },
      })
      return
    }
    await this.transitions.transition(order.id, OrderStatus.AT_FULFILLMENT, {
      tenantId: args.account.tenantId,
      actorUserId: args.actorUserId,
      source: 'shipping',
      reason: storedReason(reasonCode).reason,
    })
  }

  private async fetchTracking(client: ShipperClient, shipperOrderId: string): Promise<string | null> {
    try {
      const res = await client.request('GET', `/orders/${shipperOrderId}`)
      if (res.status >= 400) return null
      const body = res.body as {
        shipments?: Array<{ tracking_numbers?: Array<{ number?: string }> }>
      }
      return body.shipments?.[0]?.tracking_numbers?.[0]?.number ?? null
    } catch {
      return null
    }
  }

  /**
   * Shipper order created for this order, if any. No idempotency key and no
   * external_order_id filter in the API: search by phone, match external_order_id.
   * Returns undefined when the lookup itself failed.
   */
  private async findRemoteOrder(
    client: ShipperClient,
    order: Pick<Order, 'id' | 'externalNumber' | 'customerPhone' | 'customerPhone2'>,
  ): Promise<string | null | undefined> {
    const phone = shipperPhones(order.customerPhone, order.customerPhone2).phone1
    const externalId = shipperExternalOrderId(order)
    try {
      const res = await client.request('GET', `/orders?per_page=100&search=${encodeURIComponent(phone)}`)
      if (res.status >= 400) return undefined
      const rows = ((res.body as { data?: Array<{ id?: number; external_order_id?: string | null }> } | null)?.data ?? [])
      const hit = rows.find((row) => row.id != null && row.external_order_id === externalId)
      return hit ? String(hit.id) : null
    } catch {
      return undefined
    }
  }

  /**
   * Orders left in SENDING (crash or uncertain answer): confirmed ones go through
   * sendOrders, which looks them up before creating; others only adopt the Shipper
   * id if one exists, so they stay tracked.
   */
  async recoverStaleSends(accountId: string, fetchImpl?: ShipperFetch) {
    const account = await this.prisma.fulfillmentAccount.findUniqueOrThrow({ where: { id: accountId } })
    const stale = await this.prisma.order.findMany({
      where: {
        tenantId: account.tenantId,
        fulfillmentAccountId: accountId,
        fulfillmentExternalId: null,
        fulfillmentError: SENDING,
        updatedAt: { lt: new Date(Date.now() - STALE_SENDING_MS) },
      },
      orderBy: { updatedAt: 'asc' },
      take: 20,
    })
    const confirmed = stale.filter((row) => row.status === OrderStatus.CONFIRMED).map((row) => row.id)
    if (confirmed.length && isShipperFulfillmentEnabled()) {
      await this.sendOrders({ tenantId: account.tenantId, orderIds: confirmed, fetchImpl })
    }
    const others = stale.filter((row) => row.status !== OrderStatus.CONFIRMED)
    if (!others.length) return
    const client = this.client(this.crypto.decryptUtf8(account.credentialsEnc), fetchImpl)
    for (const order of others) {
      const remoteId = await this.findRemoteOrder(client, order)
      if (remoteId === undefined) continue
      await this.prisma.order.updateMany({
        where: { id: order.id, fulfillmentExternalId: null, fulfillmentError: SENDING },
        data: remoteId ? { fulfillmentExternalId: remoteId, fulfillmentError: null } : { fulfillmentError: null },
      })
      if (remoteId) {
        this.logger.warn(`Shipper: commande ${order.id} (${order.status}) existe chez Shipper (${remoteId}) après un envoi interrompu`)
      }
    }
  }

  async cancel(args: { tenantId: string; orderId: string; actorUserId?: string; fetchImpl?: ShipperFetch }) {
    const account = await this.requireAccount(args.tenantId)
    const order = await this.prisma.order.findFirst({
      where: { id: args.orderId, tenantId: args.tenantId },
    })
    if (!order?.fulfillmentExternalId) throw new BadRequestException('Commande non envoyée à Shipper')
    const key = this.crypto.decryptUtf8(account.credentialsEnc)
    const res = await this.client(key, args.fetchImpl).request('POST', `/orders/${order.fulfillmentExternalId}/cancel`)
    if (res.status === 422) throw new BadRequestException(frenchShipperError(422, res.body))
    if (res.status >= 400) throw new BadRequestException(frenchShipperError(res.status, res.body))
    await this.transitions.transition(order.id, OrderStatus.CANCELLED, {
      tenantId: args.tenantId,
      actorUserId: args.actorUserId,
      source: 'shipping',
      reason: storedReason('cancelAtShipper').reason,
    })
    return { ok: true as const }
  }

  async ingestWebhook(accountId: string, rawBody: Buffer, signature: string | undefined) {
    const account = await this.prisma.fulfillmentAccount.findUnique({ where: { id: accountId } })
    if (!account?.webhookSecretEnc || account.status !== 'CONNECTED') {
      return { accepted: false as const }
    }
    const secret = this.crypto.decryptUtf8(account.webhookSecretEnc)
    if (!verifyShipperSignature(secret, rawBody, signature)) return { accepted: false as const }
    const payload = JSON.parse(rawBody.toString('utf8')) as {
      event?: string
      timestamp?: string
      data?: { order_id?: number; status?: string; shipment_uuid?: string; previous_status?: string }
    }
    const eventId = [
      payload.event,
      payload.data?.order_id,
      payload.data?.shipment_uuid,
      payload.data?.status,
      payload.timestamp,
    ].filter(Boolean).join(':') || randomBytes(8).toString('hex')
    try {
      await this.prisma.fulfillmentWebhookReceipt.create({
        data: {
          accountId,
          eventId,
          topic: payload.event || 'unknown',
          payload: payload as object,
          status: WebhookReceiptStatus.PENDING,
        },
      })
    } catch {
      return { accepted: true as const, duplicate: true as const }
    }
    void this.processPending(accountId).catch((err) => this.logger.warn(String(err)))
    return { accepted: true as const, duplicate: false as const }
  }

  async processPending(accountId: string) {
    const rows = await this.prisma.fulfillmentWebhookReceipt.findMany({
      where: { accountId, status: WebhookReceiptStatus.PENDING },
      orderBy: { createdAt: 'asc' },
      take: 20,
    })
    for (const row of rows) {
      try {
        await this.applyPayload(accountId, row.payload)
        await this.prisma.fulfillmentWebhookReceipt.update({
          where: { id: row.id },
          data: { status: WebhookReceiptStatus.DONE, processedAt: new Date() },
        })
      } catch (err) {
        await this.prisma.fulfillmentWebhookReceipt.update({
          where: { id: row.id },
          data: {
            attempts: { increment: 1 },
            lastError: err instanceof Error ? err.message : String(err),
            status: WebhookReceiptStatus.FAILED,
          },
        })
      }
    }
  }

  async applyPayload(accountId: string, payload: unknown) {
    const body = payload as {
      event?: string
      data?: { order_id?: number; status?: string; shipment_uuid?: string }
    }
    const externalId = body.data?.order_id != null ? String(body.data.order_id) : null
    if (!externalId || !body.data?.status) return
    const account = await this.prisma.fulfillmentAccount.findUniqueOrThrow({ where: { id: accountId } })
    const order = await this.prisma.order.findFirst({
      where: { tenantId: account.tenantId, fulfillmentExternalId: externalId },
    })
    if (!order) return
    const kind = body.event === 'shipment.status_changed' ? 'shipment' : 'order'
    const mapped = mapShipperStatus(kind, body.data.status)
    if (mapped.unknown) {
      this.logger.warn(`Shipper statut inconnu ${kind}=${body.data.status} order=${order.id}`)
    }
    await this.prisma.shipmentEvent.create({
      data: {
        orderId: order.id,
        rawStatus: body.data.status,
        status: mapped.status,
        message: mapped.partial
          ? 'Partiel'
          : mapped.unknown
            ? 'Statut inconnu'
            : mapped.reason
              ? `Échec livraison : ${mapped.reason}`
              : null,
        source: 'shipper',
      },
    })
    if (mapped.partial) {
      await this.prisma.order.update({ where: { id: order.id }, data: { fulfillmentPartial: true } })
      return
    }
    if (!mapped.status || mapped.status === order.status) return
    const chain: OrderStatus[] =
      order.status === 'AT_FULFILLMENT' && mapped.status === 'PAID'
        ? [OrderStatus.DELIVERED, OrderStatus.PAID]
        : order.status === 'AT_FULFILLMENT' && mapped.status === 'RETURNED'
          ? [OrderStatus.RETURN_IN_TRANSIT, OrderStatus.RETURNED]
          : [mapped.status]
    for (const target of chain) {
      // Statut global via la table FIXE du provider, puis étape via la
      // correspondance marchande du compte (brut > compte > défaut sociétés).
      const targetStageId = await this.stageMappings.resolveStageId(
        account.tenantId,
        accountId,
        target,
        body.data.status,
      )
      await this.transitions.transition(order.id, target, {
        tenantId: account.tenantId,
        source: 'shipping',
        reason: mapped.reason
          ? storedReason('deliveryFailedReason', { reason: mapped.reason }).reason
          : storedReason('shipperStatus', { status: body.data.status }).reason,
        targetStageId,
      })
    }
  }

  async reconcileConfirmations(accountId: string, fetchImpl?: ShipperFetch) {
    const account = await this.prisma.fulfillmentAccount.findUniqueOrThrow({ where: { id: accountId } })
    if (account.status !== 'CONNECTED') return
    const key = this.crypto.decryptUtf8(account.credentialsEnc)
    const client = this.client(key, fetchImpl)
    const orders = await this.prisma.order.findMany({
      where: {
        tenantId: account.tenantId,
        fulfillmentExternalId: { not: null },
        tags: { has: SHIPPER_CONFIRMATION_TAG },
        status: { in: [OrderStatus.PENDING, OrderStatus.POSTPONED] },
      },
      take: 40,
      orderBy: { updatedAt: 'asc' },
    })
    for (const order of orders) {
      if (!order.fulfillmentExternalId) continue
      const res = await client.request('GET', `/orders/${order.fulfillmentExternalId}`)
      if (res.status >= 400) continue
      const body = res.body as {
        contact_task_status?: string | null
        status?: string
        address?: {
          name?: string
          phone1?: string
          phone2?: string
          address1?: string
          address2?: string
          division_1?: string
          division_2?: string
        }
        shipments?: Array<{ tracking_numbers?: Array<{ number?: string }> }>
      }
      const tracking = body.shipments?.[0]?.tracking_numbers?.[0]?.number
      const addressPatch: Record<string, string | null> = {}
      if (body.address) {
        if (body.address.name && body.address.name !== order.customerName) {
          addressPatch.customerName = body.address.name
        }
        if (body.address.phone1 && body.address.phone1 !== order.customerPhone) {
          addressPatch.customerPhone = body.address.phone1
        }
        if (body.address.phone2 != null && body.address.phone2 !== (order.customerPhone2 ?? '')) {
          addressPatch.customerPhone2 = body.address.phone2 || null
        }
        if (body.address.address1 && body.address.address1 !== order.shippingAddress) {
          addressPatch.shippingAddress = body.address.address1
        }
        if (body.address.division_1 && body.address.division_1 !== order.shippingGov) {
          addressPatch.shippingGov = body.address.division_1
        }
        if (body.address.division_2 && body.address.division_2 !== order.shippingCity) {
          addressPatch.shippingCity = body.address.division_2
        }
        if (body.address.division_1) addressPatch.fulfillmentDivision1 = body.address.division_1
        if (body.address.division_2) addressPatch.fulfillmentDivision2 = body.address.division_2
      }
      if (tracking && tracking !== order.trackingNumber) {
        addressPatch.trackingNumber = tracking
      }
      if (Object.keys(addressPatch).length) {
        await this.prisma.order.update({ where: { id: order.id }, data: addressPatch })
      }
      const mapped = mapShipperContactTask(body.contact_task_status)
      if (!mapped.status || !mapped.reasonCode || mapped.status === order.status) continue
      await this.transitions.transition(order.id, mapped.status, {
        tenantId: account.tenantId,
        source: 'shipping',
        reason: storedReason(mapped.reasonCode).reason,
      })
    }
  }

  async reconcileOpen(accountId: string, fetchImpl?: ShipperFetch) {
    await this.recoverStaleSends(accountId, fetchImpl)
    await this.reconcileConfirmations(accountId, fetchImpl)
    const account = await this.prisma.fulfillmentAccount.findUniqueOrThrow({ where: { id: accountId } })
    const key = this.crypto.decryptUtf8(account.credentialsEnc)
    const client = this.client(key, fetchImpl)
    const orders = await this.prisma.order.findMany({
      where: {
        fulfillmentAccountId: accountId,
        fulfillmentExternalId: { not: null },
        status: { in: ['AT_FULFILLMENT', 'SHIPPED', 'OUT_FOR_DELIVERY'] },
      },
      take: 40,
    })
    for (const order of orders) {
      const res = await client.request('GET', `/orders/${order.fulfillmentExternalId}`)
      if (res.status >= 400) continue
      const body = res.body as {
        status?: string
        shipments?: Array<{ status?: string; tracking_numbers?: Array<{ number?: string; logs?: Array<{ status?: string }> }> }>
      }
      if (body.status) {
        await this.applyPayload(accountId, {
          event: 'order.status_changed',
          data: { order_id: Number(order.fulfillmentExternalId), status: body.status },
        })
      }
      const shipment = body.shipments?.[0]
      const log = shipment?.tracking_numbers?.[0]?.logs?.at(-1)
      if (shipment?.status) {
        await this.applyPayload(accountId, {
          event: 'shipment.status_changed',
          data: { order_id: Number(order.fulfillmentExternalId), status: log?.status || shipment.status },
        })
      }
      const tracking = shipment?.tracking_numbers?.[0]?.number
      if (tracking && tracking !== order.trackingNumber) {
        await this.prisma.order.update({ where: { id: order.id }, data: { trackingNumber: tracking } })
      }
    }
    await this.prisma.fulfillmentAccount.update({
      where: { id: accountId },
      data: { lastReconcileAt: new Date() },
    })
  }

  async ensureWebhooksActive(accountId: string, fetchImpl?: ShipperFetch) {
    const guard = getExternalWebhookMutationBlockReason(this.publicApi.getBaseUrl())
    if (guard) {
      this.logger.log(guard)
      return
    }
    const account = await this.prisma.fulfillmentAccount.findUniqueOrThrow({ where: { id: accountId } })
    if (account.status !== 'CONNECTED') return
    const key = this.crypto.decryptUtf8(account.credentialsEnc)
    const res = await this.client(key, fetchImpl).request('GET', '/webhooks')
    const list = Array.isArray(res.body) ? (res.body as Array<{ id: number; status?: string; url?: string }>) : []
    const ours = list.filter((row) => row.url?.includes(`/webhooks/fulfillment/shipper/${accountId}`))
    const inactive = ours.filter((row) => row.status !== 'active')
    if (!ours.length || inactive.length) {
      for (const row of inactive) {
        await this.client(key, fetchImpl).request('DELETE', `/webhooks/${row.id}`)
      }
      const secret = account.webhookSecretEnc
        ? this.crypto.decryptUtf8(account.webhookSecretEnc)
        : newWebhookSecret()
      await this.registerWebhooks(accountId, secret, fetchImpl)
      this.logger.warn(`Shipper webhooks réenregistrés account=${accountId}`)
      try {
        const admins = await this.prisma.user.findMany({
          where: { status: 'ACTIVE', platformRole: { in: ['SUPER_ADMIN', 'PLATFORM_ADMIN'] } },
          select: { id: true },
        })
        if (admins.length) {
          await this.prisma.inAppNotification.createMany({
            data: admins.map((admin) => ({
              userId: admin.id,
              audience: 'admin',
              type: 'shipper_webhook',
              title: 'Webhook Shipper désactivé',
              body: `Les webhooks du compte ${accountId} ont été réenregistrés.`,
            })),
          })
        }
      } catch (err) {
        this.logger.warn(`Alerte Monitoring Shipper: ${err instanceof Error ? err.message : String(err)}`)
      }
    }
    await this.prisma.fulfillmentAccount.update({
      where: { id: accountId },
      data: { lastWebhookCheckAt: new Date() },
    })
  }

  private async registerWebhooks(accountId: string, secret: string, fetchImpl?: ShipperFetch) {
    const guard = getExternalWebhookMutationBlockReason(this.publicApi.getBaseUrl())
    if (guard) {
      this.logger.log(guard)
      return
    }
    const account = await this.prisma.fulfillmentAccount.findUniqueOrThrow({ where: { id: accountId } })
    const key = this.crypto.decryptUtf8(account.credentialsEnc)
    const url = `${this.publicApi.getBaseUrl()}/webhooks/fulfillment/shipper/${accountId}`
    const res = await this.client(key, fetchImpl).request('POST', '/webhooks', {
      url,
      events: ['order.status_changed', 'shipment.status_changed'],
      secret,
    })
    if (res.status >= 400) {
      this.logger.warn(`Webhook Shipper non enregistré: ${frenchShipperError(res.status, res.body)}`)
      return
    }
    const id = (res.body as { id?: number }).id
    await this.prisma.fulfillmentAccount.update({
      where: { id: accountId },
      data: {
        webhookSecretEnc: this.crypto.encryptUtf8(secret),
        webhookRemoteIds: id != null ? [id] : [],
      },
    })
  }

  private async failSend(orderId: string, message: string) {
    await this.prisma.order.update({
      where: { id: orderId },
      data: { fulfillmentError: message },
    })
  }

  private async requireAccount(tenantId: string) {
    const account = await this.prisma.fulfillmentAccount.findFirst({
      where: { tenantId, provider: 'shipper', status: 'CONNECTED' },
    })
    if (!account) throw new BadRequestException('Shipper n’est pas connecté')
    return account
  }
}

const defaultFetch: ShipperFetch = async (input) => {
  const response = await fetch(input.url, {
    method: input.method,
    headers: input.headers,
    body: input.body,
  })
  const text = await response.text()
  let body: unknown = null
  try {
    body = text ? JSON.parse(text) : null
  } catch {
    body = { error: text }
  }
  const headers: Record<string, string> = {}
  response.headers.forEach((value, key) => {
    headers[key.toLowerCase()] = value
  })
  return { status: response.status, body, headers }
}
