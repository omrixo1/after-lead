import { Prisma } from '@prisma/client'

/** KPI bar: all created orders, shop only, or imported leads. */
export type KpiOrderSource = 'all' | 'shop' | 'leads'

const UNPROCESSED_LEAD_STATUSES = ['PENDING', 'POSTPONED', 'UNREACHABLE'] as const

export function parseKpiOrderSource(raw?: string | null): KpiOrderSource {
  if (raw === 'shop' || raw === 'leads') return raw
  return 'all'
}

function col(alias: string, name: string): Prisma.Sql {
  return alias ? Prisma.raw(`"${alias}"."${name}"`) : Prisma.raw(`"${name}"`)
}

/**
 * Unconfirmed imported lead: still 0 TND until the agent confirms it.
 * Cancelled unconfirmed leads stay at 0 as well.
 */
export function isUnconfirmedLead(row: {
  isLead?: boolean | null
  confirmedAt?: Date | string | null
}): boolean {
  return row.isLead === true && row.confirmedAt == null
}

/**
 * Lead still waiting for a confirmation decision. Counts in Commandes and live
 * pending, but not in rates, amounts, conversion, products or customers.
 */
export function isUnprocessedLead(row: {
  isLead?: boolean | null
  confirmedAt?: Date | string | null
  status?: string | null
}): boolean {
  return (
    isUnconfirmedLead(row) &&
    (UNPROCESSED_LEAD_STATUSES as readonly string[]).includes(String(row.status ?? ''))
  )
}

/** Amount that enters revenue / panier / analytics sums. */
export function kpiOrderAmount(row: {
  isLead?: boolean | null
  confirmedAt?: Date | string | null
  total?: Prisma.Decimal | number | null
  isFree?: boolean | null
}): number {
  if (row.isFree) return 0
  if (isUnconfirmedLead(row)) return 0
  return row.total == null ? 0 : Number(row.total)
}

/** SQL: this row is an unprocessed imported lead. */
export function unprocessedLeadPredSql(alias = 'o'): Prisma.Sql {
  const statusList = Prisma.raw(`(${UNPROCESSED_LEAD_STATUSES.map((s) => `'${s}'`).join(', ')})`)
  return Prisma.sql`(${col(alias, 'isLead')} = true AND ${col(alias, 'confirmedAt')} IS NULL AND ${col(alias, 'status')} IN ${statusList})`
}

/** SQL fragment: drop unprocessed leads from a metric that must not move yet. */
export function processedOrderSql(alias = 'o'): Prisma.Sql {
  return Prisma.sql`AND NOT ${unprocessedLeadPredSql(alias)}`
}

/** SQL amount: unconfirmed leads contribute 0 TND. */
export function kpiAmountSql(alias = 'o'): Prisma.Sql {
  return Prisma.sql`CASE WHEN ${col(alias, 'isLead')} = true AND ${col(alias, 'confirmedAt')} IS NULL THEN 0 ELSE ${col(alias, 'total')} END`
}

/** SQL fragment for Source = shop | leads. `all` is empty. */
export function orderSourceSql(source: KpiOrderSource | null | undefined, alias = 'o'): Prisma.Sql {
  if (source === 'shop') return Prisma.sql`AND ${col(alias, 'isLead')} = false`
  if (source === 'leads') return Prisma.sql`AND ${col(alias, 'isLead')} = true`
  return Prisma.empty
}

export function orderSourceWhere(source: KpiOrderSource | null | undefined): Prisma.OrderWhereInput {
  if (source === 'shop') return { isLead: false }
  if (source === 'leads') return { isLead: true }
  return {}
}

export function unprocessedLeadWhere(): Prisma.OrderWhereInput {
  return {
    NOT: {
      isLead: true,
      confirmedAt: null,
      status: { in: [...UNPROCESSED_LEAD_STATUSES] },
    },
  }
}

/**
 * @deprecated Unconfirmed leads now count in Commandes. Kept for call sites that
 * still need the old membership predicate (stock / points stay on confirmation).
 */
export function unconfirmedLeadSql(alias = 'o'): Prisma.Sql {
  return Prisma.sql`NOT (${col(alias, 'isLead')} = true AND ${col(alias, 'confirmedAt')} IS NULL)`
}

/** PENDING never reserves stock; an imported lead stays PENDING until confirmed. */
export function leadReservesStock(status: string): boolean {
  return status !== 'PENDING' && status !== 'POSTPONED' && status !== 'UNREACHABLE'
}

export function leadConfirmBlockReason(order: {
  lines?: unknown
  shippingGov?: string | null
  shippingCity?: string | null
}): 'empty' | 'zone' | null {
  const lines = Array.isArray(order.lines) ? order.lines : []
  if (lines.length === 0) return 'empty'
  if (!(order.shippingGov ?? '').trim() || !(order.shippingCity ?? '').trim()) return 'zone'
  return null
}

export const LEAD_QUEUE_PRIORITY = {
  before: 1000,
  mixed: 0,
  after: -1000,
} as const

export type LeadQueuePriority = keyof typeof LEAD_QUEUE_PRIORITY
