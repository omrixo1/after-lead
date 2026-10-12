import { BadRequestException, Injectable, Logger } from '@nestjs/common'
import type { AppConnection } from '@prisma/client'
import { createHmac, randomBytes } from 'crypto'

import { ConfigService } from '@nestjs/config'

import type {
  AppAdapter,
  AppCatalogMeta,
  ConnectInput,
  ConnectResult,
  HeadersMap,
  WebhookEventMeta,
} from '../../core/app-adapter.interface'
import { headerValue } from '../../core/app-adapter.interface'
import { ConnectionsService } from '../../core/connections.service'
import { APP_CREDENTIALS_ENCRYPTION_KEY, CredentialsCryptoService } from '../../core/credentials-crypto'
import type { NormalizedOrder } from '../../core/normalized-order'
import { buildOAuthState, OAuthStateError, verifyOAuthState } from '../../core/oauth-state'
import { isProviderAuthError, ProviderAuthError } from '../../core/provider-auth-error'
import { mapShopifyOrder } from './shopify-mapper'
import { type ShopifyCredentials, verifyShopifyHmac } from './shopify-verify'

/** Version Admin API Shopify — override via SHOPIFY_API_VERSION. */
export const DEFAULT_SHOPIFY_API_VERSION = '2026-10'

const SHOPIFY_WEBHOOK_TOPICS = ['ORDERS_CREATE', 'ORDERS_UPDATED', 'ORDERS_CANCELLED', 'APP_UNINSTALLED'] as const

export type ShopifyWebhookRegistrationResult = {
  topic: string
  ok: boolean
  errors: string[]
}

export type ShopifyWebhookSubscriptionRow = {
  id: string
  topic: string
  callbackUrl: string | null
  format: string | null
  apiVersion: string | null
  createdAt: string | null
}

@Injectable()
export class ShopifyAdapter implements AppAdapter {
  readonly key = 'shopify'
  readonly displayName = 'Shopify'
  readonly logo = '/apps/shopify.svg'
  readonly category = 'store' as const
  readonly authType = 'oauth' as const
  readonly description = 'Synchronisez les commandes Shopify (OAuth ou webhook secret en dev).'
  readonly capabilities = {
    webhooks: true,
    reconcile: true,
    pushFulfillment: true,
    cancel: false,
    syncProducts: false,
  }

  private readonly logger = new Logger(ShopifyAdapter.name)

  constructor(
    private readonly connections: ConnectionsService,
    private readonly crypto: CredentialsCryptoService,
    private readonly config: ConfigService,
  ) {}

  catalogMeta(): AppCatalogMeta {
    return {
      key: this.key,
      displayName: this.displayName,
      logo: this.logo,
      category: this.category,
      authType: this.authType,
      description: this.description,
      capabilities: this.capabilities,
    }
  }

  async connect(input: ConnectInput): Promise<ConnectResult> {
    const shop = String(input.externalAccountId ?? input.credentials?.shop ?? '')
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//, '')
      .replace(/\/$/, '')
    if (!shop) throw new BadRequestException('Domaine boutique Shopify requis')

    const mode = input.credentials?.mode === 'webhook_secret' ? 'webhook_secret' : 'oauth'
    if (mode === 'webhook_secret') {
      const webhookSecret = String(input.credentials?.webhookSecret ?? '').trim()
      if (!webhookSecret) throw new BadRequestException('webhookSecret requis en mode dev')
      const connection = await this.connections.createPending({
        tenantId: input.tenantId,
        provider: this.key,
        name: input.name?.trim() || shop,
        externalAccountId: shop,
        credentials: { webhookSecret, shop, mode },
        settings: { mode },
        status: 'CONNECTED',
      })
      return { connection }
    }

    const clientId = String(input.credentials?.clientId ?? '').trim()
    const clientSecret = String(input.credentials?.clientSecret ?? '').trim()
    if (!clientId || !clientSecret) {
      throw new BadRequestException('clientId et clientSecret Shopify requis')
    }

    const nonce = randomBytes(16).toString('hex')
    const frontendPath =
      String(input.settings?.frontendPath ?? '/platform/apps/shopify').trim() || '/platform/apps/shopify'

    const connection = await this.connections.createPending({
      tenantId: input.tenantId,
      provider: this.key,
      name: input.name?.trim() || shop,
      externalAccountId: shop,
      credentials: { clientId, clientSecret, shop, mode: 'oauth', oauthState: nonce },
      settings: { mode: 'oauth', frontendPath },
      status: 'PENDING',
    })

    const redirectUrl = this.composeInstallUrl({
      shop,
      clientId,
      tenantId: connection.tenantId,
      connectionId: connection.id,
      nonce,
    })
    return { connection, redirectUrl }
  }

  /** Install URL pour une connexion PENDING déjà enregistrée. */
  async installUrlFor(connection: AppConnection): Promise<string | null> {
    const creds = this.crypto.decryptJson<ShopifyCredentials & { oauthState?: string }>(connection.credentialsEnc)
    if (!creds.clientId || !creds.oauthState) return null
    return this.composeInstallUrl({
      shop: (creds.shop || connection.externalAccountId).toLowerCase(),
      clientId: creds.clientId,
      tenantId: connection.tenantId,
      connectionId: connection.id,
      nonce: creds.oauthState,
    })
  }

  /**
   * Entrée App URL Shopify (?shop=&hmac=&timestamp=).
   * Vérifie le HMAC avec le clientSecret de la AppConnection enregistrée, puis renvoie l’URL OAuth authorize.
   */
  async beginInstallFromShopifyQuery(
    query: Record<string, string | string[] | undefined>,
  ): Promise<{ authorizeUrl: string } | { error: string; status: number }> {
    const shop = String(Array.isArray(query.shop) ? query.shop[0] : query.shop ?? '')
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//, '')
      .replace(/\/$/, '')
    const hmac = String(Array.isArray(query.hmac) ? query.hmac[0] : query.hmac ?? '')
    if (!shop || !hmac) {
      return { error: 'Paramètres Shopify incomplets (shop, hmac requis).', status: 400 }
    }

    const connection = await this.connections.findByProviderAccount(this.key, shop)
    if (!connection) {
      return {
        error: `Boutique « ${shop} » non enregistrée. Demandez à After Lead d’enregistrer l’app Shopify pour ce domaine avant l’installation.`,
        status: 404,
      }
    }

    let creds: ShopifyCredentials & { oauthState?: string }
    try {
      creds = this.crypto.decryptJson<ShopifyCredentials & { oauthState?: string }>(connection.credentialsEnc)
    } catch {
      return { error: 'Credentials de connexion illisibles.', status: 500 }
    }
    if (!creds.clientId || !creds.clientSecret) {
      return { error: 'Client ID / secret manquants pour cette boutique.', status: 400 }
    }

    if (!verifyShopifyOAuthQuery(query, creds.clientSecret)) {
      return { error: 'HMAC Shopify invalide.', status: 401 }
    }

    // Régénère un nonce single-use si absent (réinstall)
    let nonce = creds.oauthState
    let connectionId = connection.id
    let tenantId = connection.tenantId
    if (!nonce || connection.status !== 'PENDING') {
      nonce = randomBytes(16).toString('hex')
      const updated = await this.connections.createPending({
        tenantId: connection.tenantId,
        provider: this.key,
        name: connection.name,
        externalAccountId: shop,
        credentials: {
          ...creds,
          oauthState: nonce,
          mode: 'oauth',
          shop,
          clientId: creds.clientId,
          clientSecret: creds.clientSecret,
        },
        settings: {
          ...((connection.settings as Record<string, unknown>) ?? {}),
          mode: 'oauth',
        },
        status: 'PENDING',
      })
      connectionId = updated.id
      tenantId = updated.tenantId
    }

    const authorizeUrl = this.composeInstallUrl({
      shop,
      clientId: creds.clientId,
      tenantId,
      connectionId,
      nonce,
    })
    return { authorizeUrl }
  }

  scopesRequested(): string {
    return (
      this.config.get<string>('SHOPIFY_SCOPES')?.trim() ||
      'read_orders,write_orders,read_products,write_merchant_managed_fulfillment_orders'
    )
  }

  oauthRedirectUri(): string {
    return `${this.publicApiUrl()}/apps/shopify/callback`
  }

  webhookCallbackUrl(): string {
    return `${this.publicApiUrl()}/webhooks/shopify`
  }

  composeInstallUrl(args: {
    shop: string
    clientId: string
    tenantId: string
    connectionId: string
    nonce: string
  }) {
    const scopes = this.scopesRequested()
    const redirectUri = this.oauthRedirectUri()
    const state = buildOAuthState({
      tenantId: args.tenantId,
      connectionId: args.connectionId,
      nonce: args.nonce,
      secret: this.stateSecret(),
    })
    return (
      `https://${args.shop}/admin/oauth/authorize` +
      `?client_id=${encodeURIComponent(args.clientId)}` +
      `&scope=${encodeURIComponent(scopes)}` +
      `&redirect_uri=${encodeURIComponent(redirectUri)}` +
      `&state=${encodeURIComponent(state)}`
    )
  }

  async handleOAuthCallback(query: Record<string, string | string[] | undefined>): Promise<ConnectResult> {
    const shop = String(Array.isArray(query.shop) ? query.shop[0] : query.shop ?? '')
      .trim()
      .toLowerCase()
    const code = String(Array.isArray(query.code) ? query.code[0] : query.code ?? '')
    const state = String(Array.isArray(query.state) ? query.state[0] : query.state ?? '')
    const hmac = String(Array.isArray(query.hmac) ? query.hmac[0] : query.hmac ?? '')
    if (!shop || !code || !state || !hmac) throw new BadRequestException('Callback OAuth incomplet')

    let payload
    try {
      payload = verifyOAuthState(state, this.stateSecret())
    } catch (err) {
      if (err instanceof OAuthStateError) throw new BadRequestException(err.message)
      throw err
    }

    const connection = await this.connections.getById(payload.connectionId)
    if (connection.tenantId !== payload.tenantId) throw new BadRequestException('État OAuth invalide')
    if (connection.externalAccountId !== shop) throw new BadRequestException('Boutique OAuth incohérente')
    if (connection.provider !== this.key) throw new BadRequestException('Provider OAuth invalide')

    const creds = this.crypto.decryptJson<ShopifyCredentials & { oauthState?: string }>(connection.credentialsEnc)
    if (!creds.oauthState || creds.oauthState !== payload.nonce) {
      throw new BadRequestException('État OAuth déjà utilisé ou invalide')
    }
    if (!creds.clientSecret || !creds.clientId) throw new BadRequestException('Credentials manquants')

    // HMAC avant échange du code
    if (!verifyShopifyOAuthQuery(query, creds.clientSecret)) {
      throw new BadRequestException('HMAC OAuth invalide')
    }

    const tokenRes = await fetch(`https://${shop}/admin/oauth/access_token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        client_id: creds.clientId,
        client_secret: creds.clientSecret,
        code,
      }),
    })
    if (!tokenRes.ok) throw new BadRequestException('Échange token Shopify échoué')
    const tokenJson = (await tokenRes.json()) as { access_token?: string }
    if (!tokenJson.access_token) throw new BadRequestException('access_token manquant')

    const { oauthState: _used, ...rest } = creds
    const updated = await this.connections.markConnected(connection.id, {
      credentials: {
        ...rest,
        accessToken: tokenJson.access_token,
        webhookSecret: creds.clientSecret,
      },
      settings: {
        ...((connection.settings as Record<string, unknown>) ?? {}),
        mode: 'oauth',
        frontendPath:
          ((connection.settings as Record<string, unknown> | null)?.frontendPath as string) ||
          '/platform/apps/shopify',
      },
    })

    await this.registerWebhooks(updated)
    return { connection: updated }
  }

  async disconnect(_connection: AppConnection): Promise<void> {}

  verifyWebhook(rawBody: Buffer, headers: HeadersMap, connection: AppConnection): boolean {
    return verifyShopifyHmac(rawBody, headers, connection, this.crypto)
  }

  async resolveConnection(headers: HeadersMap, params: { connectionId?: string }): Promise<string | null> {
    if (params.connectionId) return params.connectionId
    const shop = headerValue(headers, 'x-shopify-shop-domain').toLowerCase()
    if (!shop) return null
    const row = await this.connections.findByProviderAccount(this.key, shop)
    return row?.id ?? null
  }

  getEventMeta(headers: HeadersMap): WebhookEventMeta {
    return {
      eventId: headerValue(headers, 'x-shopify-webhook-id') || headerValue(headers, 'x-shopify-event-id'),
      topic: headerValue(headers, 'x-shopify-topic') || 'orders/unknown',
    }
  }

  normalizeOrder(payload: unknown): NormalizedOrder {
    return mapShopifyOrder(payload)
  }

  async listWebhookSubscriptions(connection: AppConnection): Promise<{
    expectedCallbackUrl: string
    subscriptions: ShopifyWebhookSubscriptionRow[]
  }> {
    const creds = this.crypto.decryptJson<ShopifyCredentials>(connection.credentialsEnc)
    const expectedCallbackUrl = this.webhookCallbackUrl()
    if (!creds.accessToken || !creds.shop) {
      return { expectedCallbackUrl, subscriptions: [] }
    }

    const graphqlUrl = this.adminApiUrl(creds.shop, 'graphql.json')
    const res = await fetch(graphqlUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Shopify-Access-Token': creds.accessToken,
      },
      body: JSON.stringify({
        query: `{
          webhookSubscriptions(first: 50) {
            edges {
              node {
                id
                topic
                format
                createdAt
                apiVersion { handle }
                endpoint {
                  __typename
                  ... on WebhookHttpEndpoint { callbackUrl }
                }
              }
            }
          }
        }`,
      }),
    })
    if (res.status === 401 || res.status === 403) {
      throw new ProviderAuthError(`Shopify ${res.status}`, res.status)
    }
    if (!res.ok) {
      throw new BadRequestException(`Shopify webhookSubscriptions HTTP ${res.status}`)
    }
    const json = (await res.json()) as {
      errors?: Array<{ message?: string }>
      data?: {
        webhookSubscriptions?: {
          edges?: Array<{
            node?: {
              id?: string
              topic?: string
              format?: string
              createdAt?: string
              apiVersion?: { handle?: string }
              endpoint?: { callbackUrl?: string }
            }
          }>
        }
      }
    }
    if (json.errors?.length) {
      throw new BadRequestException(json.errors.map((e) => e.message).filter(Boolean).join('; ') || 'GraphQL error')
    }
    const subscriptions = (json.data?.webhookSubscriptions?.edges ?? []).map((edge) => {
      const node = edge.node ?? {}
      return {
        id: node.id ?? '',
        topic: node.topic ?? '',
        callbackUrl: node.endpoint?.callbackUrl ?? null,
        format: node.format ?? null,
        apiVersion: node.apiVersion?.handle ?? null,
        createdAt: node.createdAt ?? null,
      }
    })
    return { expectedCallbackUrl, subscriptions }
  }

  async registerWebhooks(connection: AppConnection): Promise<void> {
    await this.registerWebhooksDetailed(connection)
  }

  /** Enregistre les webhooks et remonte les userErrors Shopify (idempotent si déjà pris). */
  async registerWebhooksDetailed(connection: AppConnection): Promise<{
    callbackUrl: string
    results: ShopifyWebhookRegistrationResult[]
  }> {
    const creds = this.crypto.decryptJson<ShopifyCredentials>(connection.credentialsEnc)
    const callbackUrl = this.webhookCallbackUrl()
    if (!creds.accessToken || !creds.shop) {
      const msg = 'Impossible d’enregistrer les webhooks : token ou shop manquant'
      this.logger.warn(msg)
      await this.connections.markError(connection.id, msg)
      return {
        callbackUrl,
        results: SHOPIFY_WEBHOOK_TOPICS.map((topic) => ({ topic, ok: false, errors: [msg] })),
      }
    }

    const graphqlUrl = this.adminApiUrl(creds.shop, 'graphql.json')
    const results: ShopifyWebhookRegistrationResult[] = []

    for (const topic of SHOPIFY_WEBHOOK_TOPICS) {
      try {
        const res = await fetch(graphqlUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Shopify-Access-Token': creds.accessToken,
          },
          body: JSON.stringify({
            query: `mutation($topic: WebhookSubscriptionTopic!, $callbackUrl: URL!) {
              webhookSubscriptionCreate(topic: $topic, webhookSubscription: { callbackUrl: $callbackUrl, format: JSON }) {
                userErrors { field message }
                webhookSubscription { id }
              }
            }`,
            variables: { topic, callbackUrl },
          }),
        })
        if (res.status === 401 || res.status === 403) {
          throw new ProviderAuthError(`Shopify ${res.status}`, res.status)
        }
        const json = (await res.json()) as {
          errors?: Array<{ message?: string }>
          data?: {
            webhookSubscriptionCreate?: {
              userErrors?: Array<{ message?: string }>
              webhookSubscription?: { id?: string } | null
            }
          }
        }
        const gqlErrors = (json.errors ?? []).map((e) => e.message ?? 'GraphQL error').filter(Boolean)
        const userErrors = (json.data?.webhookSubscriptionCreate?.userErrors ?? [])
          .map((e) => e.message ?? '')
          .filter(Boolean)
        const allErrors = [...gqlErrors, ...userErrors]
        const realErrors = allErrors.filter((msg) => !isBenignWebhookAlreadyTaken(msg))
        const ok = realErrors.length === 0 && res.ok
        if (!ok) {
          this.logger.warn(`Shopify webhookSubscriptionCreate ${topic}: ${realErrors.join(' | ') || `HTTP ${res.status}`}`)
        }
        results.push({
          topic,
          ok,
          errors: ok && allErrors.length ? allErrors : realErrors.length ? realErrors : res.ok ? [] : [`HTTP ${res.status}`],
        })
      } catch (err) {
        if (isProviderAuthError(err)) {
          await this.connections.recordAuthFailure(connection.id, err.message)
          throw err
        }
        const message = err instanceof Error ? err.message : String(err)
        this.logger.warn(`Shopify webhookSubscriptionCreate ${topic}: ${message}`)
        results.push({ topic, ok: false, errors: [message] })
      }
    }

    const failed = results.filter((r) => !r.ok)
    if (failed.length) {
      const summary = failed
        .map((r) => `${r.topic}: ${r.errors.join('; ') || 'échec'}`)
        .join(' | ')
        .slice(0, 2000)
      await this.connections.markError(connection.id, summary)
    } else {
      const current = await this.connections.getById(connection.id)
      if (
        current &&
        (current.status === 'ERROR' ||
          (current.lastError && /webhook|ORDERS_|APP_UNINSTALLED|protected customer/i.test(current.lastError)))
      ) {
        await this.connections.markConnected(connection.id)
      }
    }

    return { callbackUrl, results }
  }

  async fetchOrdersSince(connection: AppConnection, since: Date): Promise<NormalizedOrder[]> {
    const creds = this.crypto.decryptJson<ShopifyCredentials>(connection.credentialsEnc)
    if (!creds.accessToken || !creds.shop) return []
    const url =
      this.adminApiUrl(creds.shop, 'orders.json') +
      `?status=any&updated_at_min=${encodeURIComponent(since.toISOString())}&limit=50`
    const res = await fetch(url, {
      headers: { 'X-Shopify-Access-Token': creds.accessToken, Accept: 'application/json' },
    })
    if (res.status === 401 || res.status === 403) {
      throw new ProviderAuthError(`Shopify ${res.status}`, res.status)
    }
    if (!res.ok) return []
    const json = (await res.json()) as { orders?: unknown[] }
    return (json.orders ?? []).map((order) => mapShopifyOrder(order))
  }

  /** Version Admin API : SHOPIFY_API_VERSION ou défaut 2026-10. */
  apiVersion(): string {
    return this.config.get<string>('SHOPIFY_API_VERSION')?.trim() || DEFAULT_SHOPIFY_API_VERSION
  }

  /** Base Admin API : https://{shop}/admin/api/{version}/{path} */
  adminApiUrl(shop: string, path: string): string {
    const clean = path.replace(/^\//, '')
    return `https://${shop}/admin/api/${this.apiVersion()}/${clean}`
  }

  private stateSecret() {
    const secret = this.config.get<string>(APP_CREDENTIALS_ENCRYPTION_KEY)?.trim()
    if (!secret) throw new BadRequestException('Clé de chiffrement manquante')
    return secret
  }

  private publicApiUrl() {
    return (
      this.config.get<string>('PUBLIC_API_URL')?.replace(/\/$/, '') ||
      this.config.get<string>('BACKEND_PUBLIC_URL')?.replace(/\/$/, '') ||
      'http://localhost:5001'
    )
  }
}

/** Shopify renvoie cette erreur quand le callback est déjà enregistré pour le topic — OK idempotent. */
export function isBenignWebhookAlreadyTaken(message: string): boolean {
  return /already been taken/i.test(message)
}

export function verifyShopifyOAuthQuery(
  query: Record<string, string | string[] | undefined>,
  secret: string,
): boolean {
  const hmac = String(Array.isArray(query.hmac) ? query.hmac[0] : query.hmac ?? '')
  const entries = Object.entries(query)
    .filter(([k]) => k !== 'hmac' && k !== 'signature')
    .map(([k, v]) => [k, Array.isArray(v) ? v[0] : v] as const)
    .sort(([a], [b]) => a.localeCompare(b))
  const message = entries.map(([k, v]) => `${k}=${v}`).join('&')
  const digest = createHmac('sha256', secret).update(message).digest('hex')
  return digest === hmac
}
