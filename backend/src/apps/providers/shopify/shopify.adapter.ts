import { BadRequestException, Injectable, Logger, Optional } from '@nestjs/common'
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
import { CredentialsCryptoService } from '../../core/credentials-crypto'
import { PublicApiUrlService } from '../../core/public-api-url.service'
import type { NormalizedOrder } from '../../core/normalized-order'
import { buildOAuthState, OAuthStateError, verifyOAuthState } from '../../core/oauth-state'
import { isProviderAuthError, ProviderAuthError } from '../../core/provider-auth-error'
import { mapShopifyOrder } from './shopify-mapper'
import {
  buildOrdersSearchQuery,
  mapGraphqlOrdersPage,
  normalizeFetchedOrders,
  ORDERS_BULK_QUERY,
  respectShopifyThrottle,
  SHOPIFY_ORDERS_PAGE_SIZE,
  sleepMs,
} from './shopify-orders-fetch'
import { type ShopifyCredentials, verifyShopifyHmac } from './shopify-verify'
import {
  isBenignWebhookAlreadyTaken,
  planShopifyWebhookSync,
  SHOPIFY_WEBHOOK_TOPICS,
  type ShopifyWebhookSyncAction,
} from './shopify-webhook-sync'

export const OAUTH_STATE_SECRET = 'OAUTH_STATE_SECRET'

export { isBenignWebhookAlreadyTaken, SHOPIFY_WEBHOOK_TOPICS } from './shopify-webhook-sync'

/** Version Admin API Shopify — override via SHOPIFY_API_VERSION. */
export const DEFAULT_SHOPIFY_API_VERSION = '2026-10'

export type ShopifyWebhookRegistrationResult = {
  topic: string
  ok: boolean
  errors: string[]
  action?: ShopifyWebhookSyncAction['op']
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
    pushFulfillment: false,
    cancel: false,
    syncProducts: false,
  }

  private readonly logger = new Logger(ShopifyAdapter.name)

  constructor(
    private readonly connections: ConnectionsService,
    private readonly crypto: CredentialsCryptoService,
    private readonly config: ConfigService,
    @Optional() private readonly publicApi?: PublicApiUrlService,
  ) {
    const oauthSecret = this.config.get<string>(OAUTH_STATE_SECRET)?.trim()
    if (!oauthSecret) {
      throw new Error(`${OAUTH_STATE_SECRET} manquant — le serveur ne peut pas démarrer.`)
    }
  }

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

  /** Install URL pour une connexion PENDING déjà enregistrée (state courant — préfère refreshAuthorizeUrl). */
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
   * Régénère nonce + state OAuth (TTL 15 min) et renvoie l’authorize URL Shopify.
   * Utilisé par le lien stable /apps/shopify/start/:token à chaque clic.
   */
  async refreshAuthorizeUrl(connection: AppConnection): Promise<string> {
    const creds = this.crypto.decryptJson<ShopifyCredentials & { oauthState?: string }>(connection.credentialsEnc)
    if (!creds.clientId || !creds.clientSecret) {
      throw new BadRequestException('Client ID / secret manquants pour cette boutique')
    }
    const shop = (creds.shop || connection.externalAccountId).toLowerCase()
    const nonce = randomBytes(16).toString('hex')
    const updated = await this.connections.createPending({
      tenantId: connection.tenantId,
      provider: this.key,
      name: connection.name,
      externalAccountId: shop,
      credentials: {
        ...creds,
        shop,
        clientId: creds.clientId,
        clientSecret: creds.clientSecret,
        mode: 'oauth',
        oauthState: nonce,
      },
      settings: {
        ...((connection.settings as Record<string, unknown>) ?? {}),
        mode: 'oauth',
      },
      status: 'PENDING',
    })
    return this.composeInstallUrl({
      shop,
      clientId: creds.clientId,
      tenantId: updated.tenantId,
      connectionId: updated.id,
      nonce,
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
      'read_orders,write_orders,read_products,read_inventory,write_merchant_managed_fulfillment_orders'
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
          '/app/apps/shopify',
      },
    })

    await this.registerWebhooks(updated)
    return { connection: updated }
  }

  /**
   * Hygiene disconnect : delete webhooks → revoke token → wipe accessToken.
   */
  async disconnect(connection: AppConnection): Promise<void> {
    let creds: ShopifyCredentials
    try {
      creds = this.crypto.decryptJson<ShopifyCredentials>(connection.credentialsEnc)
    } catch {
      await this.connections.wipeAccessToken(connection.id)
      return
    }
    if (creds.accessToken && creds.shop) {
      try {
        await this.deleteAllWebhookSubscriptions(connection)
      } catch (err) {
        this.logger.warn(
          `disconnect delete webhooks: ${err instanceof Error ? err.message : String(err)}`,
        )
      }
      try {
        await this.revokeAccessToken(creds.shop, creds.accessToken)
      } catch (err) {
        this.logger.warn(`disconnect revoke: ${err instanceof Error ? err.message : String(err)}`)
      }
    }
    await this.connections.wipeAccessToken(connection.id)
  }

  async deleteAllWebhookSubscriptions(connection: AppConnection): Promise<void> {
    const listed = await this.listWebhookSubscriptions(connection)
    const creds = this.crypto.decryptJson<ShopifyCredentials>(connection.credentialsEnc)
    if (!creds.accessToken || !creds.shop) return
    const graphqlUrl = this.adminApiUrl(creds.shop, 'graphql.json')
    for (const sub of listed.subscriptions) {
      if (!sub.id) continue
      await this.shopifyWebhookMutation(graphqlUrl, creds.accessToken, {
        query: `mutation($id: ID!) {
          webhookSubscriptionDelete(id: $id) {
            userErrors { field message }
            deletedWebhookSubscriptionId
          }
        }`,
        variables: { id: sub.id },
        path: 'webhookSubscriptionDelete',
      })
    }
  }

  async revokeAccessToken(shop: string, accessToken: string): Promise<void> {
    const url = this.adminApiUrl(shop, 'api_permissions/current.json')
    const res = await fetch(url, {
      method: 'DELETE',
      headers: { 'X-Shopify-Access-Token': accessToken, Accept: 'application/json' },
    })
    if (res.status === 401 || res.status === 403 || res.status === 404) {
      // déjà révoqué / app uninstalled — OK
      return
    }
    if (!res.ok) {
      throw new Error(`Shopify revoke HTTP ${res.status}`)
    }
  }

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

  /**
   * Aligne les webhooks Shopify sur PUBLIC_API_URL :
   * keep / update / create / delete (pas de doublons).
   */
  async registerWebhooksDetailed(connection: AppConnection): Promise<{
    callbackUrl: string
    results: ShopifyWebhookRegistrationResult[]
  }> {
    this.publicApi?.assertUsableForWebhookRegistration()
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

    let listed: { expectedCallbackUrl: string; subscriptions: ShopifyWebhookSubscriptionRow[] }
    try {
      listed = await this.listWebhookSubscriptions(connection)
    } catch (err) {
      if (isProviderAuthError(err)) {
        await this.connections.recordAuthFailure(connection.id, err.message)
        throw err
      }
      const message = err instanceof Error ? err.message : String(err)
      this.logger.warn(`Shopify listWebhookSubscriptions: ${message}`)
      await this.connections.markError(connection.id, message)
      return {
        callbackUrl,
        results: SHOPIFY_WEBHOOK_TOPICS.map((topic) => ({ topic, ok: false, errors: [message] })),
      }
    }

    const plan = planShopifyWebhookSync({
      callbackUrl,
      subscriptions: listed.subscriptions.map((s) => ({
        id: s.id,
        topic: s.topic,
        callbackUrl: s.callbackUrl,
      })),
    })

    const graphqlUrl = this.adminApiUrl(creds.shop, 'graphql.json')
    const results: ShopifyWebhookRegistrationResult[] = []

    for (const action of plan) {
      try {
        if (action.op === 'keep') {
          results.push({ topic: action.topic, ok: true, errors: [], action: 'keep' })
          continue
        }

        if (action.op === 'delete') {
          const errors = await this.shopifyWebhookMutation(graphqlUrl, creds.accessToken, {
            query: `mutation($id: ID!) {
              webhookSubscriptionDelete(id: $id) {
                userErrors { field message }
                deletedWebhookSubscriptionId
              }
            }`,
            variables: { id: action.id },
            path: 'webhookSubscriptionDelete',
          })
          const real = errors.filter((m) => !isBenignWebhookAlreadyTaken(m))
          const ok = real.length === 0
          if (!ok) {
            this.logger.warn(`Shopify webhookSubscriptionDelete ${action.topic}: ${real.join(' | ')}`)
          }
          results.push({ topic: action.topic, ok, errors: real, action: 'delete' })
          continue
        }

        if (action.op === 'update') {
          const errors = await this.shopifyWebhookMutation(graphqlUrl, creds.accessToken, {
            query: `mutation($id: ID!, $callbackUrl: URL!) {
              webhookSubscriptionUpdate(id: $id, webhookSubscription: { callbackUrl: $callbackUrl }) {
                userErrors { field message }
                webhookSubscription { id }
              }
            }`,
            variables: { id: action.id, callbackUrl: action.callbackUrl },
            path: 'webhookSubscriptionUpdate',
          })
          const real = errors.filter((m) => !isBenignWebhookAlreadyTaken(m))
          if (real.length === 0) {
            results.push({ topic: action.topic, ok: true, errors: errors.length ? errors : [], action: 'update' })
            continue
          }
          // Fallback delete + create si update refuse
          this.logger.warn(
            `Shopify webhookSubscriptionUpdate ${action.topic}: ${real.join(' | ')} — fallback delete+create`,
          )
          await this.shopifyWebhookMutation(graphqlUrl, creds.accessToken, {
            query: `mutation($id: ID!) {
              webhookSubscriptionDelete(id: $id) {
                userErrors { field message }
                deletedWebhookSubscriptionId
              }
            }`,
            variables: { id: action.id },
            path: 'webhookSubscriptionDelete',
          })
          const createErrors = await this.shopifyWebhookMutation(graphqlUrl, creds.accessToken, {
            query: `mutation($topic: WebhookSubscriptionTopic!, $callbackUrl: URL!) {
              webhookSubscriptionCreate(topic: $topic, webhookSubscription: { callbackUrl: $callbackUrl, format: JSON }) {
                userErrors { field message }
                webhookSubscription { id }
              }
            }`,
            variables: { topic: action.topic, callbackUrl: action.callbackUrl },
            path: 'webhookSubscriptionCreate',
          })
          const createReal = createErrors.filter((m) => !isBenignWebhookAlreadyTaken(m))
          const ok = createReal.length === 0
          if (!ok) {
            this.logger.warn(`Shopify webhookSubscriptionCreate ${action.topic}: ${createReal.join(' | ')}`)
          }
          results.push({
            topic: action.topic,
            ok,
            errors: ok && createErrors.length ? createErrors : createReal,
            action: 'update',
          })
          continue
        }

        // create
        const createErrors = await this.shopifyWebhookMutation(graphqlUrl, creds.accessToken, {
          query: `mutation($topic: WebhookSubscriptionTopic!, $callbackUrl: URL!) {
            webhookSubscriptionCreate(topic: $topic, webhookSubscription: { callbackUrl: $callbackUrl, format: JSON }) {
              userErrors { field message }
              webhookSubscription { id }
            }
          }`,
          variables: { topic: action.topic, callbackUrl: action.callbackUrl },
          path: 'webhookSubscriptionCreate',
        })
        const createReal = createErrors.filter((m) => !isBenignWebhookAlreadyTaken(m))
        const ok = createReal.length === 0
        if (!ok) {
          this.logger.warn(`Shopify webhookSubscriptionCreate ${action.topic}: ${createReal.join(' | ')}`)
        }
        results.push({
          topic: action.topic,
          ok,
          errors: ok && createErrors.length ? createErrors : createReal,
          action: 'create',
        })
      } catch (err) {
        if (isProviderAuthError(err)) {
          await this.connections.recordAuthFailure(connection.id, err.message)
          throw err
        }
        const message = err instanceof Error ? err.message : String(err)
        this.logger.warn(`Shopify webhook sync ${action.op} ${action.topic}: ${message}`)
        results.push({ topic: action.topic, ok: false, errors: [message], action: action.op })
      }
    }

    const topicResults = SHOPIFY_WEBHOOK_TOPICS.map((topic) => {
      const related = results.filter((r) => r.topic === topic)
      if (!related.length) return { topic, ok: false, errors: ['aucune action'] }
      const failed = related.filter((r) => !r.ok)
      if (failed.length) {
        return {
          topic,
          ok: false,
          errors: failed.flatMap((r) => r.errors),
          action: related.find((r) => r.action === 'update' || r.action === 'create' || r.action === 'keep')?.action,
        }
      }
      const primary =
        related.find((r) => r.action === 'keep' || r.action === 'update' || r.action === 'create') ?? related[0]
      return { topic, ok: true, errors: primary.errors ?? [], action: primary.action }
    })

    const failed = topicResults.filter((r) => !r.ok)
    if (failed.length) {
      const summary = failed
        .map((r) => `${r.topic}: ${r.errors.join('; ') || 'échec'}`)
        .join(' | ')
        .slice(0, 2000)
      await this.connections.markError(connection.id, summary)
    } else {
      await this.connections.setLastRegisteredCallbackUrl(connection.id, callbackUrl)
      const current = await this.connections.getById(connection.id)
      if (
        current &&
        (current.status === 'ERROR' ||
          (current.lastError && /webhook|ORDERS_|APP_UNINSTALLED|protected customer/i.test(current.lastError)))
      ) {
        await this.connections.markConnected(connection.id)
      }
    }

    return { callbackUrl, results: topicResults }
  }

  private async shopifyWebhookMutation(
    graphqlUrl: string,
    accessToken: string,
    args: { query: string; variables: Record<string, unknown>; path: string },
  ): Promise<string[]> {
    const res = await fetch(graphqlUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Shopify-Access-Token': accessToken,
      },
      body: JSON.stringify({ query: args.query, variables: args.variables }),
    })
    if (res.status === 401 || res.status === 403) {
      throw new ProviderAuthError(`Shopify ${res.status}`, res.status)
    }
    const json = (await res.json()) as {
      errors?: Array<{ message?: string }>
      data?: Record<string, { userErrors?: Array<{ message?: string }> } | null | undefined>
    }
    const gqlErrors = (json.errors ?? []).map((e) => e.message ?? 'GraphQL error').filter(Boolean)
    const userErrors = (json.data?.[args.path]?.userErrors ?? []).map((e) => e.message ?? '').filter(Boolean)
    if (!res.ok && !gqlErrors.length && !userErrors.length) {
      return [`HTTP ${res.status}`]
    }
    return [...gqlErrors, ...userErrors]
  }

  /**
   * Fetch paginé GraphQL (cursors) jusqu’à épuisement. Respecte throttleStatus / 429 Retry-After.
   */
  async fetchOrdersSince(connection: AppConnection, since: Date): Promise<NormalizedOrder[]> {
    const creds = this.crypto.decryptJson<ShopifyCredentials>(connection.credentialsEnc)
    if (!creds.accessToken || !creds.shop) return []

    const graphqlUrl = this.adminApiUrl(creds.shop, 'graphql.json')
    const query = buildOrdersSearchQuery(since)
    const collected: unknown[] = []
    let cursor: string | null = null
    let hasNext = true
    let pages = 0
    const maxPages = 500

    while (hasNext && pages < maxPages) {
      pages += 1
      const { page, retryAfterSec } = await this.fetchOrdersGraphqlPage({
        graphqlUrl,
        accessToken: creds.accessToken,
        query,
        cursor,
      })
      await respectShopifyThrottle({
        throttleStatus: page.throttleStatus,
        retryAfterSec,
      })
      collected.push(...page.orders)
      hasNext = page.hasNextPage
      cursor = page.endCursor
      if (hasNext) await sleepMs(50)
    }

    return normalizeFetchedOrders(collected)
  }

  private async fetchOrdersGraphqlPage(args: {
    graphqlUrl: string
    accessToken: string
    query: string
    cursor: string | null
  }): Promise<{ page: ReturnType<typeof mapGraphqlOrdersPage>; retryAfterSec: number | null }> {
    let attempt = 0
    while (attempt < 6) {
      attempt += 1
      const res = await fetch(args.graphqlUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Shopify-Access-Token': args.accessToken,
        },
        body: JSON.stringify({
          query: ORDERS_BULK_QUERY,
          variables: {
            cursor: args.cursor,
            query: args.query,
            first: SHOPIFY_ORDERS_PAGE_SIZE,
          },
        }),
      })
      if (res.status === 401 || res.status === 403) {
        throw new ProviderAuthError(`Shopify ${res.status}`, res.status)
      }
      if (res.status === 429) {
        const retryAfter = Number(res.headers.get('retry-after') || '2')
        await respectShopifyThrottle({
          throttleStatus: null,
          retryAfterSec: Number.isFinite(retryAfter) ? retryAfter : 2,
        })
        continue
      }
      if (!res.ok) {
        throw new BadRequestException(`Shopify orders GraphQL HTTP ${res.status}`)
      }
      const json = (await res.json()) as Parameters<typeof mapGraphqlOrdersPage>[0] & {
        errors?: Array<{ message?: string }>
      }
      if (json.errors?.length) {
        const msg = json.errors.map((e) => e.message).filter(Boolean).join('; ')
        if (/throttl/i.test(msg)) {
          await sleepMs(2000 * attempt)
          continue
        }
        throw new BadRequestException(msg || 'Shopify GraphQL orders error')
      }
      return { page: mapGraphqlOrdersPage(json), retryAfterSec: null }
    }
    throw new BadRequestException('Shopify orders GraphQL: trop de retries (429)')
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
    const secret = this.config.get<string>(OAUTH_STATE_SECRET)?.trim()
    if (!secret) {
      throw new BadRequestException(`${OAUTH_STATE_SECRET} manquant — le serveur ne peut pas signer l’état OAuth.`)
    }
    return secret
  }

  private publicApiUrl() {
    if (this.publicApi) return this.publicApi.getBaseUrl()
    return (
      this.config.get<string>('PUBLIC_API_URL')?.replace(/\/$/, '') ||
      this.config.get<string>('BACKEND_PUBLIC_URL')?.replace(/\/$/, '') ||
      'http://localhost:5001'
    )
  }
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
