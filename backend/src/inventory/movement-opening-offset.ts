import type { Prisma } from '@prisma/client'

/**
 * Synthetic ADJUST seed from balanceAfter reconcile — starts the running-balance
 * chain only. Invisible in Mouvements UI, summaries, exports, analytics, and
 * every business inventoryMovement aggregate.
 */
export const BALANCE_AFTER_OPENING_OFFSET_REASON = 'BALANCE_AFTER_OPENING_OFFSET'

/**
 * Prisma `where` fragment — AND into list/count/groupBy/aggregate queries.
 * Must keep null reasonCode rows: `NOT: { reasonCode: X }` drops NULLs in SQL
 * (NULL = X is unknown). Mirror of `IS DISTINCT FROM` in SQL helper.
 */
export function excludeOpeningOffsetMovementsWhere(): Prisma.InventoryMovementWhereInput {
  return {
    OR: [
      { reasonCode: null },
      { reasonCode: { not: BALANCE_AFTER_OPENING_OFFSET_REASON } },
    ],
  }
}

/** SQL predicate for raw queries (`alias."reasonCode"`). */
export function excludeOpeningOffsetMovementsSql(alias = 'm'): string {
  return `(${alias}."reasonCode" IS DISTINCT FROM '${BALANCE_AFTER_OPENING_OFFSET_REASON}')`
}
