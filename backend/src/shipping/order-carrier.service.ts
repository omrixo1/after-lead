import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
  Optional,
} from '@nestjs/common'
import { AuditSource, MembershipRole, OrderStatus, Prisma, ShipmentScanItemStatus } from '@prisma/client'

import { ActivityLogService } from '../activity/activity-log.service'
import { apiMessage } from '../common/api-text'
import { CARRIER_NONE } from '../common/feature-flags'
import { OrderChangeHooks } from '../orders/order-change-hooks.service'
import { mapTnGovernorate } from '../orders/tn-governorates'
import { PrismaService } from '../prisma/prisma.service'
import {
  CarrierAccountsService,
  carrierLabelRequired,
  carrierRequiresDelegation,
  isUsableCarrierAccount,
} from './carrier-accounts.service'
import { assertCarrierCallAllowed, isMockCarrierTenant, MOCK_CARRIER_KEY } from './carrier-guard'
import { CarrierRegistry } from './carrier/carrier-registry'
import { IntigoService } from './intigo/intigo.service'

/** The carrier a parcel is assigned to (shown on the label, the list and the scan modal). */
export type OrderCarrierRef = {
  id: string
  name: string
  carrierKey: string
  /** The carrier's own label / tracking barcode is required: the parcel is created at the carrier BEFORE printing. */
  labelFirst: boolean
  /** The carrier needs a city / délégation on the order (per-carrier rule, default: required). */
  requireDelegation: boolean
}

export type CarrierChoice = OrderCarrierRef & {
  isDefault: boolean
  labelRequired: boolean
  testMode: boolean
  /** Gouvernorats the livreur delivers; null = no list known (assumed everywhere). */
  coveredGovernorates: string[] | null
}

export type CarrierChangeSkip = 'not_found' | 'stage' | 'sent' | 'in_send' | 'cancel_failed' | 'not_covered'

/** Statuses a livreur can still be changed in: before the parcel leaves (« Attente colis », « À étiqueter »…). */
const CHANGEABLE_STATUSES: ReadonlySet<OrderStatus> = new Set([
  OrderStatus.PENDING,
  OrderStatus.CONFIRMED,
  OrderStatus.AWAITING_STOCK,
  OrderStatus.AWAITING_PARCEL,
  OrderStatus.PACKING,
  OrderStatus.READY_TO_SHIP,
  OrderStatus.POSTPONED,
  OrderStatus.ON_HOLD,
  OrderStatus.UNREACHABLE,
])

type OrderForCarrier = {
  id: string
  assignedCarrierAccountId: string | null
  warehouseId: string | null
  shippingGov: string | null
  shippingCity: string | null
  boutiqueId: string | null
  status?: OrderStatus
  shipmentSyncedAt?: Date | null
  trackingNumber?: string | null
}

const HANDED_STATUSES: ReadonlySet<OrderStatus> = new Set([
  OrderStatus.SHIPPED,
  OrderStatus.OUT_FOR_DELIVERY,
  OrderStatus.DELIVERY_FAILED,
  OrderStatus.DELIVERED,
  OrderStatus.RETURN_IN_TRANSIT,
  OrderStatus.RETURNED,
  OrderStatus.PAID,
  OrderStatus.AT_FULFILLMENT,
  OrderStatus.PARTIALLY_DELIVERED,
])

const UNSHIPPED_STATUSES: OrderStatus[] = [
  OrderStatus.CONFIRMED,
  OrderStatus.AWAITING_STOCK,
  OrderStatus.AWAITING_PARCEL,
  OrderStatus.PACKING,
  OrderStatus.READY_TO_SHIP,
  OrderStatus.POSTPONED,
  OrderStatus.ON_HOLD,
]

function orderHandedToCourier(o: {
  status?: OrderStatus
  shipmentSyncedAt?: Date | null
  trackingNumber?: string | null
}): boolean {
  if (o.shipmentSyncedAt) return true
  if (o.status && HANDED_STATUSES.has(o.status)) return true
  if (o.status === OrderStatus.READY_TO_SHIP && o.trackingNumber) return true
  return false
}

export type DeactivatePreview = {
  needsReplacement: boolean
  isDefault: boolean
  ruleCount: number
  boutiqueCount: number
  pendingOrderCount: number
  replacements: Array<{ id: string; name: string; carrierKey: string }>
}

type AccountRow = { id: string; name: string; carrierKey: string; settingsJson: Prisma.JsonValue | null }

/**
 * Which carrier each parcel goes to, decided BEFORE the label is printed (the label shows the carrier's name):
 * assigned when the order is confirmed (rule by gouvernorat, store default, workspace default), editable per order
 * and in bulk. Changing it after printing invalidates the printed label (label version + 1).
 */
@Injectable()
export class OrderCarrierService implements OnModuleInit {
  private readonly logger = new Logger(OrderCarrierService.name)
  /** Audit rows are hash-chained: written one at a time. */
  private auditChain: Promise<unknown> = Promise.resolve()

  constructor(
    private readonly prisma: PrismaService,
    private readonly accounts: CarrierAccountsService,
    private readonly registry: CarrierRegistry,
    @Optional() private readonly intigo?: IntigoService,
    @Optional() private readonly changeHooks?: OrderChangeHooks,
    @Optional() private readonly activity?: ActivityLogService,
  ) {}

  onModuleInit() {
    this.changeHooks?.register('carrier.autoAssign', async (change) => {
      if (change.toStatus !== OrderStatus.CONFIRMED) return
      await this.ensureAssigned(change.tenantId, [change.orderId]).catch((err) =>
        this.logger.warn(`auto assign ${change.orderId}: ${err instanceof Error ? err.message : String(err)}`),
      )
    })
  }

  flushAudit() {
    return this.auditChain
  }

  /** Carriers whose own label (with their tracking barcode) must exist before printing. */
  labelFirst(account: { carrierKey: string; settingsJson: Prisma.JsonValue | null }): boolean {
    const s = (account.settingsJson && typeof account.settingsJson === 'object' ? account.settingsJson : {}) as Record<
      string,
      unknown
    >
    // Intigo always prints their bordereau (create-at-print); never After Lead ALM.
    if (account.carrierKey === 'intigo') return true
    // The sandbox carrier can behave like Intigo (tests only).
    return account.carrierKey === MOCK_CARRIER_KEY && s.labelFirst === true
  }

  private ref(a: AccountRow): OrderCarrierRef {
    return {
      id: a.id,
      name: a.name,
      carrierKey: a.carrierKey,
      labelFirst: this.labelFirst(a),
      requireDelegation: carrierRequiresDelegation(a.settingsJson),
    }
  }

  /**
   * Active carriers an order can be assigned to / a parcel sent to (connected, or sandbox / in-house).
   * One findMany — no region-coverage fan-out (scan UI does not need coveredGovernorates here).
   * Not cached: e2e and settings create accounts mid-session; change() must see them immediately.
   */
  async choices(tenantId: string): Promise<CarrierChoice[]> {
    const [rows, allowMock] = await Promise.all([
      this.prisma.carrierAccount.findMany({
        where: { tenantId, active: true },
        select: {
          id: true,
          name: true,
          carrierKey: true,
          settingsJson: true,
          credentialsEnc: true,
          isDefault: true,
        },
        orderBy: [{ isDefault: 'desc' }, { name: 'asc' }],
      }),
      isMockCarrierTenant(this.prisma, tenantId),
    ])
    return rows
      .filter((r) => (allowMock || r.carrierKey !== MOCK_CARRIER_KEY) && isUsableCarrierAccount(r))
      .map((r) => {
        const caps = this.registry.get(r.carrierKey)?.capabilities ?? {
          labels: { provided: false, printedByCarrier: false },
        }
        return {
          id: r.id,
          name: r.name,
          carrierKey: r.carrierKey,
          labelFirst: this.labelFirst(r),
          requireDelegation: carrierRequiresDelegation(r.settingsJson),
          isDefault: r.isDefault,
          labelRequired: carrierLabelRequired(r.carrierKey, r.settingsJson, caps),
          testMode: r.carrierKey === MOCK_CARRIER_KEY,
          coveredGovernorates: null,
        }
      })
  }

  /**
   * The carrier of each order: the one assigned, else what the rules / defaults would pick right now (not persisted
   * here: reading never writes). Null = no carrier at all (« Choisir un transporteur »).
   *
   * Batch path: 1–3 queries total (accounts + rules + settings), then in-memory match — never N× resolveForOrder.
   */
  async resolveMany(
    tenantId: string,
    orders: OrderForCarrier[],
    opts: { create?: boolean } = {},
  ): Promise<Map<string, OrderCarrierRef | null>> {
    const out = new Map<string, OrderCarrierRef | null>()
    if (!orders.length) return out
    const needInfer = true
    const boutiqueIds = [
      ...new Set(orders.map((o) => o.boutiqueId).filter((id): id is string => Boolean(id))),
    ]
    // One SQL for accounts + rules + defaults (was 3–4 Prisma finds).
    const [row] = await this.prisma.$queryRaw<
      Array<{
        rows: Array<{
          id: string
          name: string
          carrierKey: string
          settingsJson: Prisma.JsonValue | null
          credentialsEnc: string | null
          warehouseId: string | null
          isDefault: boolean
          createdAt: string | Date
          active: boolean
        }>
        rules: Array<{
          governorate: string | null
          delegation: string | null
          warehouseId: string | null
          boutiqueId: string | null
          targetNone: boolean
          carrierAccountId: string | null
        }>
        defaultCarrierAccountId: string | null
        boutiqueDefaults: Array<{ id: string; defaultCarrierAccountId: string | null }>
      }>
    >`
      SELECT
        COALESCE((
          SELECT json_agg(json_build_object(
            'id', c.id, 'name', c.name, 'carrierKey', c."carrierKey",
            'settingsJson', c."settingsJson", 'credentialsEnc', c."credentialsEnc",
            'warehouseId', c."warehouseId", 'isDefault', c."isDefault",
            'createdAt', c."createdAt", 'active', c.active
          ) ORDER BY c."isDefault" DESC, c."createdAt" ASC)
          FROM "CarrierAccount" c WHERE c."tenantId" = ${tenantId}
        ), '[]'::json) AS rows,
        COALESCE((
          SELECT json_agg(json_build_object(
            'governorate', r.governorate, 'delegation', r.delegation,
            'warehouseId', r."warehouseId", 'boutiqueId', r."boutiqueId",
            'targetNone', r."targetNone", 'carrierAccountId', r."carrierAccountId"
          ) ORDER BY r.priority ASC, r."createdAt" ASC)
          FROM "CarrierAssignmentRule" r WHERE r."tenantId" = ${tenantId} AND r.active = true
        ), '[]'::json) AS rules,
        (SELECT s."defaultCarrierAccountId" FROM "TenantShippingSettings" s WHERE s."tenantId" = ${tenantId}) AS "defaultCarrierAccountId",
        COALESCE((
          SELECT json_agg(json_build_object('id', b.id, 'defaultCarrierAccountId', b."defaultCarrierAccountId"))
          FROM "Boutique" b WHERE b."tenantId" = ${tenantId}
            AND b.id = ANY(${boutiqueIds.length ? boutiqueIds : ['__none__']}::text[])
        ), '[]'::json) AS "boutiqueDefaults"
    `
    const rows = (row?.rows ?? []).map((r) => ({
      ...r,
      credentialsEnc: r.credentialsEnc ?? '',
      createdAt: r.createdAt instanceof Date ? r.createdAt : new Date(r.createdAt),
    }))
    const rules = needInfer ? (row?.rules ?? []) : []
    const boutiqueDefaults = needInfer ? (row?.boutiqueDefaults ?? []) : []
    const byId = new Map(rows.map((r) => [r.id, r]))
    const boutiqueDefault = new Map(
      boutiqueDefaults.map((b) => [b.id, b.defaultCarrierAccountId]),
    )
    const activeRows = rows.filter((r) => r.active)
    const usableFallback = activeRows.find((r) => isUsableCarrierAccount(r)) ?? null
    const tenantDefaultRaw = row?.defaultCarrierAccountId ? byId.get(row.defaultCarrierAccountId) : null
    const tenantDefault = tenantDefaultRaw?.active ? tenantDefaultRaw : null
    const internal = activeRows.find((r) => r.carrierKey === 'internal') ?? null

    const inferKey = (o: OrderForCarrier) =>
      [o.warehouseId ?? '', o.shippingGov ?? '', o.shippingCity ?? '', o.boutiqueId ?? ''].join('|')
    const inferred = new Map<string, OrderCarrierRef | null>()

    for (const o of orders) {
      const assigned = o.assignedCarrierAccountId ? byId.get(o.assignedCarrierAccountId) : undefined
      if (assigned && (assigned.active || orderHandedToCourier(o))) {
        out.set(o.id, this.ref(assigned))
        continue
      }
      const key = inferKey(o)
      if (!inferred.has(key)) {
        inferred.set(
          key,
          this.inferCarrierRef(o, {
            byId,
            rules,
            boutiqueDefault,
            tenantDefault: tenantDefault ?? null,
            usableFallback,
            internal,
          }),
        )
      }
      out.set(o.id, inferred.get(key) ?? null)
    }
    void opts
    return out
  }

  private inferCarrierRef(
    o: OrderForCarrier,
    ctx: {
      byId: Map<string, AccountRow & { warehouseId: string | null; isDefault: boolean; createdAt: Date; active: boolean }>
      rules: Array<{
        governorate: string | null
        delegation: string | null
        warehouseId: string | null
        boutiqueId: string | null
        targetNone: boolean
        carrierAccountId: string | null
      }>
      boutiqueDefault: Map<string, string | null>
          tenantDefault: (AccountRow & { warehouseId: string | null; isDefault: boolean; createdAt: Date; active: boolean }) | null
          usableFallback: (AccountRow & { warehouseId: string | null; isDefault: boolean; createdAt: Date; active: boolean }) | null
          internal: (AccountRow & { warehouseId: string | null; isDefault: boolean; createdAt: Date; active: boolean }) | null
        },
  ): OrderCarrierRef | null {
    const orderGov =
      mapTnGovernorate(o.shippingGov) ??
      ((o.shippingGov ?? '').trim().toLowerCase() || null)
    const orderCity = (o.shippingCity ?? '').trim().toLowerCase()
    for (const rule of ctx.rules) {
      if (rule.governorate) {
        const ruleGov = mapTnGovernorate(rule.governorate) ?? rule.governorate.trim().toLowerCase()
        if (!orderGov || String(ruleGov).toLowerCase() !== String(orderGov).toLowerCase()) continue
      }
      if (rule.delegation) {
        if (!orderCity || rule.delegation.trim().toLowerCase() !== orderCity) continue
      }
      if (rule.warehouseId && rule.warehouseId !== o.warehouseId) continue
      if (rule.boutiqueId && rule.boutiqueId !== o.boutiqueId) continue
      if (rule.targetNone) {
        return ctx.internal ? this.ref(ctx.internal) : null
      }
      if (rule.carrierAccountId) {
        const acc = ctx.byId.get(rule.carrierAccountId)
        if (acc?.active) return this.ref(acc)
      }
    }
    if (o.boutiqueId) {
      const defId = ctx.boutiqueDefault.get(o.boutiqueId)
      const def = defId ? ctx.byId.get(defId) : undefined
      if (def?.active) return this.ref(def)
    }
    if (o.warehouseId) {
      const byWh = [...ctx.byId.values()].find((a) => a.active && a.warehouseId === o.warehouseId)
      if (byWh) return this.ref(byWh)
    }
    if (ctx.tenantDefault?.active) return this.ref(ctx.tenantDefault)
    if (ctx.usableFallback) return this.ref(ctx.usableFallback)
    return null
  }

  /** Persists the carrier of the orders that have none yet (on confirmation, at print, at scan). */
  async ensureAssigned(tenantId: string, orderIds: string[]): Promise<Map<string, OrderCarrierRef | null>> {
    const orders = await this.prisma.order.findMany({
      where: { tenantId, id: { in: [...new Set(orderIds)] } },
      select: {
        id: true,
        assignedCarrierAccountId: true,
        warehouseId: true,
        shippingGov: true,
        shippingCity: true,
        boutiqueId: true,
        status: true,
        shipmentSyncedAt: true,
        trackingNumber: true,
      },
    })
    // Persist the resolved livreur. No silent fallback: null means « aucun livreur ».
    const resolved = await this.resolveMany(tenantId, orders)
    for (const o of orders) {
      const ref = resolved.get(o.id)
      const handed = orderHandedToCourier(o)
      if (handed) continue
      if (ref && o.assignedCarrierAccountId !== ref.id) {
        await this.prisma.order.updateMany({
          where: { id: o.id, tenantId, assignedCarrierAccountId: o.assignedCarrierAccountId },
          data: { assignedCarrierAccountId: ref.id },
        })
      } else if (!ref && o.assignedCarrierAccountId) {
        await this.prisma.order.updateMany({
          where: { id: o.id, tenantId, assignedCarrierAccountId: o.assignedCarrierAccountId },
          data: { assignedCarrierAccountId: null },
        })
      }
    }
    return resolved
  }

  /**
   * Changes the livreur of orders that have not left yet (« Attente colis », « À étiqueter »…). A printed label becomes stale (version + 1); a parcel
   * already created at the old carrier for its label is cancelled there first. Never touches an order that is
   * being sent or was sent.
   */
  async change(
    tenantId: string,
    actorUserId: string,
    orderIds: string[],
    carrierAccountId: string,
  ): Promise<{ changed: string[]; reprint: string[]; skipped: Array<{ orderId: string; reason: CarrierChangeSkip }> }> {
    const choices = await this.choices(tenantId)
    const target = choices.find((c) => c.id === carrierAccountId)
    if (!target) throw new BadRequestException(apiMessage('shipping.carrierInvalid'))
    const ids = [...new Set(orderIds)]
    const orders = await this.prisma.order.findMany({
      where: { tenantId, id: { in: ids } },
      select: {
        id: true,
        status: true,
        cancelled: true,
        externalNumber: true,
        trackingNumber: true,
        carrierRef: true,
        carrier: true,
        carrierAccountId: true,
        shipmentSyncedAt: true,
        labelPrintedAt: true,
        labelPrecreatedAt: true,
        assignedCarrierAccountId: true,
        warehouseId: true,
        shippingGov: true,
        shippingCity: true,
        boutiqueId: true,
        carrierAccount: { select: { id: true, name: true, carrierKey: true, credentialsEnc: true } },
      },
    })
    const current = await this.resolveMany(tenantId, orders)
    const inSend = new Set(
      (
        await this.prisma.shipmentScanBatchItem.findMany({
          where: {
            orderId: { in: ids },
            status: ShipmentScanItemStatus.SENDING,
            batch: { tenantId },
          },
          select: { orderId: true },
        })
      ).map((r) => r.orderId),
    )
    const changed: string[] = []
    const reprint: string[] = []
    const skipped: Array<{ orderId: string; reason: CarrierChangeSkip }> = []
    const found = new Set(orders.map((o) => o.id))
    for (const id of ids) if (!found.has(id)) skipped.push({ orderId: id, reason: 'not_found' })

    for (const o of orders) {
      if (o.cancelled || !CHANGEABLE_STATUSES.has(o.status)) {
        skipped.push({ orderId: o.id, reason: 'stage' })
        continue
      }
      const zone = mapTnGovernorate(o.shippingGov) ?? mapTnGovernorate(o.shippingCity)
      if (target.coveredGovernorates && zone && !target.coveredGovernorates.includes(zone)) {
        skipped.push({ orderId: o.id, reason: 'not_covered' })
        continue
      }
      if (inSend.has(o.id)) {
        skipped.push({ orderId: o.id, reason: 'in_send' })
        continue
      }
      // Sent to the carrier (« Prêt à expédier » with a tracking number): the livreur is fixed until the send is cancelled.
      if (o.status === OrderStatus.READY_TO_SHIP && o.trackingNumber) {
        skipped.push({ orderId: o.id, reason: 'sent' })
        continue
      }
      const atCarrier = Boolean(o.shipmentSyncedAt && o.trackingNumber && o.carrier && o.carrier !== CARRIER_NONE)
      if (atCarrier && !o.labelPrecreatedAt) {
        skipped.push({ orderId: o.id, reason: 'sent' })
        continue
      }
      const from = current.get(o.id) ?? null
      if (from?.id === target.id && o.assignedCarrierAccountId === target.id) continue

      const data: Prisma.OrderUpdateManyMutationInput & { assignedCarrierAccountId: string } = {
        assignedCarrierAccountId: target.id,
      }
      if (atCarrier && o.labelPrecreatedAt && o.carrierAccount) {
        // The label of this order is the old carrier's own: cancel the parcel there first.
        try {
          await assertCarrierCallAllowed(this.prisma, tenantId, o.carrierAccount.carrierKey)
          const adapter = this.registry.require(o.carrierAccount.carrierKey)
          await adapter.cancelShipment(o.trackingNumber!, {
            account: {
              id: o.carrierAccount.id,
              carrierKey: o.carrierAccount.carrierKey,
              name: o.carrierAccount.name,
              credentials: this.accounts.decryptCredentials(o.carrierAccount.credentialsEnc),
            },
          })
        } catch (err) {
          this.logger.warn(`change carrier ${o.id}: cancel failed: ${err instanceof Error ? err.message : String(err)}`)
          skipped.push({ orderId: o.id, reason: 'cancel_failed' })
          continue
        }
      }
      // Always clear previous tracking / carrierRef / label so the new carrier creates its own parcel
      // (covers provisional AL… with carrier=none that previously slipped through).
      const hadTracking = Boolean(o.trackingNumber || o.carrierRef || o.shipmentSyncedAt || o.labelPrintedAt)
      if (hadTracking || from?.id !== target.id) {
        Object.assign(data, {
          trackingNumber: null,
          carrierRef: null,
          carrier: null,
          carrierAccountId: null,
          shipmentSyncedAt: null,
          shipmentLastError: null,
          labelUrl: null,
          labelPdf: null,
          labelPrecreatedAt: null,
          pickupDate: null,
          carrierStatusRaw: null,
        })
      }
      if (o.labelPrintedAt && from?.id !== target.id) {
        data.labelVersion = { increment: 1 }
        reprint.push(o.id)
      }
      await this.prisma.order.updateMany({ where: { id: o.id, tenantId }, data })
      changed.push(o.id)
      this.audit({
        tenantId,
        userId: actorUserId,
        orderId: o.id,
        ref: o.externalNumber?.trim() || o.trackingNumber?.trim() || o.id.slice(0, 10),
        params: { from: from?.name ?? '—', to: target.name },
        metadata: {
          fromCarrierAccountId: from?.id ?? null,
          toCarrierAccountId: target.id,
          labelStale: reprint.includes(o.id),
          clearedTracking: hadTracking,
        },
      })
    }
    return { changed, reprint, skipped }
  }

  async deactivatePreview(tenantId: string, id: string): Promise<DeactivatePreview> {
    const account = await this.prisma.carrierAccount.findFirst({ where: { id, tenantId } })
    if (!account) throw new NotFoundException(apiMessage('shipping.accountNotFound'))
    const [settings, ruleCount, boutiqueCount, pendingOrderCount, others] = await Promise.all([
      this.prisma.tenantShippingSettings.findUnique({
        where: { tenantId },
        select: { defaultCarrierAccountId: true },
      }),
      this.prisma.carrierAssignmentRule.count({
        where: { tenantId, active: true, OR: [{ carrierAccountId: id }, { targetNone: account.carrierKey === 'internal' }] },
      }),
      this.prisma.boutique.count({ where: { tenantId, defaultCarrierAccountId: id } }),
      this.prisma.order.count({
        where: {
          tenantId,
          cancelled: false,
          assignedCarrierAccountId: id,
          shipmentSyncedAt: null,
          status: { in: UNSHIPPED_STATUSES },
        },
      }),
      this.choices(tenantId),
    ])
    const isDefault = account.isDefault || settings?.defaultCarrierAccountId === id
    return {
      needsReplacement: isDefault || ruleCount > 0 || boutiqueCount > 0 || pendingOrderCount > 0,
      isDefault,
      ruleCount,
      boutiqueCount,
      pendingOrderCount,
      replacements: others.filter((c) => c.id !== id).map((c) => ({ id: c.id, name: c.name, carrierKey: c.carrierKey })),
    }
  }

  /**
   * « Désactiver » a livreur. Default / rules require a replacement (or « aucun »). Handed parcels keep this carrier;
   * confirmed unshipped orders are reassigned by the rules or left with no livreur.
   */
  async deactivate(
    tenantId: string,
    id: string,
    role: MembershipRole,
    actorUserId: string,
    body: { replacementAccountId?: string | null },
  ): Promise<{ ok: true; reassigned: number; blocked: number }> {
    if (role !== MembershipRole.OWNER && role !== MembershipRole.TENANT_ADMIN) {
      throw new ForbiddenException(apiMessage('shipping.adminOnly'))
    }
    const account = await this.prisma.carrierAccount.findFirst({ where: { id, tenantId } })
    if (!account) throw new NotFoundException(apiMessage('shipping.accountNotFound'))
    if (!account.active) return { ok: true, reassigned: 0, blocked: 0 }

    const preview = await this.deactivatePreview(tenantId, id)
    const hasReplacementField = Object.prototype.hasOwnProperty.call(body, 'replacementAccountId')
    if (preview.needsReplacement && !hasReplacementField) {
      throw new ConflictException({
        ...apiMessage('shipping.carrierReplacementRequired'),
        ...preview,
      })
    }

    let replacementId: string | null = null
    if (hasReplacementField && body.replacementAccountId) {
      const replacement = preview.replacements.find((c) => c.id === body.replacementAccountId)
      if (!replacement) throw new BadRequestException(apiMessage('shipping.carrierInvalid'))
      replacementId = replacement.id
    } else if (preview.needsReplacement && body.replacementAccountId === null) {
      replacementId = null
    }

    if (preview.isDefault) {
      if (replacementId) await this.accounts.setDefault(tenantId, replacementId)
      else await this.accounts.clearDefault(tenantId)
    } else if (replacementId && preview.needsReplacement) {
      // Rules / boutique defaults move to the replacement even when this livreur was not the workspace default.
    }

    if (replacementId) {
      await this.prisma.carrierAssignmentRule.updateMany({
        where: { tenantId, carrierAccountId: id },
        data: { carrierAccountId: replacementId, targetNone: false },
      })
      if (account.carrierKey === 'internal') {
        await this.prisma.carrierAssignmentRule.updateMany({
          where: { tenantId, targetNone: true },
          data: { carrierAccountId: replacementId, targetNone: false },
        })
      }
      await this.prisma.boutique.updateMany({
        where: { tenantId, defaultCarrierAccountId: id },
        data: { defaultCarrierAccountId: replacementId },
      })
    } else if (preview.needsReplacement) {
      await this.prisma.boutique.updateMany({
        where: { tenantId, defaultCarrierAccountId: id },
        data: { defaultCarrierAccountId: null },
      })
    }

    await this.prisma.carrierAccount.update({
      where: { id },
      data: { active: false, isDefault: false },
    })

    const pending = await this.prisma.order.findMany({
      where: {
        tenantId,
        cancelled: false,
        assignedCarrierAccountId: id,
        shipmentSyncedAt: null,
        status: { in: UNSHIPPED_STATUSES },
      },
      select: { id: true, trackingNumber: true, status: true, shipmentSyncedAt: true },
    })
    const toReassign = pending.filter((o) => !orderHandedToCourier(o)).map((o) => o.id)
    if (toReassign.length) {
      await this.prisma.order.updateMany({
        where: { tenantId, id: { in: toReassign } },
        data: { assignedCarrierAccountId: null },
      })
    }
    const resolved = toReassign.length ? await this.ensureAssigned(tenantId, toReassign) : new Map()
    const reassigned = [...resolved.values()].filter(Boolean).length
    const blocked = toReassign.length - reassigned

    this.accounts.recordAccountActivity({
      tenantId,
      actorUserId,
      account,
      kind: 'deactivated',
      extra: { replacementAccountId: replacementId, reassigned, blocked, pending: toReassign.length },
    })
    return { ok: true, reassigned, blocked }
  }

  /**
   * Orders still on « Mes propres livreurs » while an Intigo account is active.
   * These were assigned before Intigo was connected; new labels should come from Intigo.
   */
  async ownCouriersBeforeIntigo(tenantId: string): Promise<{
    count: number
    orderIds: string[]
    intigoAccountId: string | null
  }> {
    const intigo = await this.prisma.carrierAccount.findFirst({
      where: { tenantId, carrierKey: 'intigo', active: true },
      select: { id: true },
      orderBy: [{ isDefault: 'desc' }, { name: 'asc' }],
    })
    if (!intigo) return { count: 0, orderIds: [], intigoAccountId: null }
    const own = await this.prisma.carrierAccount.findMany({
      where: { tenantId, carrierKey: 'internal' },
      select: { id: true },
    })
    if (!own.length) return { count: 0, orderIds: [], intigoAccountId: intigo.id }
    const orders = await this.prisma.order.findMany({
      where: {
        tenantId,
        cancelled: false,
        status: { in: [...CHANGEABLE_STATUSES] },
        assignedCarrierAccountId: { in: own.map((a) => a.id) },
      },
      select: { id: true },
      orderBy: { createdAt: 'asc' },
      take: 2000,
    })
    return { count: orders.length, orderIds: orders.map((o) => o.id), intigoAccountId: intigo.id }
  }

  /** Owner / admin: move every listed own-courier order onto the active Intigo account. */
  async passOwnCouriersToIntigo(tenantId: string, actorUserId: string) {
    const pending = await this.ownCouriersBeforeIntigo(tenantId)
    if (!pending.intigoAccountId) throw new BadRequestException(apiMessage('shipping.noIntigoAccount'))
    if (!pending.orderIds.length) return { changed: [], reprint: [], skipped: [], count: 0 }
    const result = await this.change(tenantId, actorUserId, pending.orderIds, pending.intigoAccountId)
    return { ...result, count: result.changed.length }
  }

  private audit(args: {
    tenantId: string
    userId: string
    orderId: string
    ref: string
    params: Record<string, string>
    metadata: Record<string, unknown>
  }) {
    const activity = this.activity
    if (!activity) return
    this.auditChain = this.auditChain
      .then(() =>
        activity.record({
          tenantId: args.tenantId,
          actorUserId: args.userId === 'system' ? null : args.userId,
          action: 'shipping.carrier',
          entityType: 'Order',
          entityId: args.orderId,
          entityRef: args.ref,
          summaryKey: 'activity.action.shipping.carrier.changed',
          summaryParams: { ref: args.ref, ...args.params },
          description: `carrier changed ${args.ref}`,
          source: AuditSource.WEB,
          metadata: { module: 'shipping', kind: 'carrier.changed', ...args.metadata } as Prisma.InputJsonValue,
        }),
      )
      .catch((err) => this.logger.warn(`carrier audit: ${err instanceof Error ? err.message : String(err)}`))
  }
}
