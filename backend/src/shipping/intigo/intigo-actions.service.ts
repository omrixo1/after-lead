import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common'
import { OrderStatus, type CarrierAccount, type Order } from '@prisma/client'
import { carrierAddressLine } from '@afterlead/shared'

import { apiMessage } from '../../common/api-text'
import { PrismaService } from '../../prisma/prisma.service'
import { ShippingCostService } from '../shipping-cost.service'
import { IntigoClient, type IntigoFetch } from './intigo-client'
import { intigoBordereauFormat } from './intigo-bordereau-format'
import {
  classifyIntigoCancel,
  type IntigoCancelBlockReason,
  type IntigoCancelKind,
  parseIntigoStatusCode,
} from './intigo-cancel-policy'
import { pickupIndexForWarehouse } from './intigo-settings'
import { IntigoService } from './intigo.service'
import { IntigoApiError, normalizeTnPhone8 } from './intigo.types'
import { hasIntigoNid } from '../intigo-ready'

export type IntigoActor = { userId: string; email?: string | null }

@Injectable()
export class IntigoActionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly intigo: IntigoService,
    private readonly shippingCosts: ShippingCostService,
  ) {}

  private async load(tenantId: string, orderId: string, fetchImpl?: IntigoFetch) {
    const order = await this.prisma.order.findFirst({ where: { id: orderId, tenantId } })
    if (!order) throw new NotFoundException(apiMessage('inventory.orderNotFound'))
    if (!order.carrierAccountId || !order.trackingNumber) {
      throw new BadRequestException(apiMessage('shipping.noIntigoParcel'))
    }
    const account = await this.prisma.carrierAccount.findUnique({
      where: { id: order.carrierAccountId },
    })
    if (!account || account.carrierKey !== 'intigo') {
      throw new BadRequestException(apiMessage('shipping.noIntigoParcel'))
    }
    const client = this.intigo.clientFor(account, fetchImpl)
    return { order, account, client, nid: order.trackingNumber }
  }

  private statusCode(order: Order): number | null {
    const n = Number(order.carrierStatusRaw)
    return Number.isFinite(n) && order.carrierStatusRaw ? n : null
  }

  private async audit(
    tenantId: string,
    actor: IntigoActor,
    action: string,
    description: string,
    orderId: string,
    metadata?: Record<string, unknown>,
  ) {
    await this.prisma.auditLog
      .create({
        data: {
          tenantId,
          userId: actor.userId,
          actorUserId: actor.userId,
          userEmail: actor.email ?? undefined,
          action,
          description,
          entityType: 'Order',
          entityId: orderId,
          metadata: (metadata ?? {}) as object,
        },
      })
      .catch(() => undefined)
  }

  private async event(orderId: string, rawStatus: string, message: string) {
    await this.prisma.shipmentEvent.create({
      data: { orderId, rawStatus, status: null, message, source: 'intigo' },
    })
  }

  private rethrowIntigo(err: unknown): never {
    if (err instanceof IntigoApiError && err.messageCode) {
      const payload = {
        message: err.message,
        messageCode: err.messageCode,
        ...(err.messageParams ? { messageParams: err.messageParams } : {}),
      }
      if (err.status === 409) throw new ConflictException(payload)
      throw new BadRequestException(payload)
    }
    throw err
  }

  /** 409: refresh parcel status, then retry the action once. */
  private async withConflictRetry<T>(
    loaded: { order: Order; client: IntigoClient },
    fn: () => Promise<T>,
  ): Promise<T> {
    try {
      return await fn()
    } catch (err) {
      if (!(err instanceof IntigoApiError) || err.status !== 409) throw err
      await this.intigo.refreshOrder(loaded.order, loaded.client).catch(() => undefined)
      return await fn()
    }
  }

  private async afterAction(
    tenantId: string,
    actor: IntigoActor,
    action: string,
    description: string,
    loaded: { order: Order; account: CarrierAccount; client: IntigoClient },
  ) {
    await this.event(loaded.order.id, action, description)
    await this.audit(tenantId, actor, `intigo.${action}`, description, loaded.order.id, {
      nid: loaded.order.trackingNumber,
    })
    await this.intigo.refreshOrder(loaded.order, loaded.client).catch(() => undefined)
    return { ok: true as const, message: description }
  }

  async cancel(tenantId: string, orderId: string, actor: IntigoActor, fetchImpl?: IntigoFetch) {
    const result = await this.cancelParcel(tenantId, orderId, actor, fetchImpl)
    return { ok: true as const, message: result.message, outcome: result.kind }
  }

  /**
   * After Lead order cancel while an Intigo parcel exists: cancel at Intigo first.
   * Pickup (1100) → caller marks Annulée. Warehouse (2xxx) → Retour en cours until 6900.
   * Transfer (3xxx) → request sent, order status unchanged.
   */
  async cancelForOrderCancel(
    tenantId: string,
    orderId: string,
    actor: IntigoActor,
    fetchImpl?: IntigoFetch,
  ): Promise<
    | { handled: false }
    | { handled: true; kind: IntigoCancelKind; orderTarget: 'CANCELLED' | 'RETURN_IN_TRANSIT' | 'KEEP'; message: string }
  > {
    const order = await this.prisma.order.findFirst({ where: { id: orderId, tenantId } })
    if (!order?.trackingNumber || !order.carrierAccountId) return { handled: false }
    const account = await this.prisma.carrierAccount.findUnique({ where: { id: order.carrierAccountId } })
    if (!account || account.carrierKey !== 'intigo') return { handled: false }
    const result = await this.cancelParcel(tenantId, orderId, actor, fetchImpl)
    if (result.kind === 'pickup') {
      return { handled: true, kind: result.kind, orderTarget: 'CANCELLED', message: result.message }
    }
    if (result.kind === 'warehouse') {
      return { handled: true, kind: result.kind, orderTarget: 'RETURN_IN_TRANSIT', message: result.message }
    }
    return { handled: true, kind: result.kind, orderTarget: 'KEEP', message: result.message }
  }

  private blockMessage(reason: IntigoCancelBlockReason | null) {
    if (reason === 'route') return apiMessage('shipping.intigoCancelBlockedRoute')
    if (reason === 'delivered') return apiMessage('shipping.intigoCancelBlockedDelivered')
    if (reason === 'returning') return apiMessage('shipping.intigoCancelBlockedReturning')
    if (reason === 'cancelled') return apiMessage('shipping.intigoCancelBlockedCancelled')
    return apiMessage('shipping.intigoCancelBlockedUnknown')
  }

  private async liveStatusCode(
    loaded: { order: Order; client: IntigoClient; nid: string },
  ): Promise<number | null> {
    try {
      const [item] = await loaded.client.bulkStatus([loaded.nid])
      if (item?.found && item.status != null) return item.status
    } catch {
      /* fall back to the last stored code */
    }
    return parseIntigoStatusCode(loaded.order.carrierStatusRaw) ?? this.statusCode(loaded.order)
  }

  private async cancelParcel(
    tenantId: string,
    orderId: string,
    actor: IntigoActor,
    fetchImpl?: IntigoFetch,
  ): Promise<{ kind: IntigoCancelKind; message: string }> {
    const loaded = await this.load(tenantId, orderId, fetchImpl)
    const before = classifyIntigoCancel(await this.liveStatusCode(loaded))
    if (!before.cancellable) {
      throw new BadRequestException(this.blockMessage(before.blockReason))
    }
    try {
      const res = await this.withConflictRetry(loaded, async () => {
        const again = classifyIntigoCancel(await this.liveStatusCode(loaded))
        if (!again.cancellable) {
          throw new BadRequestException(this.blockMessage(again.blockReason))
        }
        return loaded.client.cancel(loaded.nid!)
      })
      const message =
        res.message ||
        (before.kind === 'pickup'
          ? 'Annulation gratuite, le colis n’a pas été ramassé'
          : before.kind === 'warehouse'
            ? 'Retour demandé chez Intigo'
            : 'Demande d’annulation envoyée — Intigo l’appliquera à l’arrivée')
      await this.afterAction(tenantId, actor, 'cancel', message, loaded)
      await this.applyCancelOutcome(loaded.order.id, tenantId, before.kind)
      return { kind: before.kind, message }
    } catch (err) {
      if (err instanceof BadRequestException) throw err
      this.rethrowIntigo(err)
    }
  }

  /** After a successful cancel, force the After Lead status the Partner V3 transition implies. */
  private async applyCancelOutcome(orderId: string, tenantId: string, kind: IntigoCancelKind) {
    const order = await this.prisma.order.findFirst({ where: { id: orderId, tenantId } })
    if (!order) return
    if (kind === 'pickup' && order.status !== OrderStatus.CANCELLED) {
      await this.intigo.applyOrderStatus(order, OrderStatus.CANCELLED, 'intigo cancel pickup')
    }
    if (kind === 'warehouse' && order.status !== OrderStatus.RETURN_IN_TRANSIT) {
      await this.intigo.applyOrderStatus(order, OrderStatus.RETURN_IN_TRANSIT, 'intigo cancel warehouse')
    }
  }

  async changeAddress(
    tenantId: string,
    orderId: string,
    input: { address: string; city_id?: number; district_id?: number; neighborhood_id?: number },
    actor: IntigoActor,
    fetchImpl?: IntigoFetch,
  ) {
    const loaded = await this.load(tenantId, orderId, fetchImpl)
    this.assertModifiable(loaded.order)
    const address = carrierAddressLine(input.address, loaded.order.shippingCity, loaded.order.shippingGov)
    try {
      const res = await this.withConflictRetry(loaded, () =>
        loaded.client.changeAddress(loaded.nid!, { ...input, address }),
      )
      return this.afterAction(tenantId, actor, 'change_address', res.message || 'Adresse modifiée chez Intigo', loaded)
    } catch (err) {
      this.rethrowIntigo(err)
    }
  }

  async changePhone(
    tenantId: string,
    orderId: string,
    phone: string,
    actor: IntigoActor,
    fetchImpl?: IntigoFetch,
  ) {
    const loaded = await this.load(tenantId, orderId, fetchImpl)
    this.assertModifiable(loaded.order)
    const normalized = normalizeTnPhone8(phone)
    if (normalized.length !== 8) {
      throw new BadRequestException(apiMessage('shipping.invalidPhone8'))
    }
    try {
      const res = await this.withConflictRetry(loaded, () => loaded.client.changePhone(loaded.nid!, normalized))
      return this.afterAction(tenantId, actor, 'change_phone', res.message || 'Téléphone modifié chez Intigo', loaded)
    } catch (err) {
      this.rethrowIntigo(err)
    }
  }

  async changePrice(
    tenantId: string,
    orderId: string,
    price: number,
    actor: IntigoActor,
    fetchImpl?: IntigoFetch,
  ) {
    const loaded = await this.load(tenantId, orderId, fetchImpl)
    this.assertModifiable(loaded.order)
    if (!Number.isFinite(price) || price < 0) throw new BadRequestException(apiMessage('shipping.invalidCodAmount'))
    try {
      const res = await this.withConflictRetry(loaded, () =>
        loaded.client.changePrice(loaded.nid!, Math.round(price * 1000) / 1000),
      )
      return this.afterAction(tenantId, actor, 'change_price', res.message || 'Montant COD modifié chez Intigo', loaded)
    } catch (err) {
      this.rethrowIntigo(err)
    }
  }

  /** Mise à jour complète — uniquement tant que le colis est en attente d’enlèvement (1000). */
  async patch(
    tenantId: string,
    orderId: string,
    patch: Record<string, unknown>,
    actor: IntigoActor,
    fetchImpl?: IntigoFetch,
  ) {
    const loaded = await this.load(tenantId, orderId, fetchImpl)
    if (this.statusCode(loaded.order) !== 1000) {
      throw new BadRequestException(
        apiMessage('shipping.intigoUpdateOnly1000'),
      )
    }
    const next = { ...patch }
    if (typeof next.destination_address === 'string' && !next.destination_address.trim()) {
      next.destination_address = carrierAddressLine('', loaded.order.shippingCity, loaded.order.shippingGov)
    }
    try {
      const res = await this.withConflictRetry(loaded, () => loaded.client.patchParcel(loaded.nid!, next))
      return this.afterAction(
        tenantId,
        actor,
        'patch',
        `Colis mis à jour chez Intigo (${(res.updated_fields ?? []).join(', ') || 'champs transmis'})`,
        loaded,
      )
    } catch (err) {
      this.rethrowIntigo(err)
    }
  }

  /**
   * Relance livraison. Sans `acceptFee`, un 402 d’Intigo est converti en
   * `{ needsFee: true, fee }` pour demander confirmation au marchand.
   */
  async relance(
    tenantId: string,
    orderId: string,
    acceptFee: boolean,
    actor: IntigoActor,
    fetchImpl?: IntigoFetch,
    acceptedFee?: number | null,
  ) {
    const loaded = await this.load(tenantId, orderId, fetchImpl)
    try {
      const res = await this.withConflictRetry(loaded, () => loaded.client.relance(loaded.nid!, acceptFee))
      if (acceptFee) {
        await this.shippingCosts.recordRelanceFee(orderId, {
          apiFee: acceptedFee != null && Number.isFinite(acceptedFee) ? acceptedFee : null,
        })
      }
      return {
        ...(await this.afterAction(tenantId, actor, 'relance', res.message || 'Relance envoyée à Intigo', loaded)),
        needsFee: false as const,
        fee: null as number | null,
      }
    } catch (err) {
      if (err instanceof IntigoApiError && err.status === 402 && !acceptFee) {
        return {
          ok: false as const,
          needsFee: true as const,
          fee: parseRelanceFee(err.body),
          ...apiMessage('shipping.intigoRelanceNeedsFee'),
        }
      }
      this.rethrowIntigo(err)
    }
  }

  async reportDelay(
    tenantId: string,
    orderId: string,
    reason: string | undefined,
    actor: IntigoActor,
    fetchImpl?: IntigoFetch,
  ) {
    const loaded = await this.load(tenantId, orderId, fetchImpl)
    try {
      const res = await this.withConflictRetry(loaded, () => loaded.client.reportDelay(loaded.nid!, reason))
      return this.afterAction(tenantId, actor, 'report_delay', res.message || 'Retard signalé à Intigo', loaded)
    } catch (err) {
      this.rethrowIntigo(err)
    }
  }

  async reroute(
    tenantId: string,
    orderId: string,
    input: { client_name: string; client_phone: string; address: string; city_id: number; district_id?: number; neighborhood_id?: number; price: number },
    actor: IntigoActor,
    fetchImpl?: IntigoFetch,
  ) {
    const loaded = await this.load(tenantId, orderId, fetchImpl)
    const code = this.statusCode(loaded.order)
    if (code !== 2001 && code !== 2100 && code !== 6000) {
      throw new BadRequestException(
        apiMessage('shipping.intigoRerouteOnly'),
      )
    }
    const phone = normalizeTnPhone8(input.client_phone)
    if (phone.length !== 8) throw new BadRequestException(apiMessage('shipping.invalidPhone8'))
    const address = carrierAddressLine(input.address, loaded.order.shippingCity, loaded.order.shippingGov)
    try {
      const res = await this.withConflictRetry(loaded, () =>
        loaded.client.reroute(loaded.nid!, { ...input, client_phone: phone, address }),
      )
      return this.afterAction(tenantId, actor, 'reroute', res.message || 'Colis réacheminé par Intigo', loaded)
    } catch (err) {
      this.rethrowIntigo(err)
    }
  }

  /** Crée un colis d’échange à partir d’un colis livré. */
  async exchange(
    tenantId: string,
    orderId: string,
    input: { exchange_price: number; description: string; pickup_index?: number; package_size?: number },
    actor: IntigoActor,
    fetchImpl?: IntigoFetch,
  ) {
    const loaded = await this.load(tenantId, orderId, fetchImpl)
    const settings = this.intigo.settingsOf(loaded.account)
    const pickupIndex = input.pickup_index ?? pickupIndexForWarehouse(settings, loaded.order.warehouseId)
    if (pickupIndex == null) {
      throw new BadRequestException(
        apiMessage('shipping.intigoPickupNotConfigured', {
          warehouse: loaded.order.warehouseId ?? '—',
        }),
      )
    }
    const shopUrl = settings.shopUrl ?? ''
    try {
      const res = await this.withConflictRetry(loaded, () =>
        loaded.client.exchange({
          old_parcel_nid: loaded.nid!,
          exchange_price: Math.round(input.exchange_price * 1000) / 1000,
          description: input.description.slice(0, 500),
          pickup_index: pickupIndex,
          package_size: input.package_size ?? settings.packageSize,
          source: this.intigo.sourceFor(shopUrl),
        }),
      )
      const newNid = res.nid ?? res.parcel?.nid ?? null
      await this.event(loaded.order.id, 'exchange', `Colis d’échange créé chez Intigo${newNid ? ` (${newNid})` : ''}`)
      await this.audit(tenantId, actor, 'intigo.exchange', 'Colis d’échange créé chez Intigo', loaded.order.id, {
        nid: loaded.nid,
        exchangeNid: newNid,
      })
      return { ok: true as const, exchangeNid: newNid, message: res.message || 'Colis d’échange créé chez Intigo' }
    } catch (err) {
      this.rethrowIntigo(err)
    }
  }

  /** Modification adresse / téléphone / montant : statut Intigo < 5000. */
  private assertModifiable(order: Order) {
    const code = this.statusCode(order)
    if (code != null && code >= 5000) {
      throw new BadRequestException(apiMessage('shipping.intigoAlreadyClosed'))
    }
  }

  // ————————————————— Finance —————————————————

  async listPaymentRequests(tenantId: string, accountId: string, fetchImpl?: IntigoFetch) {
    const account = await this.intigo.requireAccount(tenantId, accountId)
    const client = this.intigo.clientFor(account, fetchImpl)
    const items = await client.listPaymentRequests()
    return { items }
  }

  async createPaymentRequest(
    tenantId: string,
    accountId: string,
    input: { payment_type: number; warehouse_id?: number },
    actor: IntigoActor,
    fetchImpl?: IntigoFetch,
  ) {
    const account = await this.intigo.requireAccount(tenantId, accountId)
    const client = this.intigo.clientFor(account, fetchImpl)
    if (input.payment_type === 1 && !input.warehouse_id) {
      throw new BadRequestException(apiMessage('shipping.cashHubRequired'))
    }
    const created = await client.createPaymentRequest(input)
    await this.prisma.auditLog
      .create({
        data: {
          tenantId,
          userId: actor.userId,
          actorUserId: actor.userId,
          userEmail: actor.email ?? undefined,
          action: 'intigo.payment_request',
          description: 'Demande de paiement COD créée chez Intigo',
          entityType: 'CarrierAccount',
          entityId: accountId,
          metadata: { paymentType: input.payment_type } as object,
        },
      })
      .catch(() => undefined)
    return created
  }

  /**
   * Étiquettes Intigo (chunks de 50 nids). `format` follows Réglages › Livraison label format
   * (Partner V3.4.0 bordereau `format`).
   */
  async labelHtml(
    tenantId: string,
    orderIds: string[],
    fetchImpl?: IntigoFetch,
  ): Promise<{ kind: 'html' | 'zpl'; body: string }> {
    const [orders, settings] = await Promise.all([
      this.prisma.order.findMany({
        where: { tenantId, id: { in: orderIds }, trackingNumber: { not: null } },
        select: { id: true, trackingNumber: true, carrierAccountId: true },
      }),
      this.prisma.tenantShippingSettings.findUnique({
        where: { tenantId },
        select: { labelFormat: true },
      }),
    ])
    if (!orders.length) throw new BadRequestException(apiMessage('shipping.noIntigoToPrint'))
    const format = intigoBordereauFormat(settings?.labelFormat)
    const byAccount = new Map<string, string[]>()
    for (const o of orders) {
      if (!o.carrierAccountId || !o.trackingNumber || !hasIntigoNid(o.trackingNumber)) continue
      const list = byAccount.get(o.carrierAccountId) ?? []
      list.push(o.trackingNumber)
      byAccount.set(o.carrierAccountId, list)
    }
    const parts: string[] = []
    let kind: 'html' | 'zpl' = format === 'zpl' ? 'zpl' : 'html'
    for (const [accountId, nids] of byAccount) {
      const account = await this.intigo.requireAccount(tenantId, accountId)
      const client = this.intigo.clientFor(account, fetchImpl)
      for (let i = 0; i < nids.length; i += 50) {
        const chunk = await client.fetchLabelHtml(nids.slice(i, i + 50), format)
        kind = chunk.kind
        parts.push(chunk.body)
      }
    }
    if (!parts.length) throw new BadRequestException(apiMessage('shipping.noIntigoToPrint'))
    if (kind === 'zpl') return { kind: 'zpl', body: parts.join('\n') }
    return {
      kind: 'html',
      body: parts.join('\n<div style="page-break-after: always;"></div>\n'),
    }
  }
}

/** Extrait le montant des frais d’une réponse 402 (forme non documentée → défensif). */
export function parseRelanceFee(body: unknown): number | null {
  if (!body || typeof body !== 'object') return null
  const seen = new Set<object>()
  const queue: unknown[] = [body]
  while (queue.length) {
    const current = queue.shift()
    if (!current || typeof current !== 'object' || seen.has(current as object)) continue
    seen.add(current as object)
    for (const [key, value] of Object.entries(current as Record<string, unknown>)) {
      const k = key.toLowerCase()
      if (['fee', 'amount', 'surcharge', 'cost', 'price', 'extra_fee', 'relance_fee'].includes(k)) {
        const n = Number(value)
        if (Number.isFinite(n) && n > 0) return n
      }
      if (value && typeof value === 'object') queue.push(value)
    }
  }
  return null
}
