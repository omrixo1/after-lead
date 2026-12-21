import type { AppConnection } from '@prisma/client'

import { rewriteShopifyProtectedCustomerDataError } from '@afterlead/shared'

import {
  DEFAULT_SHOPIFY_SCOPES,
  missingShopifyScopes,
  parseShopifyScopes,
} from '../providers/shopify/shopify-scopes'
import { readMissedByWebhook, readWebhookDeliveryFailed } from './connection-sync-health'

/** Champs sûrs à exposer via l’API — jamais credentialsEnc ni secrets déchiffrés. */
export type PublicAppConnection = {
  id: string
  tenantId: string
  provider: string
  name: string
  externalAccountId: string
  status: AppConnection['status']
  lastSyncAt: Date | null
  lastWebhookAt: Date | null
  lastReconciledAt: Date | null
  lastError: string | null
  lastBootResyncError: string | null
  authFailureCount: number
  settings: unknown
  createdAt: Date
  updatedAt: Date
  _count?: { orders: number }
  ordersToday?: number
  grantedScopes?: string[]
  requiredScopes?: string[]
  missingScopes?: string[]
  scopesNeedUpdate?: boolean
  /** expiring = refreshable offline token; legacy = old non-expiring token. Never the token itself. */
  shopifyOfflineToken?: 'expiring' | 'legacy' | null
  shopifyReconnectRequired?: boolean
  missedByWebhook: number
  webhookDeliveryFailed: boolean
}

type ConnectionLike = {
  id: string
  tenantId: string
  provider: string
  name: string
  externalAccountId: string
  status: AppConnection['status']
  lastSyncAt: Date | null
  lastWebhookAt?: Date | null
  lastReconciledAt?: Date | null
  lastError: string | null
  lastBootResyncError?: string | null
  authFailureCount?: number
  settings?: unknown
  createdAt: Date
  updatedAt: Date
  credentialsEnc?: string
  _count?: { orders: number }
  ordersToday?: number
  [key: string]: unknown
}

export function serializeConnection(row: ConnectionLike): PublicAppConnection {
  const scopeFields =
    row.provider === 'shopify' ? shopifyScopeFields(row.settings) : null
  return {
    id: row.id,
    tenantId: row.tenantId,
    provider: row.provider,
    name: row.name,
    externalAccountId: row.externalAccountId,
    status: row.status,
    lastSyncAt: row.lastSyncAt,
    lastWebhookAt: row.lastWebhookAt ?? null,
    lastReconciledAt: row.lastReconciledAt ?? null,
    missedByWebhook: readMissedByWebhook(row.settings),
    webhookDeliveryFailed: readWebhookDeliveryFailed(row.settings),
    lastError: rewriteShopifyProtectedCustomerDataError(row.lastError),
    lastBootResyncError: rewriteShopifyProtectedCustomerDataError(row.lastBootResyncError ?? null),
    authFailureCount: row.authFailureCount ?? 0,
    settings: sanitizeSettings(row.settings),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    ...(row._count ? { _count: row._count } : {}),
    ...(typeof row.ordersToday === 'number' ? { ordersToday: row.ordersToday } : {}),
    ...(scopeFields ?? {}),
    ...(row.provider === 'shopify'
      ? {
          shopifyOfflineToken:
            row.shopifyOfflineToken === 'expiring' || row.shopifyOfflineToken === 'legacy'
              ? row.shopifyOfflineToken
              : null,
          shopifyReconnectRequired: Boolean(row.shopifyReconnectRequired),
        }
      : {}),
  }
}

function shopifyScopeFields(settings: unknown): {
  grantedScopes: string[]
  requiredScopes: string[]
  missingScopes: string[]
  scopesNeedUpdate: boolean
} {
  const s =
    settings && typeof settings === 'object' && !Array.isArray(settings)
      ? (settings as Record<string, unknown>)
      : {}
  const granted = Array.isArray(s.grantedScopes)
    ? (s.grantedScopes as unknown[]).map(String)
    : []
  const required = Array.isArray(s.requiredScopes)
    ? (s.requiredScopes as unknown[]).map(String)
    : parseShopifyScopes(DEFAULT_SHOPIFY_SCOPES)
  const missing = missingShopifyScopes(granted, required.join(','))
  return {
    grantedScopes: granted,
    requiredScopes: required,
    missingScopes: missing,
    /** Pas de grantedScopes stockés → à rafraîchir (ré-auth ou sync scopes). */
    scopesNeedUpdate: missing.length > 0,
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
  delete out.refreshToken
  delete out.accessTokenExpiresAt
  delete out.refreshTokenExpiresAt
  delete out.refreshRejected
  return out
}
