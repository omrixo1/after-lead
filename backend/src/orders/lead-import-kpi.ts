import { Prisma } from '@prisma/client'

/**
 * Unconfirmed leads stay out of order KPIs, confirmation rates, stock demand
 * and agent-point aggregates until the agent confirms them.
 */
export function unconfirmedLeadSql(alias = 'o'): Prisma.Sql {
  const a = Prisma.raw(`"${alias}"`)
  return Prisma.sql`NOT (${a}."isLead" = true AND ${a}."confirmedAt" IS NULL)`
}

export function isUnconfirmedLead(row: {
  isLead?: boolean | null
  confirmedAt?: Date | string | null
}): boolean {
  return row.isLead === true && row.confirmedAt == null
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
