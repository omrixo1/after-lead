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
import { getExternalWebhookMutationBlockReason } from '../../common/external-webhook-guard'
import { storedReason } from '../../common/stored-reason'
import { StockService } from '../../inventory/stock.service'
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
  shipperExternalOrderId,
  shipperPhones,
  verifyShipperSignature,
} from './shipper-payload'
import { CarrierStageMappingService } from '../carrier-stage-mapping.service'
import type { PatchShipperSettingsDto } from './dto/patch-shipper-settings.dto'
import { mapShipperStatus } from './shipper-status'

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

export const SETTINGS_SELECT = {
  preferWhenStock: true,
  serviceMode: true,
  confirmationBy: true,
  sendTrigger: true,
  sendStageId: true,
  autoFulfill: true,
  storeName: true,
} as const

@Injectable()
export class ShipperService implements OnModuleInit {
  private readonly logger = new Logger(ShipperService.name)
  private readonly sendSettings = new Map<string, { value: SendSettings | null; at: number }>()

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
    @Optional() private readonly changeHooks?: OrderChangeHooks,
  ) {}

  onModuleInit() {
    this.changeHooks?.register('shipper.autoSend', (change) => this.onOrderChange(change))
  }

  /** Send trigger: entering CONFIRMED (ON_CONFIRMATION) or the chosen stage (ON_STAGE). */
  async onOrderChange(change: OrderChange) {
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
    if (dto.serviceMode === FulfillmentServiceMode.DELIVERY_ONLY) {
      throw new BadRequestException(apiMessage('apps.shipperModeNotAvailable'))
    }
    if (dto.confirmationBy === FulfillmentConfirmationBy.PROVIDER) {
      throw new BadRequestException(apiMessage('apps.shipperConfirmationNotAvailable'))
    }
    const account = await this.prisma.fulfillmentAccount.findUniqueOrThrow({
      where: { tenantId_provider: { tenantId, provider: 'shipper' } },
    })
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
    const updated = await this.prisma.fulfillmentAccount.update({
      where: { id: account.id },
      data: {
        ...(dto.preferWhenStock != null ? { preferWhenStock: dto.preferWhenStock } : {}),
        ...(dto.serviceMode ? { serviceMode: dto.serviceMode } : {}),
        ...(dto.confirmationBy ? { confirmationBy: dto.confirmationBy } : {}),
        ...(dto.autoFulfill != null ? { autoFulfill: dto.autoFulfill } : {}),
        ...(storeName !== undefined ? { storeName } : {}),
        sendTrigger,
        sendStageId: sendTrigger === FulfillmentSendTrigger.ON_STAGE ? sendStageId : null,
        autoSend: sendTrigger !== FulfillmentSendTrigger.MANUAL,
      },
      select: SETTINGS_SELECT,
    })
    this.sendSettings.delete(tenantId)
    return updated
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

  /** Checks the stored key against Shipper (read-only call); the key never leaves the server. */
  async testStoredKey(tenantId: string, fetchImpl?: ShipperFetch) {
    const account = await this.prisma.fulfillmentAccount.findFirst({
      where: { tenantId, provider: 'shipper', status: { not: 'DISCONNECTED' } },
    })
    if (!account) throw new BadRequestException('Shipper n’est pas connecté')
    return this.testKey(this.crypto.decryptUtf8(account.credentialsEnc), fetchImpl)
  }

  async connect(args: { tenantId: string; apiKey: string; fetchImpl?: ShipperFetch }) {
    const key = args.apiKey.trim()
    if (key.length < 8) throw new BadRequestException('Clé API requise')
    const probe = await this.testKey(key, args.fetchImpl)
    const secret = newWebhookSecret()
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
      },
      update: {
        status: 'CONNECTED',
        credentialsEnc: this.crypto.encryptUtf8(key),
        webhookSecretEnc: this.crypto.encryptUtf8(secret),
        disconnectedAt: null,
        orgName: probe.country,
      },
    })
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
    this.sendSettings.delete(args.tenantId)
    await this.registerWebhooks(account.id, secret, args.fetchImpl)
    await this.refreshDivisions(account.id, args.fetchImpl)
    await this.syncProducts(account.id, args.fetchImpl)
    return { accountId: account.id, warehouseId: warehouse.id, orgName: probe.country }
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
    return { ok: true as const }
  }

  async syncProducts(accountId: string, fetchImpl?: ShipperFetch) {
    const account = await this.prisma.fulfillmentAccount.findUniqueOrThrow({ where: { id: accountId } })
    const key = this.crypto.decryptUtf8(account.credentialsEnc)
    const client = this.client(key, fetchImpl)
    let page = 1
    let last = 1
    const variants = await this.prisma.variant.findMany({
      where: { tenantId: account.tenantId, sku: { not: null } },
      select: { id: true, sku: true },
    })
    const bySku = new Map(variants.filter((v) => v.sku).map((v) => [v.sku!.trim().toLowerCase(), v.id]))
    do {
      const res = await client.request('GET', `/products?per_page=100&page=${page}`)
      if (res.status >= 400) throw new BadRequestException(frenchShipperError(res.status, res.body))
      const payload = res.body as { data?: ProductRow[]; pagination?: { last_page?: number } }
      last = payload.pagination?.last_page ?? 1
      for (const product of payload.data ?? []) {
        const rows = product.variants?.length
          ? product.variants.map((v) => ({
              externalProductId: product.uuid,
              externalVariantId: v.uuid,
              sku: v.sku || product.sku,
              name: `${product.name} ${v.name}`.trim(),
              qty: v.available_qte ?? product.available_qte ?? 0,
            }))
          : [{
              externalProductId: product.uuid,
              externalVariantId: product.uuid,
              sku: product.sku,
              name: product.name,
              qty: product.available_qte ?? 0,
            }]
        for (const row of rows) {
          const variantId = row.sku ? bySku.get(row.sku.trim().toLowerCase()) ?? null : null
          await this.prisma.fulfillmentProductMapping.upsert({
            where: {
              accountId_externalVariantId: { accountId, externalVariantId: row.externalVariantId },
            },
            create: {
              accountId,
              externalProductId: row.externalProductId,
              externalVariantId: row.externalVariantId,
              externalSku: row.sku ?? null,
              name: row.name,
              availableQty: row.qty,
              variantId,
            },
            update: {
              externalSku: row.sku ?? null,
              name: row.name,
              availableQty: row.qty,
              ...(variantId ? { variantId } : {}),
              active: true,
            },
          })
        }
      }
      page += 1
    } while (page <= last)
    await this.syncStock(accountId)
    await this.prisma.fulfillmentAccount.update({
      where: { id: accountId },
      data: { lastProductSyncAt: new Date() },
    })
  }

  async syncStock(accountId: string) {
    const account = await this.prisma.fulfillmentAccount.findUniqueOrThrow({ where: { id: accountId } })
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
    const account = await this.prisma.fulfillmentAccount.findFirst({
      where: { tenantId, provider: 'shipper', status: 'CONNECTED' },
    })
    if (!account?.warehouseId || account.sendTrigger === FulfillmentSendTrigger.MANUAL) return
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, tenantId },
      select: { warehouseId: true, status: true, fulfillmentExternalId: true },
    })
    if (!order || order.fulfillmentExternalId || order.warehouseId !== account.warehouseId) return
    if (order.status !== 'CONFIRMED') return
    await this.sendOrders({ tenantId, orderIds: [orderId] })
  }

  async sendOrders(args: { tenantId: string; orderIds: string[]; actorUserId?: string; fetchImpl?: ShipperFetch }) {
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
      results.push(await this.sendOne({
        account,
        orderId,
        client,
        level1: divisions.level1,
        level2ByParent,
        storeName,
        actorUserId: args.actorUserId,
      }))
    }
    return { results }
  }

  private async sendOne(args: {
    account: { id: string; tenantId: string; warehouseId: string | null; autoFulfill: boolean }
    orderId: string
    client: ShipperClient
    level1: ShipperDivision[]
    level2ByParent: Map<number, ShipperDivision[]>
    storeName: string
    actorUserId?: string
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
    if (stale) {
      const remoteId = await this.findRemoteOrder(args.client, order)
      if (remoteId === undefined) {
        return { orderId: order.id, ok: false, error: 'Vérification Shipper impossible, réessayez plus tard' }
      }
      if (remoteId) {
        await this.recordSent({ order, shipperId: remoteId, account: args.account, actorUserId: args.actorUserId })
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
    const lines = Array.isArray(order.lines) ? (order.lines as Array<Record<string, unknown>>) : []
    const items = []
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
      autoFulfill: args.account.autoFulfill,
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
    await this.recordSent({ order, shipperId, account: args.account, address, actorUserId: args.actorUserId })
    return { orderId: order.id, ok: true, shipperOrderId: shipperId }
  }

  private async recordSent(args: {
    order: Order
    shipperId: string
    account: { id: string; tenantId: string; warehouseId: string | null }
    address?: { division1: string | null; division2: string | null }
    actorUserId?: string
  }) {
    const { order } = args
    await this.prisma.order.update({
      where: { id: order.id },
      data: {
        fulfillmentExternalId: args.shipperId,
        fulfillmentError: null,
        ...(args.address
          ? { fulfillmentDivision1: args.address.division1, fulfillmentDivision2: args.address.division2 }
          : {}),
        warehouseId: args.account.warehouseId,
        fulfillmentAccountId: args.account.id,
        shipmentSyncedAt: new Date(),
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
    await this.transitions.transition(order.id, OrderStatus.AT_FULFILLMENT, {
      tenantId: args.account.tenantId,
      actorUserId: args.actorUserId,
      source: 'shipping',
      reason: storedReason('sendToShipper').reason,
    })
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
    if (confirmed.length) {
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

  async reconcileOpen(accountId: string, fetchImpl?: ShipperFetch) {
    await this.recoverStaleSends(accountId, fetchImpl)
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
