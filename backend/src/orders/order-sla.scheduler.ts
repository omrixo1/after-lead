import { Injectable, Logger } from '@nestjs/common'
import { Cron } from '@nestjs/schedule'
import { OrderStatus } from '@prisma/client'

import { lifecycleStatus } from '../apps/core/lifecycle'
import { runScheduledJob } from '../common/run-job'
import { PrismaService } from '../prisma/prisma.service'
import { appendOrderEvents, productIdsFromLines } from './order-domain-events'
import type { StoredOrderLine } from '../inventory/inventory.types'

@Injectable()
export class OrderSlaScheduler {
  private readonly logger = new Logger(OrderSlaScheduler.name)

  constructor(private readonly prisma: PrismaService) {}

  @Cron('0 * * * * *')
  async tick() {
    await runScheduledJob('order.sla', async () => {
      await this.emitBreaches().catch((err) => {
        this.logger.warn(`sla: ${err instanceof Error ? err.message : String(err)}`)
      })
    })
  }

  async emitBreaches(limit = 100): Promise<number> {
    const open = await this.prisma.orderStatusHistory.findMany({
      where: { exitedAt: null },
      orderBy: { enteredAt: 'asc' },
      take: limit,
      include: {
        order: {
          select: {
            tenantId: true,
            stageId: true,
            status: true,
            total: true,
            shippingGov: true,
            source: true,
            connectionId: true,
            lines: true,
          },
        },
      },
    })
    let emitted = 0
    const now = Date.now()
    const candidates = open.filter((row) => {
      if (row.order.status !== row.toStatus) return false
      const slaHours = lifecycleStatus(row.toStatus)?.slaHours
      if (slaHours == null) return false
      return now - row.enteredAt.getTime() >= slaHours * 3_600_000
    })
    if (!candidates.length) return 0

    // One query instead of N+1 findFirst per open history row.
    const priors = await this.prisma.orderEvent.findMany({
      where: {
        type: 'order.sla_breached',
        orderId: { in: [...new Set(candidates.map((c) => c.orderId))] },
      },
      select: { orderId: true, payload: true },
      take: 5_000,
    })
    const priorHistoryIds = new Set<string>()
    for (const p of priors) {
      const historyId =
        p.payload && typeof p.payload === 'object' && !Array.isArray(p.payload)
          ? (p.payload as { historyId?: unknown }).historyId
          : undefined
      if (typeof historyId === 'string') priorHistoryIds.add(historyId)
    }

    for (const row of candidates) {
      if (priorHistoryIds.has(row.id)) continue
      const slaHours = lifecycleStatus(row.toStatus)?.slaHours
      if (slaHours == null) continue
      const lines = (Array.isArray(row.order.lines) ? row.order.lines : []) as StoredOrderLine[]
      await appendOrderEvents(this.prisma, [
        {
          type: 'order.sla_breached',
          tenantId: row.order.tenantId,
          orderId: row.orderId,
          fromStatus: row.toStatus,
          toStatus: row.toStatus,
          fromStageId: row.order.stageId,
          toStageId: row.order.stageId,
          actor: { kind: 'system', userId: null },
          source: 'sla',
          snapshot: {
            amount: row.order.total?.toString() ?? null,
            governorate: row.order.shippingGov,
            sourceStore: row.order.connectionId ?? row.order.source,
            productIds: productIdsFromLines(lines),
          },
          extra: { historyId: row.id, slaHours, status: row.toStatus as OrderStatus },
        },
      ])
      emitted += 1
    }
    return emitted
  }
}
