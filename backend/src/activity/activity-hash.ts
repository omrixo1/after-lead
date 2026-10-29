import { createHash } from 'crypto'

/** Hash chaîne : sha256(prevHash + canonical JSON of row fields). */
export function computeRowHash(
  prevHash: string,
  row: {
    id: string
    tenantId: string | null
    occurredAt: string
    action: string
    actorType: string
    actorId: string | null
    entityType: string | null
    entityId: string | null
    result: string
  },
): string {
  const canonical = JSON.stringify({
    id: row.id,
    tenantId: row.tenantId,
    occurredAt: row.occurredAt,
    action: row.action,
    actorType: row.actorType,
    actorId: row.actorId,
    entityType: row.entityType,
    entityId: row.entityId,
    result: row.result,
  })
  return createHash('sha256').update(`${prevHash}|${canonical}`, 'utf8').digest('hex')
}

export const GENESIS_HASH = 'genesis'
