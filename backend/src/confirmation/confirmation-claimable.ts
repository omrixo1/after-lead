import { OrderStatus, type Prisma } from '@prisma/client'

import { isRecallTask } from '../orders/scheduled-delivery'

/**
 * Shared confirmation-queue claimable predicate.
 *
 * Safety net: POSTPONED with callbackAt NULL is treated as due now (same as PENDING
 * without a future callback), so drawer/list/bulk mistakes cannot trap an order.
 */

/** Bound `$2` compared in UTC (see ConfirmationClaimService.sqlNow). */
export const CLAIM_SQL_NOW = `(($2)::timestamptz AT TIME ZONE 'UTC')`

/** « Rappel avant envoi » task (confirmed + held + recall due). */
export function recallTaskSql(sqlNow = CLAIM_SQL_NOW): string {
  return `(o.status = 'CONFIRMED' AND o."deliveryNotBefore" IS NOT NULL AND o."scheduleReleasedAt" IS NULL AND o."recallBeforeShip" AND o."callbackAt" IS NOT NULL AND o."callbackAt" <= ${sqlNow})`
}

/**
 * Status/callback due clause (PENDING / POSTPONED / recall task).
 * Alias `o`, compares callbackAt to `sqlNow`.
 */
export function claimableStatusDueSql(sqlNow = CLAIM_SQL_NOW): string {
  return `(
          (o.status = 'PENDING' AND (o."callbackAt" IS NULL OR o."callbackAt" <= ${sqlNow}))
          OR (o.status = 'POSTPONED' AND (o."callbackAt" IS NULL OR o."callbackAt" <= ${sqlNow}))
          OR ${recallTaskSql(sqlNow)}
        )`
}

/** Base exclusions shared by claim, badge, Accueil, calendrier. Alias `o` (+ optional Boutique `b`). */
export function claimableBaseExclusionsSql(opts?: { requireBoutiqueJoin?: boolean }): string {
  const boutique =
    opts?.requireBoutiqueJoin === false
      ? `AND NOT EXISTS (
          SELECT 1 FROM "Boutique" bx
          WHERE bx.id = o."boutiqueId"
            AND bx."confirmationBy" = 'PROVIDER'::"FulfillmentConfirmationBy"
        )`
      : `AND COALESCE(b."confirmationBy", 'AFTER_LEAD'::"FulfillmentConfirmationBy") <> 'PROVIDER'::"FulfillmentConfirmationBy"`
  return `
        AND o."unreachableAt" IS NULL
        AND o."needsReviewAt" IS NULL
        AND o.status <> 'UNREACHABLE'::"OrderStatus"
        AND NOT (COALESCE(o.tags, ARRAY[]::text[]) @> ARRAY['confirmation:shipper']::text[])
        AND NOT (COALESCE(o.tags, ARRAY[]::text[]) @> ARRAY['import_cancelled']::text[])
        ${boutique}`
}

/**
 * Phone still inside a no-contact retry window: a busy / no-answer / phone-off /
 * rejected attempt on any order with this number set callbackAt in the future.
 * Guards claim even when a same-phone sibling was missed by the fan-out.
 */
export function noContactPhoneCooldownSql(sqlNow = CLAIM_SQL_NOW): string {
  return `NOT EXISTS (
          SELECT 1
          FROM "ConfirmationAttempt" ca
          INNER JOIN "Order" oa ON oa.id = ca."orderId"
          WHERE ca."tenantId" = o."tenantId"
            AND ca."undoneAt" IS NULL
            AND ca.outcome IN ('busy', 'no_answer', 'phone_off', 'rejected')
            AND ca."callbackAt" IS NOT NULL
            AND ca."callbackAt" > ${sqlNow}
            AND (
              (
                NULLIF(BTRIM(COALESCE(o."phoneNormalized", '')), '') IS NOT NULL
                AND oa."phoneNormalized" = o."phoneNormalized"
              )
              OR (
                LENGTH(RIGHT(regexp_replace(COALESCE(o."phoneNormalized", o."customerPhone", ''), '[^0-9]', '', 'g'), 8)) = 8
                AND RIGHT(regexp_replace(COALESCE(oa."phoneNormalized", oa."customerPhone", ''), '[^0-9]', '', 'g'), 8)
                  = RIGHT(regexp_replace(COALESCE(o."phoneNormalized", o."customerPhone", ''), '[^0-9]', '', 'g'), 8)
              )
            )
        )`
}

/** Full claimable WHERE body (tenant bound as $1, now as $2). Caller adds prefs/locks. */
export function claimableWhereSql(sqlNow = CLAIM_SQL_NOW): string {
  return `
        o."tenantId" = $1
        ${claimableBaseExclusionsSql()}
        AND ${claimableStatusDueSql(sqlNow)}
        AND ${noContactPhoneCooldownSql(sqlNow)}`
}

/** Prisma: PENDING/POSTPONED due now (NULL callback = due). */
export function claimableStatusDueWhere(now = new Date()): Prisma.OrderWhereInput {
  return {
    OR: [
      {
        status: OrderStatus.PENDING,
        OR: [{ callbackAt: null }, { callbackAt: { lte: now } }],
      },
      {
        status: OrderStatus.POSTPONED,
        OR: [{ callbackAt: null }, { callbackAt: { lte: now } }],
      },
      {
        status: OrderStatus.CONFIRMED,
        deliveryNotBefore: { not: null },
        scheduleReleasedAt: null,
        recallBeforeShip: true,
        callbackAt: { lte: now },
      },
    ],
  }
}

/** Prisma base exclusions (no tenant / boutique prefs). */
export function claimableBaseWhere(): Prisma.OrderWhereInput {
  return {
    unreachableAt: null,
    needsReviewAt: null,
    AND: [
      { NOT: { tags: { has: 'confirmation:shipper' } } },
      { NOT: { tags: { has: 'import_cancelled' } } },
    ],
    OR: [{ boutiqueId: null }, { boutique: { confirmationBy: { not: 'PROVIDER' } } }],
  }
}

/** Full Prisma claimable filter for a tenant (COD queue pool). */
export function claimableOrderWhere(
  tenantId: string,
  now = new Date(),
  extra?: Prisma.OrderWhereInput[],
): Prisma.OrderWhereInput {
  return {
    AND: [
      { tenantId },
      { isCod: true },
      claimableBaseWhere(),
      claimableStatusDueWhere(now),
      ...(extra ?? []),
    ],
  }
}

/** Scheduled later: PENDING/POSTPONED with callbackAt strictly in the future. */
export function scheduledLaterWhere(now = new Date()): Prisma.OrderWhereInput {
  return {
    status: { in: [OrderStatus.PENDING, OrderStatus.POSTPONED] },
    callbackAt: { gt: now },
  }
}

/** SQL: scheduled later (alias `o`, now bound as `$2`). */
export function scheduledLaterSql(sqlNow = CLAIM_SQL_NOW): string {
  return `(o.status IN ('PENDING'::"OrderStatus", 'POSTPONED'::"OrderStatus") AND o."callbackAt" IS NOT NULL AND o."callbackAt" > ${sqlNow})`
}

/** SQL: blocked needs-review queue slice (alias `o`). */
export function blockedNeedsReviewSql(): string {
  return `(o."needsReviewAt" IS NOT NULL AND o.status IN ('PENDING'::"OrderStatus", 'POSTPONED'::"OrderStatus"))`
}

/** Blocked from the queue: needs review, or live order lock (caller may add phone locks). */
export function blockedNeedsReviewWhere(): Prisma.OrderWhereInput {
  return { needsReviewAt: { not: null }, status: { in: [OrderStatus.PENDING, OrderStatus.POSTPONED] } }
}

export function isStatusDueNow(
  order: {
    status: string
    callbackAt: Date | null
    needsReviewAt?: Date | null
    deliveryNotBefore?: Date | null
    scheduleReleasedAt?: Date | null
    recallBeforeShip?: boolean
  },
  now = new Date(),
): boolean {
  if (order.needsReviewAt) return false
  if (order.status === OrderStatus.CONFIRMED || order.status === 'CONFIRMED') {
    return isRecallTask(order, now)
  }
  if (order.status === OrderStatus.PENDING || order.status === 'PENDING') {
    return !order.callbackAt || order.callbackAt <= now
  }
  if (order.status === OrderStatus.POSTPONED || order.status === 'POSTPONED') {
    return !order.callbackAt || order.callbackAt <= now
  }
  return false
}

/**
 * Still in the confirmation call stage: an agent may open and edit the order
 * from search even when the callback / retry is in the future.
 * « Due now » only decides what the queue serves automatically.
 */
export function isStillInConfirmationStage(order: { status: string }): boolean {
  return (
    order.status === OrderStatus.PENDING ||
    order.status === 'PENDING' ||
    order.status === OrderStatus.POSTPONED ||
    order.status === 'POSTPONED' ||
    order.status === OrderStatus.UNREACHABLE ||
    order.status === 'UNREACHABLE'
  )
}

/** Confirmed order still held for a « rappel avant envoi » call. */
export function isRecallBeforeShipHeld(order: {
  status: string
  deliveryNotBefore?: Date | null
  scheduleReleasedAt?: Date | null
  recallBeforeShip?: boolean
}): boolean {
  return (
    (order.status === OrderStatus.CONFIRMED || order.status === 'CONFIRMED') &&
    order.deliveryNotBefore != null &&
    order.scheduleReleasedAt == null &&
    order.recallBeforeShip === true
  )
}

/**
 * Keep a live call-screen lock: confirmation-stage orders (any callback time)
 * and recall-before-ship cards the agent is already handling.
 */
export function isCallScreenLockKeepable(order: {
  status: string
  deliveryNotBefore?: Date | null
  scheduleReleasedAt?: Date | null
  recallBeforeShip?: boolean
}): boolean {
  return isStillInConfirmationStage(order) || isRecallBeforeShipHeld(order)
}
