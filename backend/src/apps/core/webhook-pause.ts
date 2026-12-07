import { Prisma } from '@prisma/client'

/**
 * Per-connection webhook pause (AppConnection.settings.webhooksPausedAt), used while a connection moves to
 * another workspace. Shopify keeps getting 200s and receipts are still stored; the worker just does not claim
 * them until the pause is lifted. Receipts carry only connectionId (the tenant is read at claim time), so the
 * ones received during the pause are processed in the connection's new workspace.
 */
export const WEBHOOKS_PAUSED_KEY = 'webhooksPausedAt'

/** Claim filter for "WebhookReceipt" sub-selects: skip receipts of paused connections. */
export const RECEIPT_CONNECTION_NOT_PAUSED_SQL = Prisma.sql`AND "connectionId" NOT IN (
  SELECT id FROM "AppConnection" WHERE settings->>'webhooksPausedAt' IS NOT NULL
)`

type RawDb = Pick<Prisma.TransactionClient, '$executeRaw' | '$queryRaw'>

export function isWebhooksPaused(settings: unknown): boolean {
  if (!settings || typeof settings !== 'object' || Array.isArray(settings)) return false
  const value = (settings as Record<string, unknown>)[WEBHOOKS_PAUSED_KEY]
  return typeof value === 'string' && value.length > 0
}

/** jsonb merge: never rewrites the other settings keys (stock push, scopes…) written concurrently. */
export async function pauseConnectionWebhooks(db: RawDb, connectionIds: string[], at: Date): Promise<void> {
  if (!connectionIds.length) return
  await db.$executeRaw`
    UPDATE "AppConnection"
    SET settings = COALESCE(settings, '{}'::jsonb) || jsonb_build_object('webhooksPausedAt', ${at.toISOString()}::text),
        "updatedAt" = NOW()
    WHERE id IN (${Prisma.join(connectionIds)})
  `
}

export async function resumeConnectionWebhooks(db: RawDb, connectionIds: string[]): Promise<void> {
  if (!connectionIds.length) return
  await db.$executeRaw`
    UPDATE "AppConnection"
    SET settings = settings - 'webhooksPausedAt', "updatedAt" = NOW()
    WHERE id IN (${Prisma.join(connectionIds)}) AND settings->>'webhooksPausedAt' IS NOT NULL
  `
}

export async function countPausedConnections(db: RawDb, connectionIds: string[]): Promise<number> {
  if (!connectionIds.length) return 0
  const rows = await db.$queryRaw<Array<{ n: number }>>`
    SELECT COUNT(*)::int AS n FROM "AppConnection"
    WHERE id IN (${Prisma.join(connectionIds)}) AND settings->>'webhooksPausedAt' IS NOT NULL
  `
  return rows[0]?.n ?? 0
}
