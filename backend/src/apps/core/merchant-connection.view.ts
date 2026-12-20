import type { AppConnection } from '@prisma/client'
import {
  isShopifyProtectedCustomerDataError,
  rewriteShopifyProtectedCustomerDataError,
} from '@afterlead/shared'

import { missingShopifyScopes, parseShopifyScopes, DEFAULT_SHOPIFY_SCOPES } from '../providers/shopify/shopify-scopes'

/** Santé affichée côté marchand (jamais de jargon webhook/tunnel). */
export type MerchantConnectionHealth = 'ok' | 'sync_slow' | 'action_required' | 'disconnected' | 'error'

export type MerchantDisplayStatus =
  | 'connected'
  | 'sync_late'
  | 'disconnected'
  | 'action_required'

export type MerchantConnectionCard = {
  id: string
  name: string
  externalAccountId: string
  status: AppConnection['status']
  displayStatus: MerchantDisplayStatus
  health: MerchantConnectionHealth
  healthMessage: string
  lastUpdatedAt: string | null
  ordersToday: number
  ordersTotal: number
  productsSynced: number
  /** Token Shopify invalide (401) → bouton Reconnecter. */
  needsReconnect: boolean
  lastError: string | null
  webhookWarning: string | null
}

const SILENT_MS = 15 * 60_000

function shopifyScopesNeedUpdate(settings: unknown): boolean {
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
  return missingShopifyScopes(granted, required.join(',')).length > 0
}

function isAuthInvalid(row: {
  status: AppConnection['status']
  lastError: string | null
  authFailureCount?: number | null
}): boolean {
  if ((row.authFailureCount ?? 0) >= 1) return true
  const err = (row.lastError ?? '').toLowerCase()
  if (/webhook|403/.test(err) && !/401|invalid.?token|revoked/.test(err)) return false
  return (
    row.status === 'ERROR' &&
    (/401|unauthorized|invalid.?token|revoked|access.?denied|oauth/.test(err) ||
      err.includes('ré-autor'))
  )
}

function webhookWarningOf(row: { lastError: string | null; lastBootResyncError?: string | null }): string | null {
  const boot = rewriteShopifyProtectedCustomerDataError(row.lastBootResyncError?.trim() || null)
  if (boot) return boot
  const err = rewriteShopifyProtectedCustomerDataError(row.lastError?.trim() || null) ?? ''
  if (err && /webhook|shopify 403|protected customer|missing scope|request access/i.test(err)) return err
  return null
}

function isWebhookSilent(row: {
  status: AppConnection['status']
  lastWebhookAt?: Date | null
  lastReconciledAt?: Date | null
  lastSyncAt?: Date | null
}): boolean {
  if (row.status !== 'CONNECTED') return false
  const webhookAt = row.lastWebhookAt?.getTime() ?? 0
  const syncAt = Math.max(
    row.lastReconciledAt?.getTime() ?? 0,
    row.lastSyncAt?.getTime() ?? 0,
  )
  if (syncAt <= 0) return false
  if (syncAt <= webhookAt) return false
  const silentSince = Date.now() - (webhookAt || syncAt)
  return silentSince >= SILENT_MS
}

export function buildMerchantConnectionCard(
  row: {
    id: string
    name: string
    externalAccountId: string
    status: AppConnection['status']
    lastSyncAt: Date | null
    lastWebhookAt?: Date | null
    lastReconciledAt?: Date | null
    lastError: string | null
    lastBootResyncError?: string | null
    authFailureCount?: number | null
    settings?: unknown
  },
  counts: { ordersToday: number; ordersTotal: number; productsSynced: number },
): MerchantConnectionCard {
  const lastUpdatedMs = Math.max(
    row.lastWebhookAt?.getTime() ?? 0,
    row.lastReconciledAt?.getTime() ?? 0,
    row.lastSyncAt?.getTime() ?? 0,
  )
  const lastUpdatedAt = lastUpdatedMs > 0 ? new Date(lastUpdatedMs).toISOString() : null
  const needsReconnect = row.status === 'DISCONNECTED' || isAuthInvalid(row)
  const scopesIssue = shopifyScopesNeedUpdate(row.settings)
  const silent = isWebhookSilent(row)
  const webhookWarning = webhookWarningOf(row)

  let health: MerchantConnectionHealth
  let displayStatus: MerchantDisplayStatus
  let healthMessage: string

  if (row.status === 'DISCONNECTED') {
    health = 'disconnected'
    displayStatus = 'disconnected'
    healthMessage = 'Boutique déconnectée — reconnectez pour reprendre les commandes.'
  } else if (needsReconnect) {
    health = 'action_required'
    displayStatus = 'action_required'
    healthMessage = /reconnexion requise/i.test(row.lastError ?? '')
      ? 'Reconnexion requise — le jeton Shopify a expiré ou a été refusé. Reconnectez la boutique.'
      : 'Connexion à renouveler — reconnectez la boutique pour reprendre.'
  } else if (webhookWarning && row.status === 'CONNECTED') {
    health = 'action_required'
    displayStatus = 'action_required'
    healthMessage = isShopifyProtectedCustomerDataError(webhookWarning)
      ? webhookWarning
      : `Boutique connectée, mais les notifications Shopify n’ont pas pu être activées. ${webhookWarning}`
  } else if (row.status === 'ERROR' || scopesIssue) {
    health = 'action_required'
    displayStatus = 'action_required'
    healthMessage = 'Une action est requise sur cette boutique. Notre équipe peut aussi vous aider.'
  } else if (silent) {
    health = 'sync_slow'
    displayStatus = 'sync_late'
    healthMessage =
      'Synchronisation plus lente que d’habitude — notre équipe est prévenue.'
  } else if (row.status === 'CONNECTED') {
    health = 'ok'
    displayStatus = 'connected'
    healthMessage = '✓ Tout fonctionne'
  } else {
    health = 'error'
    displayStatus = 'action_required'
    healthMessage = 'Connexion en cours ou interrompue.'
  }

  return {
    id: row.id,
    name: row.name,
    externalAccountId: row.externalAccountId,
    status: row.status,
    displayStatus,
    health,
    healthMessage,
    lastUpdatedAt,
    ordersToday: counts.ordersToday,
    ordersTotal: counts.ordersTotal,
    productsSynced: counts.productsSynced,
    needsReconnect,
    lastError: rewriteShopifyProtectedCustomerDataError(row.lastError),
    webhookWarning,
  }
}
