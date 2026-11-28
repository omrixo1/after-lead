import { randomUUID } from 'crypto'

import type { OrderStatus, Prisma } from '@prisma/client'

import { lifecycleStatus } from '../apps/core/lifecycle'
import type { StoredOrderLine } from '../inventory/inventory.types'
import type { StockEffect, TransitionSource } from './order-transition.types'

export const ORDER_EVENT_VERSION = 1

export function payloadRecord(payload: unknown): Record<string, unknown> {
  return payload && typeof payload === 'object' && !Array.isArray(payload)
    ? (payload as Record<string, unknown>)
    : {}
}

const STATUS_EVENT: Partial<Record<OrderStatus, string>> = {
  CONFIRMED: 'order.confirmed',
  POSTPONED: 'order.postponed',
  UNREACHABLE: 'order.unreachable',
  CANCELLED: 'order.cancelled',
  AWAITING_STOCK: 'order.stock_awaiting',
  PACKING: 'order.sent_to_preparation',
  AT_FULFILLMENT: 'order.sent_to_fulfillment',
  READY_TO_SHIP: 'order.packed',
  SHIPPED: 'order.shipped',
  OUT_FOR_DELIVERY: 'order.out_for_delivery',
  DELIVERY_FAILED: 'order.delivery_failed',
  DELIVERED: 'order.delivered',
  PAID: 'order.paid',
  RETURNED: 'order.returned',
  ON_HOLD: 'order.on_hold',
  PARTIALLY_DELIVERED: 'order.partially_delivered',
  LOST: 'order.lost',
  STORE_PICKUP: 'order.store_pickup',
  RETURN_REQUESTED: 'order.return_requested',
  EXCHANGE_REQUESTED: 'order.exchange_requested',
  RETURN_QC: 'order.return_qc',
}

export type OrderEventActorKind = 'user' | 'system' | 'integration'

export type OrderEventSnapshot = {
  amount: string | null
  governorate: string | null
  sourceStore: string | null
  productIds: string[]
}

export type OrderEventDraft = {
  type: string
  tenantId: string
  orderId: string
  fromStatus: OrderStatus | null
  toStatus: OrderStatus | null
  fromStageId: string | null
  toStageId: string | null
  actor: { kind: OrderEventActorKind; userId: string | null }
  source: string
  snapshot: OrderEventSnapshot
  extra?: Record<string, unknown>
}

type EventWriter = {
  orderEvent: {
    create: (args: { data: Prisma.OrderEventUncheckedCreateInput }) => Promise<unknown>
  }
}

export function actorForSource(source: TransitionSource): OrderEventActorKind {
  if (source === 'system' || source === 'undo') return 'system'
  if (
    source === 'webhook' ||
    source === 'scan' ||
    source === 'courier' ||
    source === 'shipping' ||
    source === 'wms'
  ) {
    return 'integration'
  }
  return 'user'
}

export function productIdsFromLines(lines: StoredOrderLine[]): string[] {
  const ids: string[] = []
  for (const line of lines) {
    const id = line.variantId || line.sku
    if (id && !ids.includes(id)) ids.push(id)
  }
  return ids
}

export function eventsForTransition(input: {
  tenantId: string
  orderId: string
  fromStatus: OrderStatus
  toStatus: OrderStatus
  fromStageId: string | null
  toStageId: string | null
  source: TransitionSource
  actorUserId?: string | null
  stockEffect: StockEffect
  snapshot: OrderEventSnapshot
}): OrderEventDraft[] {
  const actor = { kind: actorForSource(input.source), userId: input.actorUserId ?? null }
  const base = {
    tenantId: input.tenantId,
    orderId: input.orderId,
    fromStatus: input.fromStatus,
    toStatus: input.toStatus,
    fromStageId: input.fromStageId,
    toStageId: input.toStageId,
    actor,
    source: input.source,
    snapshot: input.snapshot,
  }
  const types = ['order.status_changed']
  const specific = STATUS_EVENT[input.toStatus]
  if (specific) types.push(specific)
  if (input.stockEffect === 'RESERVE') types.push('order.stock_reserved')
  if (input.toStageId && input.toStageId !== input.fromStageId) types.push('order.stage_changed')
  return types.map((type) => ({ ...base, type }))
}

export function metricKeysForEvent(type: string, toStatus: OrderStatus | null): string[] {
  const keys = ['events']
  if (type === 'order.sla_breached') keys.push('sla_breached')
  if (type === 'order.status_changed' && toStatus) {
    for (const metric of lifecycleStatus(toStatus)?.metrics ?? []) keys.push(metric)
  }
  return keys
}

function eventRow(draft: OrderEventDraft, occurredAt: string): Prisma.OrderEventUncheckedCreateInput {
  const eventId = randomUUID()
  return {
    id: eventId,
    tenantId: draft.tenantId,
    orderId: draft.orderId,
    type: draft.type,
    version: ORDER_EVENT_VERSION,
    payload: {
      eventId,
      type: draft.type,
      version: ORDER_EVENT_VERSION,
      occurredAt,
      tenantId: draft.tenantId,
      orderId: draft.orderId,
      fromStatus: draft.fromStatus,
      toStatus: draft.toStatus,
      fromStageId: draft.fromStageId,
      toStageId: draft.toStageId,
      actor: draft.actor,
      source: draft.source,
      snapshot: draft.snapshot,
      ...(draft.extra ?? {}),
    },
  }
}

/** Rows for a single `orderEvent.createMany` (bulk write: one round trip, safe to batch with other writes). */
export function orderEventRows(drafts: OrderEventDraft[]): Prisma.OrderEventUncheckedCreateInput[] {
  const occurredAt = new Date().toISOString()
  return drafts.map((draft) => eventRow(draft, occurredAt))
}

export async function appendOrderEvents(db: EventWriter, drafts: OrderEventDraft[]): Promise<void> {
  const occurredAt = new Date().toISOString()
  for (const draft of drafts) {
    await db.orderEvent.create({ data: eventRow(draft, occurredAt) })
  }
}
