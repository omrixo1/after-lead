import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common'
import { ConnectionRequestStatus, type AppConnection } from '@prisma/client'

import { findShopifyLookalike, parseShopifyShopDomain } from '@afterlead/shared'

import { apiMessage } from '../../common/api-text'
import { PrismaService } from '../../prisma/prisma.service'
import { AppRegistry } from './app-registry'
import {
  demandPublicApiBase,
  isProdSupabaseDatabase,
  rewriteInstallUrlHost,
  shouldBlockMarkReadyOnNonProdApi,
} from './connection-request-public-api'
import { ConnectionsService } from './connections.service'
import { PublicApiUrlService } from './public-api-url.service'
import { expectedWebhookCallbackUrl } from './webhook-routing'
import {
  buildStableInstallUrl,
  hashInstallToken,
  installLinkExpiresAt,
  issueInstallTokenPlain,
} from './install-link-token'
import { NotificationsService } from './notifications.service'
import { buildConnectionStates } from './connection-states'
import { buildMerchantConnectionCard } from './merchant-connection.view'
import { ShopifyAdapter } from '../providers/shopify/shopify.adapter'
import { resolveShopifyScopesCsv } from '../providers/shopify/shopify-scopes'

const ACTIVE_STATUSES: ConnectionRequestStatus[] = [
  ConnectionRequestStatus.REQUESTED,
  ConnectionRequestStatus.IN_PROGRESS,
  ConnectionRequestStatus.READY_TO_INSTALL,
]

export function normalizeShopifyShopDomain(raw: string): string {
  const parsed = parseShopifyShopDomain(raw)
  if (!parsed.ok) {
    throw new BadRequestException(
      apiMessage(parsed.reason === 'required' ? 'apps.myshopifyDomainRequired' : 'apps.invalidShopifyDomain'),
    )
  }
  return parsed.shop
}

@Injectable()
export class ConnectionRequestsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly connections: ConnectionsService,
    private readonly registry: AppRegistry,
    private readonly notifications: NotificationsService,
    private readonly publicApi: PublicApiUrlService,
  ) {}

  /** Vue marchand pour un provider — cartes santé sans receipts / topics / diagnostics. */
  async merchantView(tenantId: string, provider: string) {
    const connections = await this.prisma.appConnection.findMany({
      where: { tenantId, provider },
      orderBy: { updatedAt: 'desc' },
    })
    const connection =
      connections.find((c) => c.status === 'CONNECTED') ??
      connections.find((c) => c.status === 'ERROR') ??
      connections[0] ??
      null
    const activeRequests = await this.prisma.connectionRequest.findMany({
      where: {
        tenantId,
        provider,
        status: { in: ACTIVE_STATUSES },
      },
      orderBy: { createdAt: 'desc' },
    })
    const connectedShops = new Set(
      connections
        .filter((c) => c.status === 'CONNECTED')
        .map((c) => c.externalAccountId.toLowerCase()),
    )
    const request =
      activeRequests.find((r) => !connectedShops.has(r.externalAccountId.toLowerCase())) ??
      activeRequests[0] ??
      null
    const stores = await Promise.all(
      connections.map(async (c) => {
        const counts = await this.connectionStats(c)
        return buildMerchantConnectionCard(c, counts)
      }),
    )
    const store = stores.find((s) => s.id === connection?.id) ?? stores[0] ?? null

    const activeInstallUrl =
      request?.status === ConnectionRequestStatus.READY_TO_INSTALL
        ? this.displayInstallUrl(request.installUrl)
        : null

    if (connection?.status === 'CONNECTED') {
      return {
        state: 'CONNECTED' as const,
        request: request ? this.serializeRequest(request) : null,
        store,
        stores,
        connection: null,
        connections: [],
        installUrl: activeInstallUrl,
        stats: null,
      }
    }
    if (connection?.status === 'ERROR') {
      return {
        state: 'ERROR' as const,
        request: request ? this.serializeRequest(request) : null,
        store,
        stores,
        connection: null,
        connections: [],
        installUrl: activeInstallUrl,
        stats: null,
      }
    }
    if (connection?.status === 'DISCONNECTED') {
      const prepPending =
        request?.status === ConnectionRequestStatus.REQUESTED ||
        request?.status === ConnectionRequestStatus.IN_PROGRESS
      const storesAdjusted = stores.map((s) =>
        s.id === connection.id && prepPending
          ? {
              ...s,
              needsReconnect: false,
              healthMessage: apiMessage('apps.reconnectNeedsTeam').message,
            }
          : s,
      )
      const storeAdjusted =
        store?.id === connection.id && prepPending
          ? {
              ...store,
              needsReconnect: false,
              healthMessage: apiMessage('apps.reconnectNeedsTeam').message,
            }
          : store
      return {
        state: 'DISCONNECTED' as const,
        request: request ? this.serializeRequest(request) : null,
        store: storeAdjusted,
        stores: storesAdjusted,
        connection: null,
        connections: [],
        installUrl: activeInstallUrl,
        stats: null,
      }
    }
    if (request?.status === ConnectionRequestStatus.READY_TO_INSTALL || connection?.status === 'PENDING') {
      const installUrl = this.displayInstallUrl(request?.installUrl)
      return {
        state: 'READY_TO_INSTALL' as const,
        request: request ? this.serializeRequest(request) : null,
        store: null,
        stores,
        connection: null,
        connections: [],
        installUrl,
        stats: null,
      }
    }
    if (request?.status === ConnectionRequestStatus.IN_PROGRESS) {
      return {
        state: 'IN_PROGRESS' as const,
        request: this.serializeRequest(request),
        store: null,
        stores,
        connection: null,
        connections: [],
        stats: null,
      }
    }
    if (request) {
      return {
        state: 'REQUESTED' as const,
        request: this.serializeRequest(request),
        store: null,
        stores,
        connection: null,
        connections: [],
        stats: null,
      }
    }
    return {
      state: 'NOT_REQUESTED' as const,
      request: null,
      store: null,
      stores,
      connection: null,
      connections: [],
      stats: null,
    }
  }

  async createRequest(input: {
    tenantId: string
    userId: string
    provider: string
    externalAccountId: string
    contactPhone?: string
    acknowledgeLookalike?: boolean
  }) {
    if (input.provider !== 'shopify') {
      throw new BadRequestException(apiMessage('apps.requestsShopifyOnly'))
    }
    const shop = normalizeShopifyShopDomain(input.externalAccountId)

    const ownedElsewhere = await this.prisma.appConnection.findFirst({
      where: {
        provider: 'shopify',
        externalAccountId: shop,
        tenantId: { not: input.tenantId },
        status: { in: ['CONNECTED', 'PENDING'] },
      },
      select: { id: true },
    })
    if (ownedElsewhere) {
      throw new ConflictException(apiMessage('apps.shopCannotConnect'))
    }

    const activeElsewhere = await this.prisma.connectionRequest.findFirst({
      where: {
        provider: 'shopify',
        externalAccountId: shop,
        tenantId: { not: input.tenantId },
        status: { in: ACTIVE_STATUSES },
      },
      select: { id: true, tenantId: true },
    })
    if (activeElsewhere) {
      throw new ConflictException(apiMessage('apps.shopCannotConnect'))
    }

    const alreadyInWorkspace = await this.prisma.appConnection.findFirst({
      where: {
        tenantId: input.tenantId,
        provider: 'shopify',
        externalAccountId: shop,
      },
    })
    if (alreadyInWorkspace?.status === 'CONNECTED') {
      throw new BadRequestException(apiMessage('apps.shopAlreadyConnected'))
    }
    if (alreadyInWorkspace) {
      throw new ConflictException(apiMessage('apps.shopAlreadyInWorkspace'))
    }

    const active = await this.prisma.connectionRequest.findFirst({
      where: {
        tenantId: input.tenantId,
        provider: 'shopify',
        externalAccountId: shop,
        status: { in: ACTIVE_STATUSES },
      },
    })
    if (active) {
      throw new ConflictException(apiMessage('apps.requestAlreadyPending'))
    }

    if (!input.acknowledgeLookalike) {
      const [tenantConnections, tenantRequests] = await Promise.all([
        this.prisma.appConnection.findMany({
          where: { tenantId: input.tenantId, provider: 'shopify' },
          select: { externalAccountId: true },
        }),
        this.prisma.connectionRequest.findMany({
          where: {
            tenantId: input.tenantId,
            provider: 'shopify',
            status: { in: [...ACTIVE_STATUSES, ConnectionRequestStatus.COMPLETED] },
          },
          select: { externalAccountId: true },
        }),
      ])
      const lookalike = findShopifyLookalike(shop, [
        ...tenantConnections.map((c) => c.externalAccountId),
        ...tenantRequests.map((r) => r.externalAccountId),
      ])
      if (lookalike) {
        throw new ConflictException(
          apiMessage('apps.shopLookalike', { entered: shop, existing: lookalike }),
        )
      }
    }

    const created = await this.prisma.connectionRequest.create({
      data: {
        tenantId: input.tenantId,
        provider: 'shopify',
        externalAccountId: shop,
        requestedById: input.userId,
        contactPhone: input.contactPhone?.trim() || null,
        status: ConnectionRequestStatus.REQUESTED,
      },
      include: { tenant: { select: { name: true, slug: true } } },
    })

    await this.notifications.notifyPlatformAdmins({
      type: 'connection_request.created',
      title: 'Nouvelle demande Shopify',
      body: `${created.tenant.name} demande la connexion de ${shop}.`,
      href: `/requests/${created.id}`,
      meta: { requestId: created.id, tenantId: created.tenantId, shop },
      emailSubject: `[After Lead] Demande Shopify — ${shop}`,
    })

    return this.serializeRequest(created)
  }

  async cancelRequest(tenantId: string, provider: string, userId: string) {
    const active = await this.prisma.connectionRequest.findFirst({
      where: {
        tenantId,
        provider,
        status: { in: [ConnectionRequestStatus.REQUESTED, ConnectionRequestStatus.IN_PROGRESS] },
      },
      orderBy: { createdAt: 'desc' },
    })
    if (!active) throw new NotFoundException(apiMessage('apps.noCancellableRequest'))
    if (active.status === ConnectionRequestStatus.READY_TO_INSTALL) {
      throw new ForbiddenException(apiMessage('apps.requestAlreadyReady'))
    }
    const updated = await this.prisma.connectionRequest.update({
      where: { id: active.id },
      data: {
        status: ConnectionRequestStatus.CANCELLED,
        cancelledAt: new Date(),
      },
    })
    void userId
    return this.serializeRequest(updated)
  }

  async listAdmin(filters?: { status?: ConnectionRequestStatus }) {
    const rows = await this.prisma.connectionRequest.findMany({
      where: filters?.status ? { status: filters.status } : undefined,
      orderBy: { createdAt: 'desc' },
      take: 200,
      include: {
        tenant: { select: { id: true, name: true, slug: true } },
        requestedBy: { select: { id: true, email: true, fullName: true } },
      },
    })
    return rows.map((r) => ({
      ...this.serializeRequest(r),
      tenant: r.tenant,
      requestedBy: r.requestedBy,
    }))
  }

  countOpen() {
    return this.prisma.connectionRequest.count({
      where: {
        status: {
          in: [ConnectionRequestStatus.REQUESTED, ConnectionRequestStatus.IN_PROGRESS],
        },
      },
    })
  }

  async getAdmin(id: string) {
    const row = await this.prisma.connectionRequest.findUnique({
      where: { id },
      include: {
        tenant: { select: { id: true, name: true, slug: true } },
        requestedBy: { select: { id: true, email: true, fullName: true, phone: true } },
        connection: true,
      },
    })
    if (!row) throw new NotFoundException(apiMessage('apps.requestNotFound'))
    const setup = this.shopifySetupMeta()
    const conflicts = await this.prisma.connectionRequest.findMany({
      where: {
        provider: row.provider,
        externalAccountId: row.externalAccountId,
        id: { not: row.id },
        status: { in: ACTIVE_STATUSES },
      },
      select: {
        id: true,
        tenantId: true,
        status: true,
        tenant: { select: { name: true, slug: true } },
      },
      take: 10,
    })
    return {
      ...this.serializeRequest(row),
      tenant: row.tenant,
      requestedBy: row.requestedBy,
      connection: row.connection ? this.connections.toPublic(row.connection) : null,
      setup,
      whatsappMessage: this.whatsappMessage(
        row.externalAccountId,
        this.displayInstallUrl(row.installUrl),
      ),
      conflicts,
    }
  }

  async markInProgress(id: string) {
    const row = await this.requireRequest(id)
    if (row.status !== ConnectionRequestStatus.REQUESTED && row.status !== ConnectionRequestStatus.IN_PROGRESS) {
      throw new BadRequestException(apiMessage('apps.incompatibleStatus'))
    }
    const updated = await this.prisma.connectionRequest.update({
      where: { id },
      data: { status: ConnectionRequestStatus.IN_PROGRESS },
    })
    return this.serializeRequest(updated)
  }

  async reject(id: string, reason?: string) {
    const row = await this.requireRequest(id)
    if (!ACTIVE_STATUSES.includes(row.status)) {
      throw new BadRequestException(apiMessage('apps.requestAlreadyClosed'))
    }
    const updated = await this.prisma.connectionRequest.update({
      where: { id },
      data: {
        status: ConnectionRequestStatus.REJECTED,
        rejectReason: reason?.trim() || null,
        cancelledAt: new Date(),
      },
    })
    await this.notifications.notifyTenantManagers(row.tenantId, {
      type: 'connection_request.rejected',
      title: 'Demande Shopify refusée',
      body: reason?.trim()
        ? `Votre demande pour ${row.externalAccountId} a été refusée : ${reason.trim()}`
        : `Votre demande pour ${row.externalAccountId} a été refusée. Contactez le support.`,
      href: '/app/settings/canaux',
      emailSubject: 'After Lead — demande Shopify',
    })
    return this.serializeRequest(updated)
  }

  /** Enregistre les credentials Shopify depuis la demande → READY_TO_INSTALL. */
  async registerFromRequest(
    id: string,
    body: {
      clientId: string
      clientSecret: string
      name?: string
      protectedCustomerDataRequested?: boolean
    },
  ) {
    this.assertCanIssueInstallLink()
    const row = await this.requireRequest(id)
    if (
      row.status !== ConnectionRequestStatus.REQUESTED &&
      row.status !== ConnectionRequestStatus.IN_PROGRESS &&
      row.status !== ConnectionRequestStatus.READY_TO_INSTALL
    ) {
      throw new BadRequestException(apiMessage('apps.requestNotEligibleRegister'))
    }
    if (body.protectedCustomerDataRequested !== true) {
      throw new BadRequestException(apiMessage('apps.protectedCustomerDataRequired'))
    }
    const clientId = body.clientId?.trim()
    const clientSecret = body.clientSecret?.trim()
    if (!clientId || !clientSecret) throw new BadRequestException(apiMessage('apps.clientIdSecretRequired'))

    const adapter = this.registry.get('shopify') as ShopifyAdapter
    const result = await adapter.connect({
      tenantId: row.tenantId,
      name: body.name?.trim() || row.externalAccountId,
      externalAccountId: row.externalAccountId,
      credentials: {
        clientId,
        clientSecret,
        shop: row.externalAccountId,
        mode: 'oauth',
      },
      settings: {
        frontendPath: '/app/settings/canaux',
        connectionRequestId: row.id,
      },
    })

    const issued = await this.issueStableInstallLink(row.id, result.connection.id)
    const updated = issued.request

    await this.notifications.notifyTenantManagers(row.tenantId, {
      type: 'connection_request.ready',
      title: 'Shopify prêt à installer',
      body: `Votre boutique ${row.externalAccountId} est prête. Ouvrez Réglages → Canaux et cliquez sur Installer.`,
      href: '/app/settings/canaux',
      meta: { requestId: row.id, installUrl: issued.installUrl },
      emailSubject: 'After Lead — installez Shopify',
    })

    return {
      request: this.serializeRequest(updated),
      connectionId: result.connection.id,
      installUrl: issued.installUrl,
      installTokenExpiresAt: issued.expiresAt.toISOString(),
      whatsappMessage: this.whatsappMessage(row.externalAccountId, issued.installUrl),
    }
  }

  /** Régénère le token opaque (lien stable) — admin. */
  async regenerateInstallLink(id: string) {
    this.assertCanIssueInstallLink()
    const row = await this.requireRequest(id)
    if (row.status !== ConnectionRequestStatus.READY_TO_INSTALL) {
      throw new BadRequestException(apiMessage('apps.regenOnlyWhenReady'))
    }
    if (!row.connectionId) throw new BadRequestException(apiMessage('apps.noConnectionForRequest'))
    const issued = await this.issueStableInstallLink(row.id, row.connectionId)
    return {
      request: this.serializeRequest(issued.request),
      installUrl: issued.installUrl,
      installTokenExpiresAt: issued.expiresAt.toISOString(),
      whatsappMessage: this.whatsappMessage(row.externalAccountId, issued.installUrl),
    }
  }

  /**
   * Reconnexion marchand après disconnect / token invalide.
   * - Credentials app présents → lien stable frais (READY_TO_INSTALL), même AppConnection.
   * - Credentials absents → rouvre/crée une demande REQUESTED pour l’admin (Demandes).
   */
  async beginMerchantReconnect(
    tenantId: string,
    connectionId: string,
    userId?: string,
  ): Promise<
    | { installUrl: string; needsAdminPrep: false }
    | { needsAdminPrep: true; message: string }
  > {
    const connection = await this.connections.getOwned(tenantId, connectionId)
    if (connection.provider !== 'shopify') {
      throw new BadRequestException(apiMessage('apps.reconnectShopifyOnly'))
    }

    if (!this.connections.hasAppCredentials(connection)) {
      await this.reopenOrCreateAdminRequest({
        tenantId,
        shop: connection.externalAccountId,
        connectionId: connection.id,
        userId,
      })
      return {
        needsAdminPrep: true,
        ...apiMessage('apps.reconnectNeedsTeam'),
      }
    }

    const installUrl = await this.ensureReadyInstallLinkForConnection(connection, userId)
    return { installUrl, needsAdminPrep: false }
  }

  /**
   * Rouvre une demande COMPLETED/CANCELLED/REJECTED en REQUESTED, ou crée une nouvelle.
   * COMPLETED ne bloque jamais une reconnexion.
   */
  async reopenOrCreateAdminRequest(args: {
    tenantId: string
    shop: string
    connectionId: string
    userId?: string
  }) {
    const shop = normalizeShopifyShopDomain(args.shop)
    const active = await this.prisma.connectionRequest.findFirst({
      where: {
        tenantId: args.tenantId,
        provider: 'shopify',
        externalAccountId: shop,
        status: { in: ACTIVE_STATUSES },
      },
      orderBy: { createdAt: 'desc' },
    })
    if (active) {
      if (active.connectionId !== args.connectionId) {
        await this.prisma.connectionRequest.update({
          where: { id: active.id },
          data: { connectionId: args.connectionId },
        })
      }
      return active
    }

    const latest = await this.prisma.connectionRequest.findFirst({
      where: {
        tenantId: args.tenantId,
        provider: 'shopify',
        externalAccountId: shop,
      },
      orderBy: { createdAt: 'desc' },
    })

    const reopenable =
      latest &&
      (latest.status === ConnectionRequestStatus.COMPLETED ||
        latest.status === ConnectionRequestStatus.CANCELLED ||
        latest.status === ConnectionRequestStatus.REJECTED)

    const requestedById = args.userId ?? latest?.requestedById
    if (!requestedById) {
      throw new BadRequestException(
        apiMessage('apps.cannotCreateReconnectNoUser'),
      )
    }

    const row = reopenable
      ? await this.prisma.connectionRequest.update({
          where: { id: latest!.id },
          data: {
            status: ConnectionRequestStatus.REQUESTED,
            connectionId: args.connectionId,
            installUrl: null,
            installTokenHash: null,
            installTokenExpiresAt: null,
            completedAt: null,
            cancelledAt: null,
            rejectReason: null,
            readyAt: null,
            requestedById,
          },
          include: { tenant: { select: { name: true } } },
        })
      : await this.prisma.connectionRequest.create({
          data: {
            tenantId: args.tenantId,
            provider: 'shopify',
            externalAccountId: shop,
            connectionId: args.connectionId,
            requestedById,
            status: ConnectionRequestStatus.REQUESTED,
          },
          include: { tenant: { select: { name: true } } },
        })

    await this.notifications.notifyPlatformAdmins({
      type: 'connection_request.created',
      title: 'Reconnexion Shopify à préparer',
      body: `${row.tenant.name} demande la reconnexion de ${shop} (credentials app manquants).`,
      href: `/requests/${row.id}`,
      meta: { requestId: row.id, tenantId: row.tenantId, shop, reconnect: true },
      emailSubject: `[After Lead] Reconnexion Shopify — ${shop}`,
    })

    return row
  }

  /** Émet un lien stable frais et passe la demande en READY_TO_INSTALL (réutilise COMPLETED). */
  async ensureReadyInstallLinkForConnection(
    connection: AppConnection,
    userId?: string,
  ): Promise<string> {
    const shop = normalizeShopifyShopDomain(connection.externalAccountId)
    let request = await this.prisma.connectionRequest.findFirst({
      where: {
        tenantId: connection.tenantId,
        provider: 'shopify',
        connectionId: connection.id,
        externalAccountId: shop,
      },
      orderBy: { createdAt: 'desc' },
    })
    if (!request) {
      request = await this.prisma.connectionRequest.findFirst({
        where: {
          tenantId: connection.tenantId,
          provider: 'shopify',
          externalAccountId: shop,
        },
        orderBy: { createdAt: 'desc' },
      })
    }
    if (request && request.externalAccountId !== shop) {
      request = null
    }

    if (!request) {
      if (!userId) {
        throw new BadRequestException(
          apiMessage('apps.cannotCreateReconnectLinkNoUser'),
        )
      }
      request = await this.prisma.connectionRequest.create({
        data: {
          tenantId: connection.tenantId,
          provider: 'shopify',
          externalAccountId: shop,
          connectionId: connection.id,
          requestedById: userId,
          status: ConnectionRequestStatus.REQUESTED,
        },
      })
    } else if (request.connectionId !== connection.id) {
      request = await this.prisma.connectionRequest.update({
        where: { id: request.id },
        data: { connectionId: connection.id },
      })
    }

    const issued = await this.issueStableInstallLink(request.id, connection.id)
    return issued.installUrl
  }

  /**
   * Valide le token opaque et renvoie une authorize URL Shopify fraîche (nouveau state).
   */
  async beginInstallFromStableToken(
    plainToken: string,
  ): Promise<
    | { authorizeUrl: string }
    | { error: string; status: number; messageCode?: string; messageParams?: Record<string, string | number> }
  > {
    const token = plainToken?.trim()
    if (!token) {
      const _m = apiMessage('apps.installLinkInvalid')
      return { error: _m.message, messageCode: _m.messageCode, status: 400 }
    }
    const hash = hashInstallToken(token)
    const row = await this.prisma.connectionRequest.findFirst({
      where: { installTokenHash: hash },
      include: { connection: true },
    })
    if (!row || !row.installTokenHash) {
      const _m = apiMessage('apps.installLinkExpiredOrInvalid')
      return { error: _m.message, messageCode: _m.messageCode, status: 410 }
    }
    if (!row.installTokenExpiresAt || row.installTokenExpiresAt.getTime() < Date.now()) {
      const _m = apiMessage('apps.installLinkExpired')
      return { error: _m.message, messageCode: _m.messageCode, status: 410 }
    }
    if (row.status !== ConnectionRequestStatus.READY_TO_INSTALL) {
      const _m = apiMessage('apps.requestNoLongerReady')
      return { error: _m.message, messageCode: _m.messageCode, status: 409 }
    }
    if (!row.connection) {
      const _m = apiMessage('apps.connectionNotFoundForRequest')
      return { error: _m.message, messageCode: _m.messageCode, status: 404 }
    }
    const adapter = this.registry.get('shopify') as ShopifyAdapter
    try {
      const authorizeUrl = await adapter.refreshAuthorizeUrl(row.connection)
      return { authorizeUrl }
    } catch (err) {
      if (err instanceof Error && err.message) {
        return { error: err.message, status: 500 }
      }
      const _m = apiMessage('apps.cannotStartInstall')
      return { error: _m.message, messageCode: _m.messageCode, status: 500 }
    }
  }

  private async issueStableInstallLink(requestId: string, connectionId: string) {
    this.assertCanIssueInstallLink()
    const plain = issueInstallTokenPlain()
    const hash = hashInstallToken(plain)
    const expiresAt = installLinkExpiresAt()
    const installUrl = buildStableInstallUrl(this.publicApiBase(), plain)
    const request = await this.prisma.connectionRequest.update({
      where: { id: requestId },
      data: {
        status: ConnectionRequestStatus.READY_TO_INSTALL,
        connectionId,
        installUrl,
        installTokenHash: hash,
        installTokenExpiresAt: expiresAt,
        readyAt: new Date(),
      },
    })
    return { request, installUrl, expiresAt, plainToken: plain }
  }

  private publicApiBase() {
    return demandPublicApiBase(this.publicApi.getBaseUrl())
  }

  private displayInstallUrl(installUrl: string | null | undefined) {
    if (!installUrl) return null
    if (!isProdSupabaseDatabase()) return installUrl
    return rewriteInstallUrlHost(installUrl, this.publicApiBase())
  }

  private assertCanIssueInstallLink() {
    if (shouldBlockMarkReadyOnNonProdApi(this.publicApi.getBaseUrl())) {
      throw new BadRequestException(apiMessage('apps.markReadyFromProdAdmin'))
    }
  }

  async completeForConnection(connectionId: string) {
    const active = await this.prisma.connectionRequest.findFirst({
      where: {
        connectionId,
        status: { in: [...ACTIVE_STATUSES, ConnectionRequestStatus.READY_TO_INSTALL] },
      },
    })
    if (!active) {
      // Fallback: match by shop domain + tenant
      const conn = await this.prisma.appConnection.findUnique({ where: { id: connectionId } })
      if (!conn) return null
      const byShop = await this.prisma.connectionRequest.findFirst({
        where: {
          tenantId: conn.tenantId,
          provider: conn.provider,
          externalAccountId: conn.externalAccountId,
          status: { in: ACTIVE_STATUSES },
        },
      })
      if (!byShop) return null
      return this.prisma.connectionRequest.update({
        where: { id: byShop.id },
        data: {
          status: ConnectionRequestStatus.COMPLETED,
          connectionId: conn.id,
          completedAt: new Date(),
          installTokenHash: null,
          installTokenExpiresAt: null,
        },
      })
    }
    return this.prisma.connectionRequest.update({
      where: { id: active.id },
      data: {
        status: ConnectionRequestStatus.COMPLETED,
        completedAt: new Date(),
        installTokenHash: null,
        installTokenExpiresAt: null,
      },
    })
  }

  /**
   * Badges connexion pour tous les providers du registre :
   * boutiques (AppConnection), transporteurs (CarrierAccount), fulfillment (Shipper).
   */
  async catalogStates(tenantId: string) {
    const providers = this.registry.catalog().map((c) => c.key)
    const [apps, requests, carriers, fulfillments] = await Promise.all([
      this.prisma.appConnection.findMany({
        where: { tenantId, provider: { in: providers } },
        orderBy: { updatedAt: 'desc' },
        select: {
          provider: true,
          status: true,
          name: true,
          lastSyncAt: true,
          authFailureCount: true,
        },
      }),
      this.prisma.connectionRequest.findMany({
        where: {
          tenantId,
          provider: { in: providers },
          status: { in: ACTIVE_STATUSES },
        },
        orderBy: { createdAt: 'desc' },
        select: { provider: true, status: true },
      }),
      this.prisma.carrierAccount.findMany({
        where: { tenantId, carrierKey: { in: providers } },
        orderBy: { updatedAt: 'desc' },
        select: { carrierKey: true, name: true, active: true, updatedAt: true, credentialsEnc: true },
      }),
      this.prisma.fulfillmentAccount.findMany({
        where: { tenantId, provider: { in: providers } },
        select: {
          provider: true,
          status: true,
          name: true,
          serviceMode: true,
          lastProductSyncAt: true,
          lastStockSyncAt: true,
          lastReconcileAt: true,
        },
      }),
    ])

    return buildConnectionStates({
      providers,
      apps,
      requests,
      carriers: carriers.map((c) => ({
        carrierKey: c.carrierKey,
        name: c.name,
        active: c.active,
        updatedAt: c.updatedAt,
        hasCredentials: Boolean(c.credentialsEnc),
      })),
      fulfillments,
    })
  }

  shopifySetupMeta() {
    const api = this.publicApiBase()
    const scopes = resolveShopifyScopesCsv(process.env.SHOPIFY_SCOPES)
    return {
      publicApiUrl: api,
      appUrl: `${api}/apps/shopify/install`,
      redirectUrl: `${api}/apps/shopify/callback`,
      webhookUrl: expectedWebhookCallbackUrl(api, 'shopify'),
      scopes,
      webhookTopics: [
        'orders/create',
        'orders/updated',
        'orders/cancelled',
        'products/create',
        'products/update',
        'products/delete',
        'app/uninstalled',
      ],
      complianceWebhookUrls: {
        customersDataRequest: `${api}/webhooks/shopify/compliance/customers-data-request`,
        customersRedact: `${api}/webhooks/shopify/compliance/customers-redact`,
        shopRedact: `${api}/webhooks/shopify/compliance/shop-redact`,
      },
      checklist: [
        'Créer une app dans le Dev Dashboard After Lead (org « After Lead ») : « After Lead – {Client} »',
        'Renseigner App URL et Redirect URL (ci-dessous)',
        'Configurer les 3 URLs compliance GDPR (ci-dessous) dans la version Dev Dashboard',
        'Ajouter les scopes, puis Release a version (publier une version — obligatoire après tout changement d’URL ou de scopes)',
        'Distribution → Custom → domaine xxx.myshopify.com du client (store domain) → générer le lien (obligatoire hors org)',
        'IP allowlist : 217.76.50.105 lorsque la boutique l’exige',
        'OBLIGATOIRE avant « Marquer prêt » — requis pour les apps custom créées après le 10 déc. 2026 : Dev Dashboard → app → Settings → Access requests → Protected customer data → Manage → niveau 1 + niveau 2 (Name, Email, Phone, Address) → Request access',
        'Le client clique Install — aucun compte staff client requis côté After Lead',
      ],
    }
  }

  whatsappMessage(shop: string, installUrl: string | null | undefined) {
    const link = installUrl?.trim() || '(lien à venir)'
    return `Bonjour,\n\nVotre connexion Shopify (${shop}) est prête.\n\n1. Ouvrez ce lien : ${link}\n2. Cliquez sur « Installer » dans Shopify.\n\nEnsuite vos commandes arriveront automatiquement dans After Lead.\n\nL’équipe After Lead`
  }

  private async requireRequest(id: string) {
    const row = await this.prisma.connectionRequest.findUnique({ where: { id } })
    if (!row) throw new NotFoundException(apiMessage('apps.requestNotFound'))
    return row
  }

  private serializeRequest(row: {
    id: string
    tenantId: string
    provider: string
    externalAccountId: string
    status: ConnectionRequestStatus
    requestedById: string
    contactPhone: string | null
    notes: string | null
    rejectReason: string | null
    installUrl: string | null
    connectionId: string | null
    createdAt: Date
    updatedAt: Date
    readyAt: Date | null
    completedAt: Date | null
    cancelledAt: Date | null
  }) {
    return {
      id: row.id,
      tenantId: row.tenantId,
      provider: row.provider,
      externalAccountId: row.externalAccountId,
      status: row.status,
      requestedById: row.requestedById,
      contactPhone: row.contactPhone,
      notes: row.notes,
      rejectReason: row.rejectReason,
      installUrl: this.displayInstallUrl(row.installUrl),
      connectionId: row.connectionId,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      readyAt: row.readyAt?.toISOString() ?? null,
      completedAt: row.completedAt?.toISOString() ?? null,
      cancelledAt: row.cancelledAt?.toISOString() ?? null,
    }
  }

  private async connectionStats(connection: AppConnection) {
    const start = new Date()
    start.setHours(0, 0, 0, 0)
    const [ordersToday, ordersTotal, productsSynced] = await Promise.all([
      this.prisma.order.count({
        where: { connectionId: connection.id, createdAt: { gte: start } },
      }),
      this.prisma.order.count({ where: { connectionId: connection.id } }),
      this.prisma.channelProduct.count({
        where: { connectionId: connection.id },
      }),
    ])
    return { ordersToday, ordersTotal, productsSynced }
  }
}
