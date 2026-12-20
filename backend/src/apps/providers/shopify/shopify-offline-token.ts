/** Shopify expiring offline tokens — stored inside AppConnection.credentialsEnc. */

import type { ShopifyCredentials } from './shopify-verify'

export const ACCESS_TOKEN_REFRESH_SKEW_MS = 5 * 60_000
export const REFRESH_TOKEN_JOB_SKEW_MS = 7 * 24 * 60 * 60_000

export const SHOPIFY_RECONNECT_REQUIRED_MESSAGE =
  'Reconnexion requise — le jeton Shopify a expiré ou a été refusé. Reconnectez la boutique.'

export type ShopifyOfflineCredentials = ShopifyCredentials & {
  refreshToken?: string
  /** Absolute ISO timestamps. */
  accessTokenExpiresAt?: string
  refreshTokenExpiresAt?: string
  /** Set when refresh is terminal — never retry until a new OAuth. */
  refreshRejected?: boolean
}

export type ShopifyTokenEndpointResponse = {
  access_token?: string
  refresh_token?: string
  expires_in?: number
  refresh_token_expires_in?: number
  scope?: string
}

export function isLegacyNonExpiringToken(creds: ShopifyOfflineCredentials): boolean {
  return Boolean(creds.accessToken?.trim()) && !creds.refreshToken?.trim() && !creds.accessTokenExpiresAt
}

export function isExpiringOfflineToken(creds: ShopifyOfflineCredentials): boolean {
  return Boolean(creds.refreshToken?.trim() || creds.accessTokenExpiresAt)
}

export function parseExpiryMs(iso: string | undefined): number | null {
  if (!iso?.trim()) return null
  const ms = Date.parse(iso)
  return Number.isFinite(ms) ? ms : null
}

export function accessTokenNeedsRefresh(creds: ShopifyOfflineCredentials, now = Date.now()): boolean {
  if (!isExpiringOfflineToken(creds)) return false
  const exp = parseExpiryMs(creds.accessTokenExpiresAt)
  if (exp == null) return true
  return exp - now < ACCESS_TOKEN_REFRESH_SKEW_MS
}

export function refreshTokenIsExpired(creds: ShopifyOfflineCredentials, now = Date.now()): boolean {
  const exp = parseExpiryMs(creds.refreshTokenExpiresAt)
  if (exp == null) return false
  return exp <= now
}

export function refreshTokenNeedsJobRefresh(creds: ShopifyOfflineCredentials, now = Date.now()): boolean {
  if (!isExpiringOfflineToken(creds) || creds.refreshRejected) return false
  if (accessTokenNeedsRefresh(creds, now)) return true
  const exp = parseExpiryMs(creds.refreshTokenExpiresAt)
  if (exp == null) return false
  return exp - now < REFRESH_TOKEN_JOB_SKEW_MS
}

export function applyShopifyTokenResponse(
  creds: ShopifyOfflineCredentials,
  json: ShopifyTokenEndpointResponse,
  now = Date.now(),
): ShopifyOfflineCredentials {
  const accessToken = json.access_token?.trim()
  if (!accessToken) return creds
  const next: ShopifyOfflineCredentials = {
    ...creds,
    accessToken,
    refreshRejected: false,
  }
  if (json.refresh_token?.trim()) next.refreshToken = json.refresh_token.trim()
  if (typeof json.expires_in === 'number' && Number.isFinite(json.expires_in)) {
    next.accessTokenExpiresAt = new Date(now + json.expires_in * 1000).toISOString()
  }
  if (typeof json.refresh_token_expires_in === 'number' && Number.isFinite(json.refresh_token_expires_in)) {
    next.refreshTokenExpiresAt = new Date(now + json.refresh_token_expires_in * 1000).toISOString()
  }
  return next
}

export function shopifyReconnectRequired(creds: ShopifyOfflineCredentials | null | undefined): boolean {
  if (!creds) return false
  return Boolean(creds.refreshRejected) || refreshTokenIsExpired(creds)
}

export function shopifyOfflineTokenKind(
  creds: ShopifyOfflineCredentials | null | undefined,
): 'expiring' | 'legacy' | null {
  if (!creds?.accessToken?.trim()) return null
  if (isLegacyNonExpiringToken(creds)) return 'legacy'
  if (isExpiringOfflineToken(creds)) return 'expiring'
  return null
}

export function isShopifyRefreshRejectedStatus(status: number, body: string): boolean {
  if (status !== 401 && status !== 400) return false
  const hay = body.toLowerCase()
  return (
    /invalid_grant|invalid_request|invalid_token|refresh_token/.test(hay) ||
    status === 401
  )
}

export function isNonExpiringTokenRejected(message: string): boolean {
  return /non-expiring access tokens are no longer accepted/i.test(message)
}
