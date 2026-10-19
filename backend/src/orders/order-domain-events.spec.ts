import { OrderStatus } from '@prisma/client'

import { eventsForTransition, metricKeysForEvent } from './order-domain-events'
import { payloadRecord } from './order-domain-events'
import { runConsumers } from './order-outbox.service'

describe('order domain events', () => {
  it('emits the status event, the specific event and the stock event together', () => {
    const drafts = eventsForTransition({
      tenantId: 't1',
      orderId: 'o1',
      fromStatus: OrderStatus.PENDING,
      toStatus: OrderStatus.CONFIRMED,
      fromStageId: 's1',
      toStageId: 's2',
      source: 'queue',
      actorUserId: 'u1',
      stockEffect: 'RESERVE',
      snapshot: { amount: '42', governorate: 'Tunis', sourceStore: 'manual', productIds: ['v1'] },
    })
    expect(drafts.map((d) => d.type)).toEqual([
      'order.status_changed',
      'order.confirmed',
      'order.stock_reserved',
      'order.stage_changed',
    ])
    expect(drafts[0]?.actor).toEqual({ kind: 'user', userId: 'u1' })
  })

  it('counts confirmed and delivered only on status_changed', () => {
    expect(metricKeysForEvent('order.status_changed', OrderStatus.CONFIRMED)).toEqual([
      'events',
      'confirmed',
    ])
    expect(metricKeysForEvent('order.status_changed', OrderStatus.PAID)).toEqual([
      'events',
      'delivered',
    ])
    expect(metricKeysForEvent('order.sla_breached', OrderStatus.PENDING)).toEqual([
      'events',
      'sla_breached',
    ])
  })

  it('runs each consumer once', async () => {
    const seen = new Set<string>()
    const receipts: Array<{ eventId: string; consumer: string }> = []
    const metrics: string[] = []
    const live: string[] = []
    const db = {
      orderEventReceipt: {
        findUnique: async ({ where }: { where: { eventId_consumer: { consumer: string } } }) =>
          seen.has(where.eventId_consumer.consumer) ? { id: 'r' } : null,
        create: async ({ data }: { data: { eventId: string; consumer: string } }) => {
          seen.add(data.consumer)
          receipts.push(data)
        },
      },
      $executeRaw: async (_q: TemplateStringsArray, ...values: unknown[]) => {
        metrics.push(String(values[2]))
        return 1
      },
    }
    const event = {
      id: 'e1',
      type: 'order.status_changed',
      payload: { toStatus: 'CONFIRMED', skipLive: false },
      attempts: 1,
      tenantId: 't1',
      orderId: 'o1',
    }
    const sse = { notifyUpdated: (_t: string, id: string) => live.push(id) }
    await runConsumers(db as never, sse, event)
    await runConsumers(db as never, sse, event)
    expect(live).toEqual(['o1'])
    expect(metrics).toEqual(['events', 'confirmed'])
    expect(receipts.map((r) => r.consumer).sort()).toEqual(['analytics', 'sse'])
    expect(payloadRecord(null)).toEqual({})
  })
})
