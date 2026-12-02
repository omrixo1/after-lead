import { Injectable, Logger } from '@nestjs/common'
import { Cron } from '@nestjs/schedule'
import { Prisma } from '@prisma/client'
import { randomUUID } from 'crypto'

import { jobTenantIds, jobTenantIdSql } from '../common/jobs-scope'
import { runScheduledJob } from '../common/run-job'
import { PrismaService } from '../prisma/prisma.service'
import { metricKeysForEvent, payloadRecord } from './order-domain-events'
import { OrdersEventsService } from './orders-events.service'

const MAX_ATTEMPTS = 5

type ClaimedEvent = {
  id: string
  type: string
  payload: Prisma.JsonValue
  attempts: number
  tenantId: string
  orderId: string
}

type ReceiptDb = {
  orderEventReceipt: {
    findUnique: (args: {
      where: { eventId_consumer: { eventId: string; consumer: string } }
    }) => Promise<{ id: string } | null>
    create: (args: { data: { eventId: string; consumer: string } }) => Promise<unknown>
  }
  $executeRaw: (query: TemplateStringsArray | Prisma.Sql, ...values: unknown[]) => Promise<number>
}

@Injectable()
export class OrderOutboxService {
  private readonly logger = new Logger(OrderOutboxService.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly ordersEvents: OrdersEventsService,
  ) {}

  @Cron('*/30 * * * * *')
  async dispatchTick() {
    await runScheduledJob('order.outbox', async () => {
      // Dev machines: only JOBS_TENANT_ALLOWLIST tenants (see jobs-scope).
      const tenantIds = await jobTenantIds(this.prisma)
      await this.dispatchBatch(25, tenantIds).catch((err) => {
        this.logger.warn(`outbox: ${err instanceof Error ? err.message : String(err)}`)
      })
    })
  }

  async dispatchBatch(limit = 25, tenantIds: string[] | null = null): Promise<number> {
    if (tenantIds && !tenantIds.length) return 0
    const claimed = await this.claim(limit, tenantIds)
    for (const event of claimed) {
      try {
        await runConsumers(this.prisma, this.ordersEvents, event)
        await this.prisma.orderEvent
          .update({
            where: { id: event.id },
            data: { status: 'DONE', processedAt: new Date(), lastError: null, lockedAt: null },
          })
          .catch(() => undefined) // la ligne a pu être purgée entre claim et ack
      } catch (err) {
        const message = (err instanceof Error ? err.message : String(err)).slice(0, 500)
        const dead = event.attempts >= MAX_ATTEMPTS
        await this.prisma.orderEvent
          .update({
            where: { id: event.id },
            data: {
              status: dead ? 'DEAD' : 'PENDING',
              lastError: message,
              availableAt: new Date(Date.now() + event.attempts * 30_000),
              lockedAt: null,
            },
          })
          .catch(() => undefined) // la ligne a pu être purgée entre claim et échec
      }
    }
    return claimed.length
  }

  private async claim(limit: number, tenantIds: string[] | null = null): Promise<ClaimedEvent[]> {
    return this.prisma.$queryRaw<ClaimedEvent[]>(Prisma.sql`
      UPDATE "OrderEvent"
      SET status = 'PROCESSING'::"OrderOutboxStatus",
          attempts = attempts + 1,
          "lockedAt" = NOW()
      WHERE id IN (
        SELECT id FROM "OrderEvent"
        WHERE status = 'PENDING'::"OrderOutboxStatus"
          AND "availableAt" <= NOW()
          ${jobTenantIdSql(tenantIds, '"tenantId"')}
        ORDER BY "createdAt" ASC
        FOR UPDATE SKIP LOCKED
        LIMIT ${limit}
      )
      RETURNING id, type, payload, attempts, "tenantId", "orderId"
    `)
  }
}

export async function runConsumers(
  db: ReceiptDb,
  ordersEvents: { notifyUpdated: OrdersEventsService['notifyUpdated'] },
  event: ClaimedEvent,
): Promise<void> {
  await consumeOnce(db, event.id, 'sse', async () => {
    const payload = payloadRecord(event.payload)
    if (payload.skipLive === true) return
    const toStatus = typeof payload.toStatus === 'string' ? payload.toStatus : undefined
    const fromStatus = typeof payload.fromStatus === 'string' ? payload.fromStatus : undefined
    ordersEvents.notifyUpdated(event.tenantId, event.orderId, { status: toStatus, fromStatus })
  })
  await consumeOnce(db, event.id, 'analytics', async () => {
    const payload = payloadRecord(event.payload)
    const toStatus = typeof payload.toStatus === 'string' ? payload.toStatus : null
    for (const metric of metricKeysForEvent(event.type, toStatus as never)) {
      await db.$executeRaw`
        INSERT INTO "OrderDailyCounter" ("id", "tenantId", "day", "metric", "value")
        VALUES (${randomUUID()}, ${event.tenantId}, CURRENT_DATE, ${metric}, 1)
        ON CONFLICT ("tenantId", "day", "metric")
        DO UPDATE SET "value" = "OrderDailyCounter"."value" + 1
      `
    }
  })
}

async function consumeOnce(
  db: ReceiptDb,
  eventId: string,
  consumer: string,
  handle: () => Promise<void>,
) {
  const existing = await db.orderEventReceipt.findUnique({
    where: { eventId_consumer: { eventId, consumer } },
  })
  if (existing) return
  await handle()
  try {
    await db.orderEventReceipt.create({ data: { eventId, consumer } })
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') return
    throw err
  }
}
