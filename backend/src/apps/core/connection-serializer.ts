import type { AppConnection } from '@prisma/client'

/** Champs sûrs à exposer via l’API — jamais credentialsEnc ni secrets déchiffrés. */
export type PublicAppConnection = {
  id: string
  tenantId: string
  provider: string
  name: string
  externalAccountId: string
  status: AppConnection['status']
  lastSyncAt: Date | null
  lastError: string | null
  authFailureCount: number
  settings: unknown
  createdAt: Date
  updatedAt: Date
  _count?: { orders: number }
}

type ConnectionLike = {
  id: string
  tenantId: string
  provider: string
  name: string
  externalAccountId: string
  status: AppConnection['status']
  lastSyncAt: Date | null
  lastError: string | null
  authFailureCount?: number
  settings?: unknown
  createdAt: Date
  updatedAt: Date
  credentialsEnc?: string
  _count?: { orders: number }
  [key: string]: unknown
}

export function serializeConnection(row: ConnectionLike): PublicAppConnection {
  return {
    id: row.id,
    tenantId: row.tenantId,
    provider: row.provider,
    name: row.name,
    externalAccountId: row.externalAccountId,
    status: row.status,
    lastSyncAt: row.lastSyncAt,
    lastError: row.lastError,
    authFailureCount: row.authFailureCount ?? 0,
    settings: sanitizeSettings(row.settings),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    ...(row._count ? { _count: row._count } : {}),
  }
}

export function serializeConnections(rows: ConnectionLike[]): PublicAppConnection[] {
  return rows.map(serializeConnection)
}

function sanitizeSettings(settings: unknown): unknown {
  if (!settings || typeof settings !== 'object' || Array.isArray(settings)) return settings ?? null
  const out: Record<string, unknown> = { ...(settings as Record<string, unknown>) }
  delete out.oauthState
  delete out.clientSecret
  delete out.accessToken
  delete out.consumerSecret
  delete out.webhookSecret
  return out
}
