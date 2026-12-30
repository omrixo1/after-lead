import { BadRequestException, Inject, Injectable, Logger, OnModuleDestroy, Optional, forwardRef } from '@nestjs/common'
import { Cron, CronExpression } from '@nestjs/schedule'
import { OrderStatus } from '@prisma/client'

import { apiMessage } from '../common/api-text'
import { isProductionRuntime, parseJobsTenantAllowlist } from '../common/background-jobs'
import { withJobSlot } from '../common/job-concurrency'
import { jobTenantIdFilter, jobTenantIds } from '../common/jobs-scope'
import { runScheduledJob } from '../common/run-job'
import { OrdersEventsService } from '../orders/orders-events.service'
import { NOT_SCHEDULE_HELD } from '../orders/scheduled-delivery'
import { PrismaService } from '../prisma/prisma.service'
import { assertCarrierCallAllowed } from './carrier-guard'
import { isAfterLeadTracking } from './carrier-tracking'
import { hasIntigoNid } from './intigo-ready'
import { IntigoService } from './intigo/intigo.service'
import { OrderCarrierService } from './order-carrier.service'
import { isTransientError } from './shipment-prepare-queue.service'
import { ShipmentService } from './shipment.service'

const KICK_DELAY_MS = 50
const CREATE_CHUNK = 20
const MAX_ATTEMPTS = 3
const RETRY_BASE_MS = 5_000
const RETRY_LIMIT = 200

type PendingCreate = {
  tenantId: string
  orderId: string
  attempts: number
  nextAt: number
}

/**
 * Retries Intigo parcel create after a user transmitted the order.
 * Confirm and print never enqueue. Idempotent by cid (see IntigoService.createParcelsForOrders).
 * Print only downloads the bordereau.
 */
@Injectable()
export class IntigoCreateQueueService implements OnModuleDestroy {
  private readonly logger = new Logger(IntigoCreateQueueService.name)
  private readonly pending = new Map<string, PendingCreate>()
  private readonly kickTenants = new Set<string>()
  private kickTimer: ReturnType<typeof setTimeout> | null = null
  private busy = false

  constructor(
    private readonly prisma: PrismaService,
    private readonly intigo: IntigoService,
    private readonly orderCarriers: OrderCarrierService,
    @Inject(forwardRef(() => ShipmentService))
    private readonly shipments: ShipmentService,
    @Optional() private readonly ordersEvents?: OrdersEventsService,
  ) {}

  onModuleDestroy() {
    if (this.kickTimer) clearTimeout(this.kickTimer)
  }

  /** User « Réessayer »: clear the last error and create again (cid lookup first). */
  async retry(tenantId: string, orderId: string) {
    if (!(await this.localCreateAllowed(tenantId))) {
      throw new BadRequestException('Envoi transporteur réel bloqué hors production (espace non autorisé)')
    }
    await this.prisma.order.updateMany({
      where: { id: orderId, tenantId },
      data: { shipmentLastError: null },
    })
    this.pending.delete(orderId)
    await this.enqueueIfReady(tenantId, [orderId], { force: true })
    this.kickSoon(tenantId)
    return { ok: true as const }
  }

  async enqueueIfReady(tenantId: string, orderIds: string[], opts?: { force?: boolean }) {
    const ids = [...new Set(orderIds.filter(Boolean))]
    if (!ids.length) return
    const ready = await this.readyOrderIds(tenantId, ids, opts?.force === true)
    for (const orderId of ready) {
      if (!this.pending.has(orderId)) {
        this.pending.set(orderId, { tenantId, orderId, attempts: 0, nextAt: Date.now() })
      }
    }
    if (ready.length) this.kickSoon(tenantId)
  }

  /**
   * Kick soon after enqueue. Runs even when DISABLE_BACKGROUND_JOBS (local Mac):
   * the process that accepted the work must drain it. Outside production the kick
   * drains only tenants that enqueued here.
   */
  kickSoon(tenantId?: string) {
    if (tenantId) this.kickTenants.add(tenantId)
    if (this.kickTimer) return
    this.kickTimer = setTimeout(() => {
      this.kickTimer = null
      if (this.busy) {
        this.kickSoon()
        return
      }
      const tenantIds = isProductionRuntime() && !process.env.JEST_WORKER_ID ? null : [...this.kickTenants]
      this.kickTenants.clear()
      void withJobSlot('shipping.intigo.create.kick', () => this.drain(tenantIds)).catch((err) =>
        this.logger.warn(`intigo create kick: ${err instanceof Error ? err.message : String(err)}`),
      )
    }, KICK_DELAY_MS)
    this.kickTimer.unref?.()
  }

  @Cron(CronExpression.EVERY_30_SECONDS)
  async drainCron() {
    await runScheduledJob('shipping.intigo.create', async () => {
      const tenantIds = await jobTenantIds(this.prisma)
      if (tenantIds && !tenantIds.length) return
      await this.enqueueTransientRetries(tenantIds)
      await this.drain(tenantIds)
    })
  }

  /** Test helper: drain this tenant now. */
  async drain(tenantIds: string[] | null = null): Promise<number> {
    if (tenantIds && !tenantIds.length) return 0
    if (this.busy) return 0
    this.busy = true
    let processed = 0
    try {
      const now = Date.now()
      const due = [...this.pending.values()].filter(
        (row) => row.nextAt <= now && (tenantIds == null || tenantIds.includes(row.tenantId)),
      )
      const byTenant = new Map<string, PendingCreate[]>()
      for (const row of due.slice(0, CREATE_CHUNK)) {
        const list = byTenant.get(row.tenantId) ?? []
        list.push(row)
        byTenant.set(row.tenantId, list)
      }
      for (const [tenantId, rows] of byTenant) {
        processed += await this.createTenant(tenantId, rows)
      }
    } finally {
      this.busy = false
    }
    return processed
  }

  /**
   * After a restart the in-memory queue is empty. Re-queue only transmitted orders
   * whose last Intigo error is transient (timeout, 502, …).
   */
  async enqueueTransientRetries(tenantIds: string[] | null) {
    const rows = await this.prisma.order.findMany({
      where: {
        cancelled: false,
        ...NOT_SCHEDULE_HELD,
        ...jobTenantIdFilter(tenantIds),
        shipmentLastError: { not: null },
        OR: [
          { releasedToWarehouseAt: { not: null } },
          { status: { in: [OrderStatus.PACKING, OrderStatus.READY_TO_SHIP] } },
        ],
        AND: [
          { OR: [{ carrier: 'intigo' }, { assignedCarrierAccountId: { not: null } }] },
          { OR: [{ trackingNumber: null }, { trackingNumber: { startsWith: 'AL' } }] },
        ],
      },
      select: { id: true, tenantId: true, shipmentLastError: true },
      take: RETRY_LIMIT,
      orderBy: { updatedAt: 'asc' },
    })
    const byTenant = new Map<string, string[]>()
    for (const row of rows) {
      if (!row.shipmentLastError || !isTransientError(row.shipmentLastError)) continue
      const list = byTenant.get(row.tenantId) ?? []
      list.push(row.id)
      byTenant.set(row.tenantId, list)
    }
    for (const [tenantId, ids] of byTenant) {
      await this.enqueueIfReady(tenantId, ids)
    }
  }

  private async readyOrderIds(tenantId: string, orderIds: string[], force: boolean): Promise<string[]> {
    const [settings, orders] = await Promise.all([
      this.prisma.tenantInventorySettings.findUnique({
        where: { tenantId },
        select: { reservationMode: true },
      }),
      this.prisma.order.findMany({
        where: { tenantId, id: { in: orderIds }, cancelled: false, ...NOT_SCHEDULE_HELD },
        select: {
          id: true,
          status: true,
          trackingNumber: true,
          carrier: true,
          shipmentLastError: true,
          assignedCarrierAccountId: true,
          warehouseId: true,
          shippingGov: true,
          shippingCity: true,
          boutiqueId: true,
          releasedToWarehouseAt: true,
        },
      }),
    ])
    const parcelOnly = settings?.reservationMode === 'PARCEL_ONLY'
    const eligible = orders.filter((o) => {
      if (hasIntigoNid(o.trackingNumber) && o.carrier === 'intigo') return false
      if (!force && o.shipmentLastError && !isTransientError(o.shipmentLastError)) return false
      const transmitted =
        Boolean(o.releasedToWarehouseAt) ||
        o.status === OrderStatus.PACKING ||
        o.status === OrderStatus.READY_TO_SHIP
      if (!transmitted) return false
      if (parcelOnly) {
        return (
          o.status === OrderStatus.CONFIRMED ||
          o.status === OrderStatus.PACKING ||
          o.status === OrderStatus.READY_TO_SHIP
        )
      }
      return o.status === OrderStatus.PACKING || o.status === OrderStatus.READY_TO_SHIP
    })
    if (!eligible.length) return []
    await this.orderCarriers.ensureAssigned(
      tenantId,
      eligible.map((o) => o.id),
    )
    const refs = await this.orderCarriers.resolveMany(tenantId, eligible)
    return eligible.filter((o) => refs.get(o.id)?.carrierKey === 'intigo').map((o) => o.id)
  }

  /**
   * Local API talks to the prod DB. Never create (or write a guard error) for a
   * real client tenant from this machine — only vea / wms-demo-test.
   */
  private async localCreateAllowed(tenantId: string): Promise<boolean> {
    if (process.env.JEST_WORKER_ID || isProductionRuntime()) return true
    const slugs = parseJobsTenantAllowlist(process.env.JOBS_TENANT_ALLOWLIST)
    const row = await this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { slug: true } })
    return slugs.includes((row?.slug ?? '').toLowerCase())
  }

  private async createTenant(tenantId: string, rows: PendingCreate[]): Promise<number> {
    if (!(await this.localCreateAllowed(tenantId))) {
      for (const row of rows) this.pending.delete(row.orderId)
      return 0
    }
    const ids = rows.map((r) => r.orderId)
    const orders = await this.prisma.order.findMany({
      where: { tenantId, id: { in: ids } },
    })
    const refs = await this.orderCarriers.resolveMany(tenantId, orders)
    const byAccount = new Map<string, typeof orders>()
    for (const order of orders) {
      const pending = this.pending.get(order.id)
      if (!pending) continue
      if (order.cancelled || order.status === OrderStatus.CANCELLED) {
        this.pending.delete(order.id)
        continue
      }
      if (hasIntigoNid(order.trackingNumber) && order.carrier === 'intigo') {
        this.pending.delete(order.id)
        continue
      }
      const ref = refs.get(order.id)
      if (!ref || ref.carrierKey !== 'intigo') {
        this.pending.delete(order.id)
        continue
      }
      const list = byAccount.get(ref.id) ?? []
      list.push(order)
      byAccount.set(ref.id, list)
    }

    let processed = 0
    for (const [accountId, group] of byAccount) {
      const account = await this.prisma.carrierAccount.findFirst({
        where: { id: accountId, tenantId, carrierKey: 'intigo' },
      })
      if (!account) {
        for (const order of group) this.failFinal(order.id, tenantId, apiMessage('shipping.carrierInvalid').message)
        continue
      }
      try {
        await assertCarrierCallAllowed(this.prisma, tenantId, 'intigo')
      } catch (err) {
        const reason = err instanceof Error ? err.message : String(err)
        for (const order of group) this.failFinal(order.id, tenantId, reason)
        continue
      }
      const outcomes = await this.intigo.createParcelsForOrders({ account, orders: group })
      for (const order of group) {
        processed += 1
        const pending = this.pending.get(order.id)
        if (!pending) continue
        pending.attempts += 1
        const outcome = outcomes.get(order.id)
        if (!outcome) {
          this.retryOrFail(pending, apiMessage('shipping.intigoIncompleteResponse').message)
          continue
        }
        if (outcome.ok && isAfterLeadTracking(outcome.trackingNumber)) {
          await this.intigo.persistCreateOutcome(order.id, account.id, {
            ok: false,
            error: apiMessage('shipping.apiCarrierNeedsNid').message,
          })
          this.failFinal(order.id, tenantId, apiMessage('shipping.apiCarrierNeedsNid').message)
          continue
        }
        if (outcome.ok) {
          await this.intigo.persistCreateOutcome(order.id, account.id, outcome)
          await this.prisma.order.updateMany({
            where: { id: order.id, tenantId },
            data: { labelPrecreatedAt: new Date() },
          })
          this.pending.delete(order.id)
          this.ordersEvents?.notifyUpdated(tenantId, order.id, { status: order.status })
          const fresh = await this.prisma.order.findFirst({
            where: { id: order.id, tenantId },
            select: { cancelled: true, status: true },
          })
          if (fresh?.cancelled || fresh?.status === OrderStatus.CANCELLED) {
            await this.shipments.cancelAtCarrier(tenantId, order.id).catch((err) =>
              this.logger.warn(`intigo cancel after create ${order.id}: ${err instanceof Error ? err.message : err}`),
            )
          }
          continue
        }
        if (isTransientError(outcome.error) && pending.attempts < MAX_ATTEMPTS) {
          pending.nextAt = Date.now() + RETRY_BASE_MS * Math.pow(2, Math.max(0, pending.attempts - 1))
          this.kickSoon(tenantId)
          continue
        }
        await this.intigo.persistCreateOutcome(order.id, account.id, outcome)
        this.failFinal(order.id, tenantId, outcome.error)
      }
    }
    return processed
  }

  private retryOrFail(pending: PendingCreate, reason: string) {
    if (isTransientError(reason) && pending.attempts < MAX_ATTEMPTS) {
      pending.nextAt = Date.now() + RETRY_BASE_MS * Math.pow(2, Math.max(0, pending.attempts - 1))
      this.kickSoon(pending.tenantId)
      return
    }
    void this.prisma.order
      .updateMany({
        where: { id: pending.orderId, tenantId: pending.tenantId },
        data: { shipmentLastError: reason.slice(0, 500), shipmentSyncedAt: null, labelPrecreatedAt: null },
      })
      .then(() => this.ordersEvents?.notifyUpdated(pending.tenantId, pending.orderId))
    this.pending.delete(pending.orderId)
  }

  private failFinal(orderId: string, tenantId: string, reason: string) {
    this.pending.delete(orderId)
    void this.prisma.order
      .updateMany({
        where: { id: orderId, tenantId },
        data: { shipmentLastError: reason.slice(0, 500) },
      })
      .then(() => this.ordersEvents?.notifyUpdated(tenantId, orderId))
  }
}
