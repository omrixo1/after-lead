import { Injectable, Logger, OnApplicationBootstrap, Optional } from '@nestjs/common'
import { OrderStatus } from '@prisma/client'

import { scopeJobTenants } from '../common/jobs-scope'
import { runScheduledJob } from '../common/run-job'
import { PrismaService } from '../prisma/prisma.service'
import { OrderCarrierService } from './order-carrier.service'

const BATCH = 200

/**
 * One-time (idempotent) backfill: orders confirmed before the carrier feature have no carrier and could not be
 * printed. Every order still waiting for a label (« À étiqueter » / « Attente colis ») without a carrier gets the
 * carrier its workspace rules / default resolve to. Tenants with no active carrier are left alone. Safe to run on
 * every boot: once everything is assigned it does nothing.
 */
@Injectable()
export class OrderCarrierBackfillService implements OnApplicationBootstrap {
  private readonly logger = new Logger(OrderCarrierBackfillService.name)

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly orderCarriers?: OrderCarrierService,
  ) {}

  onApplicationBootstrap() {
    const timer = setTimeout(() => {
      void runScheduledJob('carrier.backfill', async () => {
        await this.run()
      }).catch((err) => this.logger.warn(`carrier backfill: ${err instanceof Error ? err.message : String(err)}`))
    }, 20_000)
    timer.unref?.()
  }

  async run(): Promise<{ tenants: number; assigned: number }> {
    if (!this.orderCarriers) return { tenants: 0, assigned: 0 }
    const withCarrier = await this.prisma.carrierAccount.findMany({
      where: { active: true },
      distinct: ['tenantId'],
      select: { tenantId: true },
    })
    const tenants = await scopeJobTenants(this.prisma, 'carrier.backfill', withCarrier, (t) => t.tenantId)
    let assigned = 0
    for (const { tenantId } of tenants) assigned += await this.backfillTenant(tenantId)
    if (assigned) this.logger.log(`carrier backfill: ${assigned} order(s) assigned across ${tenants.length} workspace(s)`)
    return { tenants: tenants.length, assigned }
  }

  async backfillTenant(tenantId: string): Promise<number> {
    if (!this.orderCarriers) return 0
    let total = 0
    let cursor: string | undefined
    for (;;) {
      const rows = await this.prisma.order.findMany({
        where: {
          tenantId,
          cancelled: false,
          assignedCarrierAccountId: null,
          status: { in: [OrderStatus.CONFIRMED, OrderStatus.AWAITING_PARCEL] },
        },
        orderBy: { id: 'asc' },
        take: BATCH,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
        select: { id: true },
      })
      if (!rows.length) break
      cursor = rows[rows.length - 1]!.id
      const refs = await this.orderCarriers.ensureAssigned(tenantId, rows.map((r) => r.id))
      total += [...refs.values()].filter(Boolean).length
      if (rows.length < BATCH) break
    }
    return total
  }
}
