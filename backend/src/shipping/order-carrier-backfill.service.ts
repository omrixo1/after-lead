import { Injectable, Optional } from '@nestjs/common'
import { OrderStatus } from '@prisma/client'

import { PrismaService } from '../prisma/prisma.service'
import { OrderCarrierService } from './order-carrier.service'

const BATCH = 200
/** Statuses where the livreur is already needed (label, preparation) but may be missing on older orders. */
const BACKFILL_STATUSES = [
  OrderStatus.CONFIRMED,
  OrderStatus.AWAITING_PARCEL,
  OrderStatus.AWAITING_STOCK,
  OrderStatus.PACKING,
  OrderStatus.READY_TO_SHIP,
] as const

/**
 * Orders confirmed before the livreur feature have none. Every confirmed order that has not left yet (« À étiqueter »,
 * « Attente colis »…) without a livreur gets the one its workspace rules / default resolve to; a workspace with no
 * livreur at all gets « Mes propres livreurs » (created as its default). NEVER runs by itself: it is driven by the one-time script
 * `scripts/backfill-order-carriers.ts` (dry run by default), and is idempotent (an assigned order is never touched).
 */
@Injectable()
export class OrderCarrierBackfillService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly orderCarriers?: OrderCarrierService,
  ) {}

  private where(tenantId: string) {
    return {
      tenantId,
      cancelled: false,
      assignedCarrierAccountId: null,
      status: { in: [...BACKFILL_STATUSES] },
    }
  }

  /** Workspaces that have at least one order waiting without a livreur (read-only). */
  async tenantsToFix(): Promise<string[]> {
    const rows = await this.prisma.order.findMany({
      where: {
        cancelled: false,
        assignedCarrierAccountId: null,
        status: { in: [...BACKFILL_STATUSES] },
      },
      distinct: ['tenantId'],
      select: { tenantId: true },
    })
    return rows.map((r) => r.tenantId)
  }

  /** Kept for the older call sites: same as {@link tenantsToFix}. */
  async tenantsWithCarrier(): Promise<string[]> {
    return this.tenantsToFix()
  }

  /** What the backfill WOULD do for a workspace: order count per livreur name (unresolved = « Mes propres livreurs » would be created). Writes nothing. */
  async plan(tenantId: string): Promise<{ eligible: number; byCarrier: Record<string, number>; unresolved: number }> {
    const out = { eligible: 0, byCarrier: {} as Record<string, number>, unresolved: 0 }
    if (!this.orderCarriers) return out
    let cursor: string | undefined
    for (;;) {
      const rows = await this.prisma.order.findMany({
        where: this.where(tenantId),
        orderBy: { id: 'asc' },
        take: BATCH,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
        select: { id: true, assignedCarrierAccountId: true, warehouseId: true, shippingGov: true, shippingCity: true, boutiqueId: true },
      })
      if (!rows.length) break
      cursor = rows[rows.length - 1]!.id
      out.eligible += rows.length
      const refs = await this.orderCarriers.resolveMany(tenantId, rows)
      for (const row of rows) {
        const ref = refs.get(row.id)
        if (!ref) out.unresolved += 1
        else out.byCarrier[ref.name] = (out.byCarrier[ref.name] ?? 0) + 1
      }
      if (rows.length < BATCH) break
    }
    return out
  }

  /** Assigns the resolved carrier to every eligible order of a workspace. Returns how many orders got one. */
  async backfillTenant(tenantId: string): Promise<number> {
    if (!this.orderCarriers) return 0
    let total = 0
    for (;;) {
      // Re-read each round: assigned orders drop out of the filter, so no cursor is needed (and re-runs are no-ops).
      const rows = await this.prisma.order.findMany({
        where: this.where(tenantId),
        orderBy: { id: 'asc' },
        take: BATCH,
        select: { id: true },
      })
      if (!rows.length) break
      const refs = await this.orderCarriers.ensureAssigned(tenantId, rows.map((r) => r.id))
      const assigned = [...refs.values()].filter(Boolean).length
      total += assigned
      // Orders no carrier resolves for stay unassigned: stop instead of looping on them.
      if (rows.length < BATCH || assigned === 0) break
    }
    return total
  }
}
