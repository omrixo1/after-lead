import type { AppConnection } from '@prisma/client'
import type { Request } from 'express'

import type { NormalizedOrder } from './normalized-order'

export type AppCategory = 'store' | 'marketplace' | 'sheet' | 'api'
export type AppAuthType = 'oauth' | 'api_key' | 'webhook_secret'

export type AppCapabilities = {
  webhooks: boolean
  reconcile: boolean
  pushFulfillment: boolean
  cancel: boolean
  syncProducts: boolean
}

export type AppCatalogMeta = {
  key: string
  displayName: string
  logo: string
  category: AppCategory
  authType: AppAuthType
  description: string
  comingSoon?: boolean
  capabilities: AppCapabilities
}

export type ConnectInput = {
  tenantId: string
  name?: string
  externalAccountId?: string
  /** OAuth codes, API keys, webhook secret, client credentials… */
  credentials?: Record<string, string>
  settings?: Record<string, unknown>
}

export type ConnectResult = {
  connection: AppConnection
  /** URL OAuth à ouvrir côté client si authType=oauth */
  redirectUrl?: string
}

export type WebhookEventMeta = {
  eventId: string
  topic: string
}

export type FulfillmentPush = {
  trackingNumber?: string
  trackingUrl?: string
  carrier?: string
}

/**
 * Contrat unique : un nouveau provider = un dossier adapters qui implémente ceci.
 * Aucune logique commandes ne doit brancher sur un provider nommé.
 */
export interface AppAdapter {
  readonly key: string
  readonly displayName: string
  readonly logo: string
  readonly category: AppCategory
  readonly authType: AppAuthType
  readonly description: string
  readonly comingSoon?: boolean
  readonly capabilities: AppCapabilities

  catalogMeta(): AppCatalogMeta

  connect(input: ConnectInput): Promise<ConnectResult>
  handleOAuthCallback?(query: Record<string, string | string[] | undefined>): Promise<ConnectResult>
  disconnect(connection: AppConnection): Promise<void>

  verifyWebhook(rawBody: Buffer, headers: Record<string, string | string[] | undefined>, connection: AppConnection): boolean
  resolveConnection(
    headers: Record<string, string | string[] | undefined>,
    params: { connectionId?: string },
  ): Promise<string | null>
  getEventMeta(headers: Record<string, string | string[] | undefined>, body?: unknown): WebhookEventMeta
  normalizeOrder(payload: unknown): NormalizedOrder

  registerWebhooks?(connection: AppConnection): Promise<void>
  fetchOrdersSince?(connection: AppConnection, since: Date): Promise<NormalizedOrder[]>
  pushFulfillment?(connection: AppConnection, orderExternalId: string, tracking: FulfillmentPush): Promise<void>
  cancelOrder?(connection: AppConnection, orderExternalId: string): Promise<void>
}

export type HeadersMap = Record<string, string | string[] | undefined>

export function headerValue(headers: HeadersMap, name: string): string {
  const key = Object.keys(headers).find((k) => k.toLowerCase() === name.toLowerCase())
  if (!key) return ''
  const v = headers[key]
  return Array.isArray(v) ? (v[0] ?? '') : String(v ?? '')
}

export function requestHeaders(req: Request): HeadersMap {
  return req.headers as HeadersMap
}
