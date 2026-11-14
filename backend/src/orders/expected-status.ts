import { BadRequestException, ConflictException } from '@nestjs/common'
import { OrderStatus, type PrismaClient } from '@prisma/client'
import { apiMessage } from '../common/api-text'

/** orderId → status the user saw when they launched the action. */
export type ExpectedStatusMap = Record<string, OrderStatus>

export type SkippedOrder = {
  orderId: string
  externalNumber: string | null
  reason: 'STATUS_CHANGED'
  expectedStatus: OrderStatus
  /** `null`: the order no longer exists in this workspace. */
  currentStatus: OrderStatus | null
}

const STATUSES = new Set<string>(Object.values(OrderStatus))

function asStatus(raw: unknown, field: string): OrderStatus {
  if (typeof raw !== 'string' || !STATUSES.has(raw)) {
    throw new BadRequestException(apiMessage('common.invalid', { field }))
  }
  return raw as OrderStatus
}

/** `undefined`/`null` → no guard (older clients, ids resolved server-side). */
export function parseExpectedStatus(raw: unknown): OrderStatus | null {
  if (raw === undefined || raw === null || raw === '') return null
  return asStatus(raw, 'expectedStatus')
}

export function parseExpectedStatusMap(raw: unknown): ExpectedStatusMap | null {
  if (raw === undefined || raw === null) return null
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    throw new BadRequestException(apiMessage('common.invalid', { field: 'expectedStatus' }))
  }
  const out: ExpectedStatusMap = {}
  for (const [orderId, status] of Object.entries(raw as Record<string, unknown>)) {
    out[orderId] = asStatus(status, 'expectedStatus')
  }
  return out
}

type OrderStatusReader = Pick<PrismaClient, 'order'>

/**
 * Splits `ids` into orders still in the status the user saw and orders that moved
 * meanwhile. Ids absent from `expected` are not guarded.
 */
export async function partitionByExpectedStatus(
  prisma: OrderStatusReader,
  tenantId: string,
  ids: string[],
  expected: ExpectedStatusMap | null,
): Promise<{ eligible: string[]; skipped: SkippedOrder[] }> {
  if (!expected) return { eligible: ids, skipped: [] }
  const guarded = ids.filter((id) => expected[id] !== undefined)
  if (guarded.length === 0) return { eligible: ids, skipped: [] }
  const rows = await prisma.order.findMany({
    where: { tenantId, id: { in: guarded } },
    select: { id: true, status: true, externalNumber: true },
  })
  const byId = new Map(rows.map((row) => [row.id, row]))
  const eligible: string[] = []
  const skipped: SkippedOrder[] = []
  for (const id of ids) {
    const want = expected[id]
    if (want === undefined) {
      eligible.push(id)
      continue
    }
    const row = byId.get(id)
    if (row && row.status === want) {
      eligible.push(id)
      continue
    }
    skipped.push({
      orderId: id,
      externalNumber: row?.externalNumber ?? null,
      reason: 'STATUS_CHANGED',
      expectedStatus: want,
      currentStatus: row?.status ?? null,
    })
  }
  return { eligible, skipped }
}

/** Single-order actions: 409 `STATUS_CHANGED` when the order moved since the user saw it. */
export async function assertExpectedStatus(
  prisma: OrderStatusReader,
  tenantId: string,
  orderId: string,
  expected: OrderStatus | null,
): Promise<void> {
  if (!expected) return
  const { skipped } = await partitionByExpectedStatus(prisma, tenantId, [orderId], {
    [orderId]: expected,
  })
  if (skipped.length) throw statusChangedConflict(skipped)
}

export function statusChangedConflict(skipped: SkippedOrder[]): ConflictException {
  return new ConflictException({
    code: 'STATUS_CHANGED',
    ...apiMessage('orders.statusChanged'),
    skipped,
  })
}
