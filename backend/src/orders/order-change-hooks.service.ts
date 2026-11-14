import { Injectable, Logger } from '@nestjs/common'
import type { OrderStatus } from '@prisma/client'

export type OrderChange = {
  tenantId: string
  orderId: string
  fromStatus: OrderStatus
  toStatus: OrderStatus
  fromStageId: string | null
  toStageId: string | null
  actorUserId?: string | null
  /** TransitionContext.source of status changes ('shipping' = Envoyer en préparation). */
  source?: string
}

export type OrderChangeListener = (change: OrderChange) => Promise<void>

/**
 * Committed status / stage changes, delivered in the API process that made them.
 * Not the outbox: outbox events are claimed by any process on the same DB,
 * including a local dev API, which must not trigger outbound calls for others.
 */
@Injectable()
export class OrderChangeHooks {
  private readonly logger = new Logger(OrderChangeHooks.name)
  private readonly listeners: Array<{ name: string; listener: OrderChangeListener }> = []

  register(name: string, listener: OrderChangeListener) {
    this.listeners.push({ name, listener })
  }

  emit(change: OrderChange) {
    for (const { name, listener } of this.listeners) {
      void listener(change).catch((err) =>
        this.logger.warn(`${name} ${change.orderId}: ${err instanceof Error ? err.message : String(err)}`),
      )
    }
  }
}
