import { Injectable, Logger } from '@nestjs/common'
import { Cron } from '@nestjs/schedule'
import { OrderStatus } from '@prisma/client'

import { lifecycleStatus } from '../apps/core/lifecycle'
import { PrismaService } from '../prisma/prisma.service'
import { appendOrderEvents, productIdsFromLines } from './order-domain-events'
import type { StoredOrderLine } from '../inventory/inventory.types'

@Injectable()
export class OrderSlaScheduler {
  private readonly logger = new Logger(OrderSlaScheduler.name)

  constructor(private readonly prisma: PrismaService) {}

  @Cron('0 * * * * *')
  async tick() {
    await this.emitBreaches().catch((err) => {
      this.logger.warn(`sla: ${err instanceof Error ? err.message : String(err)}`)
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
    for (const row of open) {
      if (row.order.status !== row.toStatus) continue
      const slaHours = lifecycleStatus(row.toStatus)?.slaHours
      if (slaHours == null) continue
      if (now - row.enteredAt.getTime() < slaHours * 3_600_000) continue
      const prior = await this.prisma.orderEvent.findFirst({
        where: {
          orderId: row.orderId,
          type: 'order.sla_breached',
          payload: { path: ['historyId'], equals: row.id },
        },
        select: { id: true },
      })
      if (prior) continue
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
