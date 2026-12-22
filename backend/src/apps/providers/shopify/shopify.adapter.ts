import { BadRequestException, Inject, Injectable, Logger, Optional, forwardRef } from '@nestjs/common'
import type { AppConnection } from '@prisma/client'
import { createHmac, randomBytes } from 'crypto'

import { ConfigService } from '@nestjs/config'

import { apiMessage, apiReasonFromError } from '../../../common/api-text'
import type {
  AppAdapter,
  AppCatalogMeta,
  ConnectInput,
  ConnectResult,
  HeadersMap,
  WebhookEventMeta,
} from '../../core/app-adapter.interface'
import { buildCapabilities, headerValue } from '../../core/app-adapter.interface'
import type { ExternalLocation } from '../../core/provider-catalog.types'
import {
  shopifyFetchAvailableByLocation,
  shopifyFetchAvailableSum,
  shopifyFetchLocations,
  shopifySetAvailableQuantity,
  shopifyUpdateInventoryItemSku,
} from './shopify-inventory'
import { ConnectionsService } from '../../core/connections.service'
import { CredentialsCryptoService } from '../../core/credentials-crypto'
import { PublicApiUrlService } from '../../core/public-api-url.service'
import type { NormalizedOrder } from '../../core/normalized-order'
import { buildOAuthState, OAuthStateError, verifyOAuthState } from '../../core/oauth-state'
import { isProviderAuthError, ProviderAuthError } from '../../core/provider-auth-error'
import { mapShopifyOrder } from './shopify-mapper'
import {
  buildOrdersSearchQuery,
  isUtmParametersGraphqlError,
  mapGraphqlOrdersPage,
  normalizeFetchedOrders,
  ORDERS_BULK_QUERY,
  ORDERS_BULK_QUERY_NO_UTM,
  respectShopifyThrottle,
  SHOPIFY_ORDERS_PAGE_SIZE,
  sleepMs,
} from './shopify-orders-fetch'
import { type ShopifyCredentials, verifyShopifyHmac } from './shopify-verify'
import {
  usesConnectionWebhookRoute,
  WEBHOOK_ROUTING_CONNECTION,
  WEBHOOK_ROUTING_SETTING,
  expectedWebhookCallbackUrl,
} from '../../core/webhook-routing'
import {
  isShopifyGraphqlError,
  shopifyGraphqlRequest,
  ShopifyGraphqlError,
  type ShopifyGraphqlResponse,
} from './shopify-graphql'
import {
  missingShopifyScopes,
  parseShopifyScopes,
  resolveShopifyScopesCsv,
} from './shopify-scopes'
import { ShopifyLogoSyncService } from './shopify-logo-sync.service'
import { getExternalWebhookMutationBlockReason } from '../../../common/external-webhook-guard'
import { rewriteShopifyProtectedCustomerDataError } from '@afterlead/shared'

import { readShopifyErrorResponse } from './shopify-http-error'
import { ShopifyOfflineTokenService } from './shopify-offline-token.service'
import {
  applyShopifyTokenResponse,
  isNonExpiringTokenRejected,
  SHOPIFY_RECONNECT_REQUIRED_MESSAGE,
  type ShopifyTokenEndpointResponse,
} from './shopify-offline-token'
import {
  isBenignWebhookAlreadyTaken,
  planShopifyWebhookSync,
  SHOPIFY_WEBHOOK_TOPICS,
  type ShopifyWebhookSyncAction,
} from './shopify-webhook-sync'

function shopifyFacingWebhookError(message: string): string {
  return rewriteShopifyProtectedCustomerDataError(message) ?? message
}

export const OAUTH_STATE_SECRET = 'OAUTH_STATE_SECRET'

/** Jest / NODE_ENV=test — jamais d’appels Shopify réels (revoke / delete webhooks). */
export function isShopifyTestRuntime(): boolean {
  return Boolean(process.env.JEST_WORKER_ID) || process.env.NODE_ENV === 'test'
}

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
  readonly description =
    'Vos commandes et produits Shopify arrivent automatiquement dans After Lead.'
  readonly capabilities = buildCapabilities({
    orders: { webhooks: true, reconcile: true, cancel: false },
    catalog: { sync: true, webhooks: true },
    inventory: { read: true, webhooks: true, write: true },
    locations: true,
    fulfillment: { push: false },
    abandonedCarts: false,
    gdpr: true,
  })

  private readonly logger = new Logger(ShopifyAdapter.name)

  constructor(
    private readonly connections: ConnectionsService,
    private readonly crypto: CredentialsCryptoService,
    private readonly config: ConfigService,
    @Optional() private readonly publicApi?: PublicApiUrlService,
    @Optional()
    @Inject(forwardRef(() => ShopifyLogoSyncService))
    private readonly logoSync?: ShopifyLogoSyncService,
    @Optional() private readonly tokens?: ShopifyOfflineTokenService,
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
      section: 'store',
      group: 'channel',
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
    if (!shop) throw new BadRequestException(apiMessage('apps.shopifyDomainRequired'))

    const mode = input.credentials?.mode === 'webhook_secret' ? 'webhook_secret' : 'oauth'
    if (mode === 'webhook_secret') {
      const webhookSecret = String(input.credentials?.webhookSecret ?? '').trim()
      if (!webhookSecret) throw new BadRequestException(apiMessage('apps.webhookSecretDevRequired'))
      const connection = await this.connections.createPending({
        tenantId: input.tenantId,
        provider: this.key,
        name: input.name?.trim() || shop,
        externalAccountId: shop,
        credentials: { webhookSecret, shop, mode },
        settings: { mode, [WEBHOOK_ROUTING_SETTING]: WEBHOOK_ROUTING_CONNECTION },
        status: 'CONNECTED',
      })
      return { connection }
    }

    const clientId = String(input.credentials?.clientId ?? '').trim()
    const clientSecret = String(input.credentials?.clientSecret ?? '').trim()
    if (!clientId || !clientSecret) {
      throw new BadRequestException(apiMessage('apps.shopifyClientCredsRequired'))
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
      settings: { mode: 'oauth', frontendPath, [WEBHOOK_ROUTING_SETTING]: WEBHOOK_ROUTING_CONNECTION },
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
      throw new BadRequestException(apiMessage('apps.shopifyClientCredsMissing'))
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
  ): Promise<{ authorizeUrl: string } | { error: string; status: number; messageCode?: string; messageParams?: Record<string, string | number> }> {
    const shop = String(Array.isArray(query.shop) ? query.shop[0] : query.shop ?? '')
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//, '')
      .replace(/\/$/, '')
    const hmac = String(Array.isArray(query.hmac) ? query.hmac[0] : query.hmac ?? '')
    if (!shop || !hmac) {
      {
        const _m = apiMessage('apps.shopifyParamsIncomplete')
        return { error: _m.message, messageCode: _m.messageCode, status: 400 }
      }
    }

    const connection = await this.connections.findByProviderAccount(this.key, shop)
    if (!connection) {
      {
        const _m = apiMessage('apps.shopifyShopNotRegistered', { shop })
        return {
          error: _m.message,
          messageCode: _m.messageCode,
          ...( _m.messageParams ? { messageParams: _m.messageParams } : {}),
          status: 404,
        }
      }
    }

    let creds: ShopifyCredentials & { oauthState?: string }
    try {
      creds = this.crypto.decryptJson<ShopifyCredentials & { oauthState?: string }>(connection.credentialsEnc)
    } catch {
      {
        const _m = apiMessage('apps.connectionCredsUnreadable')
        return { error: _m.message, messageCode: _m.messageCode, status: 500 }
      }
    }
    if (!creds.clientId || !creds.clientSecret) {
      {
        const _m = apiMessage('apps.shopifyClientCredsMissing')
        return { error: _m.message, messageCode: _m.messageCode, status: 400 }
      }
    }

    if (!verifyShopifyOAuthQuery(query, creds.clientSecret)) {
      {
        const _m = apiMessage('apps.shopifyHmacInvalid')
        return { error: _m.message, messageCode: _m.messageCode, status: 401 }
      }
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
    return resolveShopifyScopesCsv(this.config.get<string>('SHOPIFY_SCOPES'))
  }

  /**
   * Ré-autorisation OAuth (nouveaux scopes) sans passer la connexion en PENDING.
   * Régénère le state puis renvoie l’authorize URL Shopify.
   */
  async beginReauthorize(connection: AppConnection): Promise<{ authorizeUrl: string }> {
    if (connection.provider !== 'shopify') {
      throw new BadRequestException(apiMessage('apps.reauthShopifyOnlyShort'))
    }
    const creds = this.crypto.decryptJson<ShopifyCredentials & { oauthState?: string }>(
      connection.credentialsEnc,
    )
    if (!creds.clientId || !creds.clientSecret) {
      throw new BadRequestException(apiMessage('apps.shopifyClientCredsMissing'))
    }
    const shop = (creds.shop || connection.externalAccountId).toLowerCase()
    const nonce = randomBytes(16).toString('hex')
    const settings = {
      ...((connection.settings as Record<string, unknown>) ?? {}),
      mode: 'oauth',
      requiredScopes: parseShopifyScopes(this.scopesRequested()),
    }
    const credPatch = {
      credentials: {
        ...creds,
        shop,
        clientId: creds.clientId,
        clientSecret: creds.clientSecret,
        mode: 'oauth' as const,
        oauthState: nonce,
      },
      settings,
    }
    // Ne pas masquer un ERROR en CONNECTED avant le callback OAuth.
    if (connection.status === 'ERROR') {
      await this.connections.patchCredentials(connection.id, credPatch)
    } else {
      await this.connections.markConnected(connection.id, credPatch)
    }
    return {
      authorizeUrl: this.composeInstallUrl({
        shop,
        clientId: creds.clientId,
        tenantId: connection.tenantId,
        connectionId: connection.id,
        nonce,
      }),
    }
  }

  /** Lit les scopes réellement accordés via Admin GraphQL. */
  async fetchGrantedScopes(connection: AppConnection): Promise<string[]> {
    connection = await this.liveConnection(connection)
    const creds = this.crypto.decryptJson<ShopifyCredentials>(connection.credentialsEnc)
    if (!creds.accessToken || !creds.shop) return []
    const data = await this.graphql<{
      currentAppInstallation?: { accessScopes?: Array<{ handle?: string }> }
    }>(connection, {
      operation: 'currentAppInstallation',
      query: `{ currentAppInstallation { accessScopes { handle } } }`,
      shop: creds.shop,
      accessToken: creds.accessToken,
    })
    return (data.currentAppInstallation?.accessScopes ?? [])
      .map((s) => String(s.handle ?? '').trim())
      .filter(Boolean)
      .sort()
  }

  scopesStatus(connection: AppConnection): {
    grantedScopes: string[]
    requiredScopes: string[]
    missingScopes: string[]
    scopesNeedUpdate: boolean
  } {
    const settings = (connection.settings as Record<string, unknown> | null) ?? {}
    const granted = Array.isArray(settings.grantedScopes)
      ? (settings.grantedScopes as unknown[]).map(String)
      : []
    const required = Array.isArray(settings.requiredScopes)
      ? (settings.requiredScopes as unknown[]).map(String)
      : parseShopifyScopes(this.scopesRequested())
    const missing = missingShopifyScopes(granted, required.join(','))
    return {
      grantedScopes: granted,
      requiredScopes: required,
      missingScopes: missing,
      scopesNeedUpdate: missing.length > 0 || granted.length === 0,
    }
  }

  /** Admin API versions are supported ~12 months after release (quarterly `YYYY-MM`). */
  apiVersionStatus(now = new Date()): {
    version: string
    supportedUntil: string | null
    daysLeft: number | null
    state: 'ok' | 'soon' | 'expired' | 'unknown'
  } {
    const version = this.apiVersion()
    const m = /^(\d{4})-(\d{2})$/.exec(version)
    if (!m) return { version, supportedUntil: null, daysLeft: null, state: 'unknown' }
    // Estimate: released on the 1st of the version month, retired 12 months later.
    const until = new Date(Date.UTC(Number(m[1]) + 1, Number(m[2]) - 1, 1))
    const daysLeft = Math.floor((until.getTime() - now.getTime()) / 86_400_000)
    const state = daysLeft < 0 ? 'expired' : daysLeft <= 90 ? 'soon' : 'ok'
    return { version, supportedUntil: until.toISOString().slice(0, 10), daysLeft, state }
  }

  /**
   * Per-connection health: scopes (granted vs required, incl. write_inventory), webhook routing /
   * registration, API version + estimated retirement, last sync. `live` also lists the
   * subscriptions registered at Shopify (read-only call, uses this connection's own token).
   */
  async health(connection: AppConnection, opts: { live?: boolean } = {}) {
    const granted = (() => {
      const settings = (connection.settings as Record<string, unknown> | null) ?? {}
      return Array.isArray(settings.grantedScopes) ? (settings.grantedScopes as unknown[]).map(String) : []
    })()
    const required = parseShopifyScopes(this.scopesRequested())
    const missing = missingShopifyScopes(granted, required.join(','))
    const expectedCallbackUrl = this.webhookCallbackUrl(connection)
    const perConnection = usesConnectionWebhookRoute(connection.settings)
    const topics = SHOPIFY_WEBHOOK_TOPICS.map((topic) => ({ topic, registered: null as boolean | null, callbackUrl: null as string | null }))
    let liveError: string | null = null
    if (opts.live) {
      try {
        const listed = await this.listWebhookSubscriptions(connection)
        for (const row of topics) {
          const match = listed.subscriptions.find((s) => s.topic === row.topic && s.callbackUrl === expectedCallbackUrl)
          const any = listed.subscriptions.find((s) => s.topic === row.topic)
          row.registered = Boolean(match)
          row.callbackUrl = (match ?? any)?.callbackUrl ?? null
        }
      } catch (err) {
        liveError = shopifyFacingWebhookError(err instanceof Error ? err.message : String(err))
      }
    }
    const registered = connection.lastRegisteredCallbackUrl
    return {
      connectionId: connection.id,
      shop: connection.externalAccountId,
      status: connection.status,
      scopes: {
        granted,
        required,
        missing,
        writeInventory: granted.includes('write_inventory'),
        ok: missing.length === 0 && granted.length > 0,
      },
      webhooks: {
        routing: perConnection ? 'connection' : 'shared',
        expectedCallbackUrl,
        sharedCallbackUrl: expectedWebhookCallbackUrl(this.publicApiUrl(), 'shopify', null),
        lastRegisteredCallbackUrl: registered,
        registeredOk: registered === expectedCallbackUrl,
        live: opts.live === true,
        liveError,
        topics,
        lastWebhookAt: connection.lastWebhookAt?.toISOString() ?? null,
        lastBootResyncError: rewriteShopifyProtectedCustomerDataError(connection.lastBootResyncError),
      },
      apiVersion: this.apiVersionStatus(),
      sync: {
        lastSyncAt: connection.lastSyncAt?.toISOString() ?? null,
        lastReconciledAt: connection.lastReconciledAt?.toISOString() ?? null,
        lastError: rewriteShopifyProtectedCustomerDataError(connection.lastError),
        lastReconcileError: connection.lastReconcileError,
      },
    }
  }

  /**
   * Opt-in migration of an existing connection from the shared webhook URL to its own
   * `/webhooks/shopify/:connectionId` URL, then re-registers its webhooks.
   */
  async migrateToConnectionWebhooks(connection: AppConnection) {
    // Never flip the routing flag when webhook mutations are blocked (local dev on the prod DB).
    const guard = getExternalWebhookMutationBlockReason(this.publicApi?.getBaseUrl?.() ?? null)
    if (guard) throw new BadRequestException(guard)
    const updated = await this.connections.patchCredentials(connection.id, {
      settings: {
        ...((connection.settings as Record<string, unknown> | null) ?? {}),
        [WEBHOOK_ROUTING_SETTING]: WEBHOOK_ROUTING_CONNECTION,
      },
    })
    return this.registerWebhooksDetailed(updated)
  }

  oauthRedirectUri(): string {
    return `${this.publicApiUrl()}/apps/shopify/callback`
  }

  /** Shared legacy URL, or the connection's own URL once it uses per-connection routing. */
  webhookCallbackUrl(connection?: { id: string; settings?: unknown } | null): string {
    return expectedWebhookCallbackUrl(this.publicApiUrl(), 'shopify', connection)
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
    if (!shop || !code || !state || !hmac) throw new BadRequestException(apiMessage('apps.oauthCallbackIncomplete'))

    let payload
    try {
      payload = verifyOAuthState(state, this.stateSecret())
    } catch (err) {
      if (err instanceof OAuthStateError) throw new BadRequestException(err.message)
      throw err
    }

    const connection = await this.connections.getById(payload.connectionId)
    if (!(await this.connections.isSameOrMergedTenant(connection.tenantId, payload.tenantId))) {
      throw new BadRequestException(apiMessage('apps.oauthStateInvalid'))
    }
    if (connection.externalAccountId !== shop) throw new BadRequestException(apiMessage('apps.oauthShopMismatch'))
    if (connection.provider !== this.key) throw new BadRequestException(apiMessage('apps.oauthProviderInvalid'))

    const creds = this.crypto.decryptJson<ShopifyCredentials & { oauthState?: string }>(connection.credentialsEnc)
    if (!creds.oauthState || creds.oauthState !== payload.nonce) {
      throw new BadRequestException(apiMessage('apps.oauthStateUsedOrInvalid'))
    }
    if (!creds.clientSecret || !creds.clientId) throw new BadRequestException(apiMessage('apps.credentialsMissing'))

    // HMAC avant échange du code
    if (!verifyShopifyOAuthQuery(query, creds.clientSecret)) {
      throw new BadRequestException(apiMessage('apps.oauthHmacInvalid'))
    }

    const tokenRes = await fetch(`https://${shop}/admin/oauth/access_token`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: new URLSearchParams({
        client_id: creds.clientId,
        client_secret: creds.clientSecret,
        code,
        expiring: '1',
      }),
    })
    if (!tokenRes.ok) {
      const detail = await readShopifyErrorResponse(tokenRes, 'oauthAccessToken')
      this.logger.error(`Shopify ${detail.message}`)
      throw new BadRequestException(apiMessage('apps.shopifyTokenExchangeFailed'))
    }
    const tokenJson = (await tokenRes.json()) as ShopifyTokenEndpointResponse
    if (!tokenJson.access_token) throw new BadRequestException(apiMessage('apps.accessTokenMissing'))

    const { oauthState: _used, refreshRejected: _rej, ...rest } = creds
    const requiredScopes = parseShopifyScopes(this.scopesRequested())
    let grantedScopes = parseShopifyScopes(tokenJson.scope ?? '')
    const stored = applyShopifyTokenResponse(
      { ...rest, webhookSecret: creds.clientSecret },
      tokenJson,
    )
    const updated = await this.connections.markConnected(connection.id, {
      credentials: stored as Record<string, unknown>,
      settings: {
        ...((connection.settings as Record<string, unknown>) ?? {}),
        mode: 'oauth',
        frontendPath:
          ((connection.settings as Record<string, unknown> | null)?.frontendPath as string) ||
          '/app/settings/canaux',
        grantedScopes,
        requiredScopes,
        scopesSyncedAt: new Date().toISOString(),
      },
    })

    // Token is already persisted + CONNECTED. Webhook registration must not undo that.
    let webhookWarning: string | undefined
    try {
      const registered = await this.registerWebhooksDetailed(updated)
      if (!registered.results.every((r) => r.ok)) {
        webhookWarning = shopifyFacingWebhookError(
          registered.results
            .filter((r) => !r.ok)
            .map((r) => `${r.topic}: ${r.errors.join('; ') || 'échec'}`)
            .join(' | ') || 'Webhook registration failed',
        )
        await this.connections.noteLastError(updated.id, webhookWarning).catch(() => undefined)
        await this.connections.setBootResyncError(updated.id, webhookWarning).catch(() => undefined)
      } else {
        await this.connections.setBootResyncError(updated.id, null).catch(() => undefined)
      }
    } catch (err) {
      webhookWarning = shopifyFacingWebhookError(err instanceof Error ? err.message : String(err))
      this.logger.warn(`registerWebhooks after OAuth: ${webhookWarning}`)
      await this.connections.noteLastError(updated.id, webhookWarning).catch(() => undefined)
      await this.connections.setBootResyncError(updated.id, webhookWarning).catch(() => undefined)
    }
    // Fire-and-forget: Shopify Brand GraphQL logo → Tenant.logoUrl (manual Entreprise still wins).
    void this.logoSync?.refreshForConnection(updated).catch((err) => {
      this.logger.warn(
        `logo sync after OAuth: ${err instanceof Error ? err.message : String(err)}`,
      )
    })
    try {
      grantedScopes = await this.fetchGrantedScopes(updated)
      const withScopes = await this.connections.markConnected(updated.id, {
        settings: {
          ...((updated.settings as Record<string, unknown>) ?? {}),
          grantedScopes,
          requiredScopes,
          scopesSyncedAt: new Date().toISOString(),
        },
      })
      // markConnected clears lastError — restore the webhook warning so admin/merchant still see it.
      if (webhookWarning) {
        await this.connections.noteLastError(updated.id, webhookWarning).catch(() => undefined)
        await this.connections.setBootResyncError(updated.id, webhookWarning).catch(() => undefined)
      }
      return { connection: withScopes, webhookWarning }
    } catch (err) {
      this.logger.warn(
        `fetchGrantedScopes after OAuth: ${shopifyFacingWebhookError(err instanceof Error ? err.message : String(err))}`,
      )
      if (webhookWarning) {
        await this.connections.noteLastError(updated.id, webhookWarning).catch(() => undefined)
        await this.connections.setBootResyncError(updated.id, webhookWarning).catch(() => undefined)
      }
      return { connection: updated, webhookWarning }
    }
  }

  /**
   * Hygiene disconnect : delete webhooks → revoke token → wipe accessToken.
   * En Jest / NODE_ENV=test : wipe local uniquement (mocks pour tester revoke/webhooks).
   */
  async disconnect(connection: AppConnection): Promise<void> {
    let creds: ShopifyCredentials
    try {
      creds = this.crypto.decryptJson<ShopifyCredentials>(connection.credentialsEnc)
    } catch {
      await this.connections.wipeAccessToken(connection.id)
      return
    }
    if (isShopifyTestRuntime()) {
      this.logger.warn(
        'TEST GUARD: disconnect wipe-only (no Shopify revoke/webhook API in tests)',
      )
      await this.connections.wipeAccessToken(connection.id)
      return
    }
    if (creds.accessToken && creds.shop) {
      try {
        connection = await this.liveConnection(connection)
        creds = this.crypto.decryptJson<ShopifyCredentials>(connection.credentialsEnc)
      } catch (err) {
        this.logger.warn(
          `disconnect token refresh: ${err instanceof Error ? err.message : String(err)}`,
        )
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
    }
    await this.connections.wipeAccessToken(connection.id)
  }

  async deleteAllWebhookSubscriptions(connection: AppConnection): Promise<void> {
    const listed = await this.listWebhookSubscriptions(connection)
    const creds = this.crypto.decryptJson<ShopifyCredentials>(connection.credentialsEnc)
    if (!creds.accessToken || !creds.shop) return
    for (const sub of listed.subscriptions) {
      if (!sub.id) continue
      await this.shopifyWebhookMutation(connection, creds.shop, creds.accessToken, {
        operation: 'webhookSubscriptionDelete',
        query: `mutation($id: ID!) {
          webhookSubscriptionDelete(id: $id) {
            userErrors { field message }
            deletedWebhookSubscriptionId
          }
        }`,
        variables: { id: sub.id },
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
    connection = await this.liveConnection(connection)
    const creds = this.crypto.decryptJson<ShopifyCredentials>(connection.credentialsEnc)
    const expectedCallbackUrl = this.webhookCallbackUrl(connection)
    if (!creds.accessToken || !creds.shop) {
      return { expectedCallbackUrl, subscriptions: [] }
    }

    const data = await this.graphql<{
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
    }>(connection, {
      operation: 'webhookSubscriptions',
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
      shop: creds.shop,
      accessToken: creds.accessToken,
    })
    const subscriptions = (data.webhookSubscriptions?.edges ?? []).map((edge) => {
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

  /**
   * Shopify removes Admin-API webhook subscriptions after consecutive delivery
   * failures. Missing order topics after we already registered a callback is that signal.
   */
  async reportWebhookDeliveryFailure(connection: AppConnection): Promise<boolean> {
    if (!connection.lastRegisteredCallbackUrl) return false
    const listed = await this.listWebhookSubscriptions(connection)
    const expected = listed.expectedCallbackUrl || connection.lastRegisteredCallbackUrl
    const needed = ['ORDERS_CREATE', 'ORDERS_UPDATED', 'ORDERS_CANCELLED']
    return needed.some(
      (topic) =>
        !listed.subscriptions.some(
          (s) =>
            s.topic === topic &&
            (s.callbackUrl === expected || s.callbackUrl === connection.lastRegisteredCallbackUrl),
        ),
    )
  }

  async registerWebhooks(connection: AppConnection): Promise<void> {
    await this.registerWebhooksDetailed(connection)
  }

  /**
   * Aligne les webhooks Shopify sur PUBLIC_API_URL :
   * keep / update / create / delete (pas de doublons).
   * Gated: production + https://api.afterlead.io only (see external-webhook-guard).
   */
  async registerWebhooksDetailed(connection: AppConnection): Promise<{
    callbackUrl: string
    results: ShopifyWebhookRegistrationResult[]
  }> {
    const guard = getExternalWebhookMutationBlockReason(this.publicApi?.getBaseUrl?.() ?? null)
    if (guard) {
      this.logger.log(guard)
      return {
        callbackUrl: this.webhookCallbackUrl(connection),
        results: SHOPIFY_WEBHOOK_TOPICS.map((topic) => ({
          topic,
          ok: false,
          errors: [guard],
        })),
      }
    }

    this.publicApi?.assertUsableForWebhookRegistration()
    connection = await this.liveConnection(connection)
    const creds = this.crypto.decryptJson<ShopifyCredentials>(connection.credentialsEnc)
    const callbackUrl = this.webhookCallbackUrl(connection)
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
      const message = shopifyFacingWebhookError(err instanceof Error ? err.message : String(err))
      if (isProviderAuthError(err) && err.statusCode === 401) {
        await this.connections.recordAuthFailure(connection.id, message)
        await this.connections.setBootResyncError(connection.id, message)
        throw err
      }
      this.logger.warn(`Shopify listWebhookSubscriptions: ${message}`)
      await this.connections.noteLastError(connection.id, message)
      await this.connections.setBootResyncError(connection.id, message)
      if (isProviderAuthError(err)) throw err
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

    const results: ShopifyWebhookRegistrationResult[] = []

    for (const action of plan) {
      try {
        if (action.op === 'keep') {
          results.push({ topic: action.topic, ok: true, errors: [], action: 'keep' })
          continue
        }

        if (action.op === 'delete') {
          await this.shopifyWebhookMutation(connection, creds.shop, creds.accessToken, {
            operation: 'webhookSubscriptionDelete',
            query: `mutation($id: ID!) {
              webhookSubscriptionDelete(id: $id) {
                userErrors { field message }
                deletedWebhookSubscriptionId
              }
            }`,
            variables: { id: action.id },
          })
          results.push({ topic: action.topic, ok: true, errors: [], action: 'delete' })
          continue
        }

        if (action.op === 'update') {
          try {
            await this.shopifyWebhookMutation(connection, creds.shop, creds.accessToken, {
              operation: 'webhookSubscriptionUpdate',
              query: `mutation($id: ID!, $callbackUrl: URL!) {
              webhookSubscriptionUpdate(id: $id, webhookSubscription: { callbackUrl: $callbackUrl }) {
                userErrors { field message }
                webhookSubscription { id }
              }
            }`,
              variables: { id: action.id, callbackUrl: action.callbackUrl },
            })
            results.push({ topic: action.topic, ok: true, errors: [], action: 'update' })
            continue
          } catch (err) {
            if (isProviderAuthError(err)) throw err
            const message = err instanceof Error ? err.message : String(err)
            // Fallback delete + create si update refuse
            this.logger.warn(
              `Shopify webhookSubscriptionUpdate ${action.topic}: ${message} — fallback delete+create`,
            )
            await this.shopifyWebhookMutation(connection, creds.shop, creds.accessToken, {
              operation: 'webhookSubscriptionDelete',
              query: `mutation($id: ID!) {
              webhookSubscriptionDelete(id: $id) {
                userErrors { field message }
                deletedWebhookSubscriptionId
              }
            }`,
              variables: { id: action.id },
            })
            await this.shopifyWebhookMutation(connection, creds.shop, creds.accessToken, {
              operation: 'webhookSubscriptionCreate',
              query: `mutation($topic: WebhookSubscriptionTopic!, $callbackUrl: URL!) {
              webhookSubscriptionCreate(topic: $topic, webhookSubscription: { callbackUrl: $callbackUrl, format: JSON }) {
                userErrors { field message }
                webhookSubscription { id }
              }
            }`,
              variables: { topic: action.topic, callbackUrl: action.callbackUrl },
            })
            results.push({ topic: action.topic, ok: true, errors: [], action: 'update' })
            continue
          }
        }

        // create
        await this.shopifyWebhookMutation(connection, creds.shop, creds.accessToken, {
          operation: 'webhookSubscriptionCreate',
          query: `mutation($topic: WebhookSubscriptionTopic!, $callbackUrl: URL!) {
            webhookSubscriptionCreate(topic: $topic, webhookSubscription: { callbackUrl: $callbackUrl, format: JSON }) {
              userErrors { field message }
              webhookSubscription { id }
            }
          }`,
          variables: { topic: action.topic, callbackUrl: action.callbackUrl },
        })
        results.push({ topic: action.topic, ok: true, errors: [], action: 'create' })
      } catch (err) {
        if (isProviderAuthError(err)) {
          if (err.statusCode === 401) {
            await this.connections.recordAuthFailure(connection.id, err.message)
          } else {
            await this.connections.noteLastError(connection.id, shopifyFacingWebhookError(err.message))
          }
          await this.connections.setBootResyncError(connection.id, shopifyFacingWebhookError(err.message))
          throw err
        }
        const message = shopifyFacingWebhookError(err instanceof Error ? err.message : String(err))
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
      const summary = shopifyFacingWebhookError(
        failed
          .map((r) => `${r.topic}: ${r.errors.join('; ') || 'échec'}`)
          .join(' | ')
          .slice(0, 2000),
      )
      await this.connections.noteLastError(connection.id, summary)
      await this.connections.setBootResyncError(connection.id, summary)
    } else {
      await this.connections.setLastRegisteredCallbackUrl(connection.id, callbackUrl)
      await this.connections.setBootResyncError(connection.id, null)
      const current = await this.connections.getById(connection.id)
      if (
        current &&
        (current.status === 'ERROR' ||
          (current.lastError && /webhook|ORDERS_|APP_UNINSTALLED|protected customer/i.test(current.lastError)))
      ) {
        await this.connections.markConnected(connection.id)
      }
    }

    return {
      callbackUrl,
      results: topicResults.map((r) => ({
        ...r,
        errors: r.errors.map((e) => shopifyFacingWebhookError(e)),
      })),
    }
  }

  /**
   * Mutation webhook via client GraphQL unique.
   * Les userErrors « already taken » bénins sont absorbés (déjà aligné).
   */
  private async shopifyWebhookMutation(
    connection: AppConnection,
    shop: string,
    accessToken: string,
    args: { operation: string; query: string; variables: Record<string, unknown> },
  ): Promise<void> {
    try {
      await this.graphql(connection, {
        operation: args.operation,
        query: args.query,
        variables: args.variables,
        shop,
        accessToken,
      })
    } catch (err) {
      if (
        isShopifyGraphqlError(err) &&
        err.kind === 'userErrors' &&
        err.messages.length > 0 &&
        err.messages.every((m) => isBenignWebhookAlreadyTaken(m))
      ) {
        this.logger.warn(
          `Shopify ${args.operation}: userErrors bénins — ${err.messages.join(' | ')}`,
        )
        return
      }
      throw err
    }
  }

  /**
   * Fetch paginé GraphQL (cursors) jusqu’à épuisement. Respecte throttleStatus / 429 Retry-After.
   */
  async fetchOrdersSince(connection: AppConnection, since: Date): Promise<NormalizedOrder[]> {
    connection = await this.liveConnection(connection)
    const creds = this.crypto.decryptJson<ShopifyCredentials>(connection.credentialsEnc)
    if (!creds.accessToken || !creds.shop) return []

    const query = buildOrdersSearchQuery(since)
    const collected: unknown[] = []
    let cursor: string | null = null
    let hasNext = true
    let pages = 0
    const maxPages = 500

    while (hasNext && pages < maxPages) {
      pages += 1
      const { page, retryAfterSec } = await this.fetchOrdersGraphqlPage(connection, {
        shop: creds.shop,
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

  /** Une fois par process : log si on bascule OrdersSince sans UTM. */
  private static utmFallbackLogged = false

  private async fetchOrdersGraphqlPage(
    connection: AppConnection,
    args: {
      shop: string
      accessToken: string
      query: string
      cursor: string | null
    },
  ): Promise<{ page: ReturnType<typeof mapGraphqlOrdersPage>; retryAfterSec: number | null }> {
    const variables = {
      cursor: args.cursor,
      query: args.query,
      first: SHOPIFY_ORDERS_PAGE_SIZE,
    }
    type OrdersPageData = Parameters<typeof mapGraphqlOrdersPage>[0]['data']
    let result: ShopifyGraphqlResponse<OrdersPageData>
    try {
      result = await this.graphqlFull<OrdersPageData>(connection, {
        operation: 'OrdersSince',
        query: ORDERS_BULK_QUERY,
        variables,
        shop: args.shop,
        accessToken: args.accessToken,
      })
    } catch (err) {
      const messages =
        err instanceof ShopifyGraphqlError
          ? err.messages
          : err instanceof Error
            ? [err.message]
            : [String(err)]
      if (!isUtmParametersGraphqlError(messages)) throw err
      if (!ShopifyAdapter.utmFallbackLogged) {
        ShopifyAdapter.utmFallbackLogged = true
        this.logger.warn(
          `OrdersSince: utmParameters GraphQL error — continuing without UTM (${messages.join('; ')})`,
        )
      }
      result = await this.graphqlFull<OrdersPageData>(connection, {
        operation: 'OrdersSince',
        query: ORDERS_BULK_QUERY_NO_UTM,
        variables,
        shop: args.shop,
        accessToken: args.accessToken,
      })
    }
    const retryAfter = result.headers.get('Retry-After')
    return {
      page: mapGraphqlOrdersPage({
        data: result.data,
        extensions: result.extensions as
          | { cost?: { throttleStatus?: import('./shopify-orders-fetch').ShopifyThrottleStatus } }
          | undefined,
      }),
      retryAfterSec: retryAfter ? Number(retryAfter) : null,
    }
  }

  /** Client GraphQL unique — enregistre connection.lastError en cas d’échec. */
  private async graphql<T>(
    connection: AppConnection,
    args: {
      operation: string
      query: string
      variables?: Record<string, unknown>
      shop: string
      accessToken: string
    },
  ): Promise<T> {
    const full = await this.graphqlFull<T>(connection, args)
    return full.data
  }

  private async liveConnection(connection: AppConnection): Promise<AppConnection> {
    if (!this.tokens) return connection
    return this.tokens.ensureFreshConnection(connection)
  }

  private async withFreshConnection<T>(
    connection: AppConnection,
    fn: (live: AppConnection) => Promise<T>,
  ): Promise<T> {
    const live = await this.liveConnection(connection)
    try {
      return await fn(live)
    } catch (err) {
      if (this.tokens && isProviderAuthError(err) && err.statusCode === 401) {
        const retried = await this.tokens.ensureFreshConnection(live, { force: true })
        return fn(retried)
      }
      if (this.tokens && isProviderAuthError(err) && err.statusCode === 403 && isNonExpiringTokenRejected(err.message)) {
        await this.tokens.markReconnectRequired(live.id)
        throw err
      }
      throw err
    }
  }

  private async graphqlFull<T>(
    connection: AppConnection,
    args: {
      operation: string
      query: string
      variables?: Record<string, unknown>
      shop: string
      accessToken: string
    },
  ) {
    try {
      if (this.tokens) {
        return await this.tokens.runGraphql<T>(connection, {
          apiVersion: this.apiVersion(),
          operation: args.operation,
          query: args.query,
          variables: args.variables,
          logger: this.logger,
          sleep: sleepMs,
        })
      }
      return await shopifyGraphqlRequest<T>({
        shop: args.shop,
        accessToken: args.accessToken,
        apiVersion: this.apiVersion(),
        operation: args.operation,
        query: args.query,
        variables: args.variables,
        logger: this.logger,
        sleep: sleepMs,
      })
    } catch (err) {
      if (isProviderAuthError(err)) {
        const reconnect =
          /reconnexion requise/i.test(err.message) ||
          (err.statusCode === 403 && isNonExpiringTokenRejected(err.message))
        if (reconnect) {
          if (!this.tokens) {
            await this.connections
              .markError(connection.id, SHOPIFY_RECONNECT_REQUIRED_MESSAGE)
              .catch(() => undefined)
          }
        } else if (err.statusCode === 401) {
          await this.connections.recordAuthFailure(connection.id, err.message).catch(() => undefined)
        } else {
          await this.connections.noteLastError(connection.id, err.message).catch(() => undefined)
        }
        throw err
      }
      // CredentialsUndecryptableError already has the reconnect message — keep it.
      const { reason } = apiReasonFromError(err)
      const raw = reason || (err instanceof ShopifyGraphqlError || err instanceof Error ? err.message : String(err))
      // Undici's bare "fetch failed" is useless in the UI — store a clear sync error.
      // Never rewrite credentials-reconnect as « réseau Shopify ».
      const message =
        /identifiants illisibles|credentials unreadable|credentialsReconnect/i.test(raw)
          ? raw
          : /^fetch failed$/i.test(raw.trim()) || /ECONNRESET|ETIMEDOUT|ENOTFOUND|UND_ERR/i.test(raw)
            ? 'Erreur de synchronisation (réseau Shopify)'
            : raw
      if (connection.id) {
        await this.connections.noteLastError(connection.id, message).catch(() => undefined)
      }
      throw err
    }
  }

  async fetchLocations(connection: AppConnection): Promise<ExternalLocation[]> {
    return this.withFreshConnection(connection, (live) =>
      shopifyFetchLocations({
        connection: live,
        crypto: this.crypto,
        apiVersion: this.apiVersion(),
      }),
    )
  }

  async writeInventoryLevel(
    connection: AppConnection,
    args: { inventoryItemId: string; externalLocationId: string; quantity: number },
  ): Promise<void> {
    await this.withFreshConnection(connection, (live) =>
      shopifySetAvailableQuantity({
        connection: live,
        crypto: this.crypto,
        inventoryItemId: args.inventoryItemId,
        locationId: args.externalLocationId,
        quantity: args.quantity,
        apiVersion: this.apiVersion(),
      }),
    )
  }

  async writeVariantSku(
    connection: AppConnection,
    args: { inventoryItemId: string; sku: string },
  ): Promise<void> {
    await this.withFreshConnection(connection, (live) =>
      shopifyUpdateInventoryItemSku({
        connection: live,
        crypto: this.crypto,
        inventoryItemId: args.inventoryItemId,
        sku: args.sku,
        apiVersion: this.apiVersion(),
      }),
    )
  }

  async fetchInventoryAvailable(
    connection: AppConnection,
    inventoryItemId: string,
    externalLocationId?: string | null,
  ): Promise<number | null> {
    return this.withFreshConnection(connection, (live) =>
      shopifyFetchAvailableSum({
        connection: live,
        crypto: this.crypto,
        inventoryItemId,
        locationFilterId: externalLocationId,
        apiVersion: this.apiVersion(),
      }),
    )
  }

  async fetchInventoryByLocation(
    connection: AppConnection,
    inventoryItemId: string,
  ): Promise<Map<string, number>> {
    return this.withFreshConnection(connection, (live) =>
      shopifyFetchAvailableByLocation({
        connection: live,
        crypto: this.crypto,
        inventoryItemId,
        apiVersion: this.apiVersion(),
      }),
    )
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
      throw new BadRequestException(apiMessage('apps.oauthStateSecretMissing', { env: OAUTH_STATE_SECRET }))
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
