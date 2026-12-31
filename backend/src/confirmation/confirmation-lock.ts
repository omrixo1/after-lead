import { ConflictException } from '@nestjs/common'
import { ConfirmationLockKind, type Prisma } from '@prisma/client'

import { apiMessage } from '../common/api-text'
import { LOCK_TTL_MS, PREFETCH_TTL_MS } from './confirmation.types'

/** Postgres clock — lock expiry never uses the Node process clock. */
export const LOCK_SQL_NOW = 'NOW()'

export function lockTtlMs(kind: ConfirmationLockKind | string): number {
  return kind === ConfirmationLockKind.PREFETCH || kind === 'PREFETCH' ? PREFETCH_TTL_MS : LOCK_TTL_MS
}

export function lockExpirySql(ttlMs: number): string {
  const ms = Math.max(1, Math.round(ttlMs))
  return `(NOW() + (${ms}::int * INTERVAL '1 millisecond'))`
}

type SqlClient = {
  $queryRawUnsafe: Prisma.TransactionClient['$queryRawUnsafe']
  $executeRawUnsafe: Prisma.TransactionClient['$executeRawUnsafe']
}

export const LOCK_RELEASE_ACTION = 'confirmation.lock_released'

export type LockReleaseRecord = {
  tenantId: string
  orderId: string
  previousAgentUserId: string
  releasedByUserId: string
  releasedByName: string
  source: 'supervisor' | 'agent'
}

export type AtomicLockRow = {
  orderId: string
  agentUserId: string
  sessionId: string
  kind: ConfirmationLockKind
  expiresAt: Date
  phoneNormalized: string | null
}

export type LiveLockRow = AtomicLockRow & {
  tenantId: string
  live: boolean
  holderName: string | null
  holderEmail: string | null
  dbNow: Date
}

export type HeartbeatLockStatus = 'held' | 'renewed' | 'lost' | 'taken'

export type HeartbeatLockResult = {
  orderId: string
  kind: ConfirmationLockKind | string
  status: HeartbeatLockStatus
  takenBy?: string
  takenByName?: string
  takenAt?: string
}

function holderDisplayName(name: string | null | undefined, email: string | null | undefined): string {
  return name?.trim() || email?.split('@')[0] || 'un autre agent'
}

export async function atomicUpsertOrderLock(
  db: SqlClient,
  args: {
    orderId: string
    tenantId: string
    agentUserId: string
    sessionId: string
    kind: ConfirmationLockKind
    phoneNormalized: string | null
    ttlMs: number
  },
): Promise<AtomicLockRow | null> {
  const rows = await db.$queryRawUnsafe<AtomicLockRow[]>(
    `
    INSERT INTO "ConfirmationLock" (
      "orderId", "tenantId", "agentUserId", "sessionId", kind, "phoneNormalized", "expiresAt", "createdAt"
    ) VALUES (
      $1, $2, $3, $4, $5::"ConfirmationLockKind", $6, ${lockExpirySql(args.ttlMs)}, NOW()
    )
    ON CONFLICT ("orderId") DO UPDATE
      SET "tenantId" = EXCLUDED."tenantId",
          "agentUserId" = EXCLUDED."agentUserId",
          "sessionId" = EXCLUDED."sessionId",
          kind = EXCLUDED.kind,
          "phoneNormalized" = EXCLUDED."phoneNormalized",
          "expiresAt" = EXCLUDED."expiresAt"
      WHERE "ConfirmationLock"."agentUserId" = EXCLUDED."agentUserId"
         OR "ConfirmationLock"."expiresAt" < NOW()
    RETURNING "orderId", "agentUserId", "sessionId", kind, "expiresAt", "phoneNormalized"
    `,
    args.orderId,
    args.tenantId,
    args.agentUserId,
    args.sessionId,
    args.kind,
    args.phoneNormalized,
  )
  return rows[0] ?? null
}

export async function atomicUpsertPhoneLock(
  db: SqlClient,
  args: {
    tenantId: string
    phoneNormalized: string
    agentUserId: string
    sessionId: string
    ttlMs: number
  },
): Promise<boolean> {
  if (!args.phoneNormalized) return true
  const rows = await db.$queryRawUnsafe<Array<{ id: string }>>(
    `
    INSERT INTO "ConfirmationPhoneLock" (
      id, "tenantId", "phoneNormalized", "agentUserId", "sessionId", "expiresAt", "createdAt"
    ) VALUES (
      gen_random_uuid()::text, $1, $2, $3, $4, ${lockExpirySql(args.ttlMs)}, NOW()
    )
    ON CONFLICT ("tenantId", "phoneNormalized") DO UPDATE
      SET "agentUserId" = EXCLUDED."agentUserId",
          "sessionId" = EXCLUDED."sessionId",
          "expiresAt" = EXCLUDED."expiresAt"
      WHERE "ConfirmationPhoneLock"."agentUserId" = EXCLUDED."agentUserId"
         OR "ConfirmationPhoneLock"."expiresAt" < NOW()
    RETURNING id
    `,
    args.tenantId,
    args.phoneNormalized,
    args.agentUserId,
    args.sessionId,
  )
  return Boolean(rows[0]?.id)
}

export async function selectLockForUpdate(db: SqlClient, orderId: string): Promise<LiveLockRow | null> {
  const rows = await db.$queryRawUnsafe<LiveLockRow[]>(
    `
    SELECT cl."orderId", cl."tenantId", cl."agentUserId", cl."sessionId", cl.kind,
           cl."expiresAt", cl."phoneNormalized",
           (cl."expiresAt" > NOW()) AS live,
           u."fullName" AS "holderName",
           u.email AS "holderEmail",
           NOW() AS "dbNow"
    FROM "ConfirmationLock" cl
    LEFT JOIN "User" u ON u.id = cl."agentUserId"
    WHERE cl."orderId" = $1
    FOR UPDATE OF cl
    `,
    orderId,
  )
  return rows[0] ?? null
}

export async function readLockHolder(db: SqlClient, orderId: string): Promise<LiveLockRow | null> {
  const rows = await db.$queryRawUnsafe<LiveLockRow[]>(
    `
    SELECT cl."orderId", cl."tenantId", cl."agentUserId", cl."sessionId", cl.kind,
           cl."expiresAt", cl."phoneNormalized",
           (cl."expiresAt" > NOW()) AS live,
           u."fullName" AS "holderName",
           u.email AS "holderEmail",
           NOW() AS "dbNow"
    FROM "ConfirmationLock" cl
    LEFT JOIN "User" u ON u.id = cl."agentUserId"
    WHERE cl."orderId" = $1
    `,
    orderId,
  )
  return rows[0] ?? null
}

export function takenByMessage(row: LiveLockRow | null) {
  const name = holderDisplayName(row?.holderName, row?.holderEmail)
  return apiMessage('confirmation.orderTakenBy', { name })
}

export function releasedByMessage(name: string) {
  return apiMessage('confirmation.orderReleasedBy', { name: name.trim() || 'un superviseur' })
}

export async function recordLockRelease(db: SqlClient, row: LockReleaseRecord) {
  await db.$executeRawUnsafe(
    `
    INSERT INTO "AuditLog" (
      id, "tenantId", action, description, "entityType", "entityId",
      "actorUserId", "actorName", metadata, category, "occurredAt", "createdAt"
    ) VALUES (
      gen_random_uuid()::text, $1, $2, $3, 'Order', $4,
      $5, $6, $7::jsonb, 'confirmation', NOW(), NOW()
    )
    `,
    row.tenantId,
    LOCK_RELEASE_ACTION,
    row.source === 'supervisor' ? 'supervisor_release' : 'agent_release',
    row.orderId,
    row.releasedByUserId,
    row.releasedByName,
    JSON.stringify({
      previousAgentUserId: row.previousAgentUserId,
      source: row.source,
      releasedByName: row.releasedByName,
    }),
  )
}

export async function readLatestAgentLockRelease(
  db: SqlClient,
  tenantId: string,
  agentUserId: string,
): Promise<{
  actorUserId: string | null
  actorName: string | null
  previousAgentUserId: string | null
  source: string | null
  orderId: string | null
} | null> {
  const rows = await db.$queryRawUnsafe<
    Array<{
      actorUserId: string | null
      actorName: string | null
      previousAgentUserId: string | null
      source: string | null
      orderId: string | null
    }>
  >(
    `
    SELECT "actorUserId", "actorName", "entityId" AS "orderId",
           metadata->>'previousAgentUserId' AS "previousAgentUserId",
           metadata->>'source' AS source
    FROM "AuditLog"
    WHERE "tenantId" = $1
      AND action = $2
      AND metadata->>'previousAgentUserId' = $3
      AND "occurredAt" > NOW() - INTERVAL '30 minutes'
    ORDER BY "occurredAt" DESC
    LIMIT 1
    `,
    tenantId,
    LOCK_RELEASE_ACTION,
    agentUserId,
  )
  return rows[0] ?? null
}

async function readLatestLockRelease(
  db: SqlClient,
  tenantId: string,
  orderId: string,
): Promise<{ actorUserId: string | null; actorName: string | null; previousAgentUserId: string | null; source: string | null } | null> {
  const rows = await db.$queryRawUnsafe<
    Array<{
      actorUserId: string | null
      actorName: string | null
      previousAgentUserId: string | null
      source: string | null
    }>
  >(
    `
    SELECT "actorUserId", "actorName",
           metadata->>'previousAgentUserId' AS "previousAgentUserId",
           metadata->>'source' AS source
    FROM "AuditLog"
    WHERE "tenantId" = $1
      AND action = $2
      AND "entityId" = $3
    ORDER BY "occurredAt" DESC
    LIMIT 1
    `,
    tenantId,
    LOCK_RELEASE_ACTION,
    orderId,
  )
  return rows[0] ?? null
}

async function reacquireExpiredOwnLock(
  db: SqlClient,
  args: {
    tenantId: string
    agentUserId: string
    orderId: string
    sessionId: string
    allowSibling?: boolean
  },
  row: LiveLockRow,
): Promise<LiveLockRow | null> {
  const kind =
    row.kind === 'SIBLING' && args.allowSibling
      ? row.kind
      : row.kind === 'CURRENT' || row.kind === 'PREFETCH'
        ? ('CURRENT' as ConfirmationLockKind)
        : null
  if (!kind) return null
  if (row.phoneNormalized) {
    const gotPhone = await atomicUpsertPhoneLock(db, {
      tenantId: args.tenantId,
      phoneNormalized: row.phoneNormalized,
      agentUserId: args.agentUserId,
      sessionId: args.sessionId,
      ttlMs: LOCK_TTL_MS,
    })
    if (!gotPhone) return null
  }
  const upserted = await atomicUpsertOrderLock(db, {
    orderId: args.orderId,
    tenantId: args.tenantId,
    agentUserId: args.agentUserId,
    sessionId: args.sessionId,
    kind,
    phoneNormalized: row.phoneNormalized,
    ttlMs: LOCK_TTL_MS,
  })
  if (!upserted) return null
  return {
    ...upserted,
    tenantId: args.tenantId,
    live: true,
    holderName: null,
    holderEmail: null,
    dbNow: new Date(),
  }
}

/**
 * Live CURRENT (or SIBLING) lock on THIS orderId owned by the caller.
 * Ownership is tenant + agent + live. A stale sessionId is adopted onto the
 * current session in the same UPDATE. Must run inside the same transaction as the write.
 */
export async function assertLiveCurrentLock(
  db: SqlClient,
  args: {
    tenantId: string
    agentUserId: string
    orderId: string
    sessionId?: string
    allowSibling?: boolean
  },
): Promise<LiveLockRow> {
  const adopted = await db.$queryRawUnsafe<LiveLockRow[]>(
    `
    UPDATE "ConfirmationLock" cl
    SET "sessionId" = COALESCE($4, cl."sessionId")
    WHERE cl."orderId" = $1
      AND cl."tenantId" = $2
      AND cl."agentUserId" = $3
      AND cl."expiresAt" > NOW()
      AND (
        cl.kind = 'CURRENT'::"ConfirmationLockKind"
        OR ($5::boolean AND cl.kind = 'SIBLING'::"ConfirmationLockKind")
      )
    RETURNING cl."orderId", cl."tenantId", cl."agentUserId", cl."sessionId", cl.kind,
              cl."expiresAt", cl."phoneNormalized",
              TRUE AS live,
              NULL::text AS "holderName",
              NULL::text AS "holderEmail",
              NOW() AS "dbNow"
    `,
    args.orderId,
    args.tenantId,
    args.agentUserId,
    args.sessionId ?? null,
    args.allowSibling === true,
  )
  if (adopted[0]) {
    if (adopted[0].phoneNormalized && args.sessionId) {
      await db.$executeRawUnsafe(
        `
        UPDATE "ConfirmationPhoneLock"
        SET "sessionId" = $4
        WHERE "tenantId" = $1
          AND "agentUserId" = $2
          AND "phoneNormalized" = $3
          AND "expiresAt" > NOW()
        `,
        args.tenantId,
        args.agentUserId,
        adopted[0].phoneNormalized,
        args.sessionId,
      )
    }
    return adopted[0]
  }
  const row = await selectLockForUpdate(db, args.orderId)
  if (row?.live && row.agentUserId !== args.agentUserId) {
    throw new ConflictException(takenByMessage(row))
  }
  if (
    args.sessionId &&
    row &&
    !row.live &&
    row.tenantId === args.tenantId &&
    row.agentUserId === args.agentUserId
  ) {
    const reacquired = await reacquireExpiredOwnLock(db, { ...args, sessionId: args.sessionId }, row)
    if (reacquired) return reacquired
    const stolen = await readLockHolder(db, args.orderId)
    if (stolen?.live && stolen.agentUserId !== args.agentUserId) {
      throw new ConflictException(takenByMessage(stolen))
    }
  }
  const released = await readLatestLockRelease(db, args.tenantId, args.orderId)
  if (
    released &&
    released.previousAgentUserId === args.agentUserId &&
    released.actorUserId &&
    released.actorUserId !== args.agentUserId
  ) {
    throw new ConflictException(releasedByMessage(released.actorName || ''))
  }
  throw new ConflictException(apiMessage('confirmation.notLockedByYou'))
}

export async function renewOrReacquireLock(
  db: SqlClient,
  args: {
    orderId: string
    tenantId: string
    agentUserId: string
    sessionId: string
    kind: ConfirmationLockKind
    phoneNormalized: string | null
    ttlMs: number
  },
): Promise<HeartbeatLockResult> {
  const before = await readLockHolder(db, args.orderId)
  const upserted = await atomicUpsertOrderLock(db, args)
  if (upserted) {
    const wasLive =
      before &&
      before.agentUserId === args.agentUserId &&
      before.live &&
      before.kind === args.kind
    return {
      orderId: args.orderId,
      kind: args.kind,
      status: wasLive ? 'renewed' : before?.agentUserId === args.agentUserId ? 'held' : 'renewed',
    }
  }
  const after = await readLockHolder(db, args.orderId)
  if (after && after.live && after.agentUserId !== args.agentUserId) {
    return {
      orderId: args.orderId,
      kind: args.kind,
      status: 'taken',
      takenBy: after.agentUserId,
      takenByName: holderDisplayName(after.holderName, after.holderEmail),
      takenAt: after.dbNow.toISOString(),
    }
  }
  return { orderId: args.orderId, kind: args.kind, status: 'lost' }
}

export { holderDisplayName }
