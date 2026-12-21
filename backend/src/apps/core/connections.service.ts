import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common'
import { AppConnectionStatus, Prisma, type AppConnection } from '@prisma/client'

import { rewriteShopifyProtectedCustomerDataError } from '@afterlead/shared'

import { apiMessage } from '../../common/api-text'
import {
  JOB_TIMESTAMP_THROTTLE_MS,
  isTimestampStale,
} from '../../common/throttle-timestamp'
import { readTenantArchiveMeta } from '../../common/tenant/tenant-archive'
import { PrismaService } from '../../prisma/prisma.service'
import { serializeConnection, serializeConnections, type PublicAppConnection } from './connection-serializer'
import {
  LAST_RECONCILE_MISSED_COUNT_KEY,
  WEBHOOK_DELIVERY_FAILED_KEY,
} from './connection-sync-health'
import { CredentialsCryptoService } from './credentials-crypto'
import { NotificationsService } from './notifications.service'
import {
  shopifyOfflineTokenKind,
  shopifyReconnectRequired,
  type ShopifyOfflineCredentials,
} from '../providers/shopify/shopify-offline-token'

@Injectable()
export class ConnectionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CredentialsCryptoService,
    private readonly notifications: NotificationsService,
  ) {}

  encryptCredentials(credentials: Record<string, unknown>) {
    return this.crypto.encryptJson(credentials)
  }

  decryptCredentials<T extends Record<string, unknown> = Record<string, unknown>>(connection: {
    credentialsEnc: string
  }) {
    return this.crypto.decryptJson<T>(connection.credentialsEnc)
  }

  async listForTenant(tenantId: string, provider?: string): Promise<PublicAppConnection[]> {
    const rows = await this.prisma.appConnection.findMany({
      where: {
        tenantId,
        ...(provider ? { provider } : {}),
      },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        tenantId: true,
        provider: true,
        name: true,
        externalAccountId: true,
        status: true,
        lastSyncAt: true,
        lastWebhookAt: true,
        lastReconciledAt: true,
        lastError: true,
        lastBootResyncError: true,
        authFailureCount: true,
        settings: true,
        credentialsEnc: true,
        createdAt: true,
        updatedAt: true,
        _count: { select: { orders: true } },
      },
    })
    const start = new Date()
    start.setHours(0, 0, 0, 0)
    const todayGroups =
      rows.length === 0
        ? []
        : await this.prisma.order.groupBy({
            by: ['connectionId'],
            where: { connectionId: { in: rows.map((r) => r.id) }, createdAt: { gte: start } },
            _count: { _all: true },
          })
    const todayById = new Map(todayGroups.map((g) => [g.connectionId, g._count._all]))
    return serializeConnections(
      rows.map((r) => {
        const { credentialsEnc, ...rest } = r
        return {
          ...rest,
          ordersToday: todayById.get(r.id) ?? 0,
          ...this.shopifyPublicFlags(r.provider, credentialsEnc, r.lastError),
        }
      }),
    )
  }

  async getOwned(tenantId: string, connectionId: string) {
    const row = await this.prisma.appConnection.findUnique({
      where: { id: connectionId },
    })
    if (!row) throw new NotFoundException(apiMessage('inventory.connectionNotFound'))
    if (row.tenantId !== tenantId) {
      throw new ForbiddenException(apiMessage('apps.connectionOtherWorkspace'))
    }
    return row
  }

  async getById(connectionId: string) {
    const row = await this.prisma.appConnection.findUnique({ where: { id: connectionId } })
    if (!row) throw new NotFoundException(apiMessage('inventory.connectionNotFound'))
    return row
  }

  /**
   * True when `otherTenantId` is the connection's workspace, or a workspace merged into it (an install link /
   * OAuth state signed before the merge stays valid: same connection id, same store).
   */
  async isSameOrMergedTenant(connectionTenantId: string, otherTenantId: string): Promise<boolean> {
    if (connectionTenantId === otherTenantId) return true
    const other = await this.prisma.tenant.findUnique({
      where: { id: otherTenantId },
      select: { appearanceDefaults: true },
    })
    return readTenantArchiveMeta(other?.appearanceDefaults)?.mergedIntoTenantId === connectionTenantId
  }

  async createPending(args: {
    tenantId: string
    provider: string
    name: string
    externalAccountId: string
    credentials: Record<string, unknown>
    settings?: Record<string, unknown>
    status?: AppConnectionStatus
  }) {
    const provider = args.provider.trim().toLowerCase()
    const externalAccountId = args.externalAccountId.trim().toLowerCase()
    if (!externalAccountId) throw new BadRequestException(apiMessage('common.required', { field: 'externalAccountId' }))

    const existing = await this.prisma.appConnection.findUnique({
      where: { provider_externalAccountId: { provider, externalAccountId } },
    })
    if (existing && existing.tenantId !== args.tenantId) {
      throw new ConflictException(apiMessage('apps.externalAccountLinkedOther'))
    }

    const credentialsEnc = this.encryptCredentials(args.credentials)
    const settings = (args.settings ?? {}) as Prisma.InputJsonValue

    if (existing) {
      return this.prisma.appConnection.update({
        where: { id: existing.id },
        data: {
          name: args.name,
          credentialsEnc,
          settings,
          status: args.status ?? 'PENDING',
          lastError: null,
          authFailureCount: 0,
        },
      })
    }

    return this.prisma.appConnection.create({
      data: {
        tenantId: args.tenantId,
        provider,
        name: args.name,
        externalAccountId,
        credentialsEnc,
        settings,
        status: args.status ?? 'PENDING',
      },
    })
  }

  async markConnected(
    connectionId: string,
    patch?: { name?: string; credentials?: Record<string, unknown>; settings?: Record<string, unknown> },
  ) {
    return this.prisma.appConnection.update({
      where: { id: connectionId },
      data: {
        status: 'CONNECTED',
        lastError: null,
        authFailureCount: 0,
        ...(patch?.name ? { name: patch.name } : {}),
        ...(patch?.credentials ? { credentialsEnc: this.encryptCredentials(patch.credentials) } : {}),
        ...(patch?.settings ? { settings: patch.settings as Prisma.InputJsonValue } : {}),
      },
    })
  }

  /** Met à jour credentials/settings sans forcer CONNECTED (ré-auth depuis ERROR). */
  async patchCredentials(
    connectionId: string,
    patch: { credentials?: Record<string, unknown>; settings?: Record<string, unknown> },
  ) {
    return this.prisma.appConnection.update({
      where: { id: connectionId },
      data: {
        ...(patch.credentials ? { credentialsEnc: this.encryptCredentials(patch.credentials) } : {}),
        ...(patch.settings ? { settings: patch.settings as Prisma.InputJsonValue } : {}),
      },
    })
  }

  async markError(connectionId: string, message: string) {
    return this.prisma.appConnection.update({
      where: { id: connectionId },
      data: {
        status: 'ERROR',
        lastError: (rewriteShopifyProtectedCustomerDataError(message) ?? message).slice(0, 2000),
      },
    })
  }

  /** Enregistre lastError sans changer le status (échecs GraphQL ponctuels). */
  async noteLastError(connectionId: string, message: string) {
    return this.prisma.appConnection.update({
      where: { id: connectionId },
      data: {
        lastError: (rewriteShopifyProtectedCustomerDataError(message) ?? message).slice(0, 2000),
      },
    })
  }

  async recordAuthFailure(connectionId: string, message = 'Authentification fournisseur refusée (401)') {
    const row = await this.prisma.appConnection.findUnique({
      where: { id: connectionId },
      include: { tenant: { select: { name: true, id: true } } },
    })
    if (!row) return null
    const next = row.authFailureCount + 1
    const updated = await this.prisma.appConnection.update({
      where: { id: connectionId },
      data: {
        authFailureCount: next,
        lastError: message.slice(0, 2000),
        ...(next >= 3 ? { status: 'ERROR' as const } : {}),
      },
    })
    if (next === 1 || next === 3) {
      await this.notifications
        .notifyPlatformAdminsDeduped({
          type: 'shopify_auth_failure',
          title: `Auth Shopify ${row.externalAccountId}`,
          body: `${row.tenant.name}: ${message.slice(0, 400)} (échecs=${next})`,
          href: `/merchants/${row.tenantId}`,
          meta: { connectionId: row.id, authFailureCount: next, tenantId: row.tenantId },
          emailSubject:
            next >= 3
              ? `[After Lead] Shopify token invalide — ${row.externalAccountId}`
              : undefined,
        })
        .catch(() => undefined)
    }
    return updated
  }

  async clearAuthFailures(connectionId: string) {
    return this.prisma.appConnection.update({
      where: { id: connectionId },
      data: { authFailureCount: 0, lastError: null },
    })
  }

  async touchSync(connectionId: string) {
    const row = await this.prisma.appConnection.findUnique({
      where: { id: connectionId },
      select: { id: true, lastSyncAt: true, lastError: true, authFailureCount: true },
    })
    if (!row) return null
    const now = new Date()
    const data: {
      lastSyncAt?: Date
      lastError?: null
      authFailureCount?: number
    } = {}
    if (isTimestampStale(row.lastSyncAt, JOB_TIMESTAMP_THROTTLE_MS, now)) {
      data.lastSyncAt = now
    }
    if (row.lastError != null) data.lastError = null
    if (row.authFailureCount !== 0) data.authFailureCount = 0
    if (Object.keys(data).length === 0) return row
    return this.prisma.appConnection.update({
      where: { id: connectionId },
      data,
    })
  }

  async setLastRegisteredCallbackUrl(connectionId: string, callbackUrl: string) {
    return this.prisma.appConnection.update({
      where: { id: connectionId },
      data: { lastRegisteredCallbackUrl: callbackUrl },
    })
  }

  /**
   * CONNECTED Shopify connections whose registered callback differs from the one expected for
   * them (shared URL, or their own URL once migrated to per-connection routing).
   */
  async listConnectedShopifyNeedingWebhookResync(expectedUrlFor: (c: AppConnection) => string) {
    const rows = await this.prisma.appConnection.findMany({
      where: { provider: 'shopify', status: 'CONNECTED' },
      orderBy: { updatedAt: 'asc' },
    })
    return rows.filter(
      (c) =>
        c.lastRegisteredCallbackUrl !== expectedUrlFor(c) ||
        Boolean(c.lastBootResyncError),
    )
  }

  async setDisconnected(connectionId: string) {
    const row = await this.prisma.appConnection.update({
      where: { id: connectionId },
      data: { status: 'DISCONNECTED', lastError: null },
    })
    return serializeConnection(row)
  }

  /**
   * Suppression définitive d’une connexion jamais utilisée (0 commande).
   * Nettoie demandes, canal vide, mappings et receipts (cascade connexion).
   */
  async purgeUnusedConnection(
    tenantId: string,
    connectionId: string,
    audit: { description: string; userId?: string | null },
  ) {
    const connection = await this.getOwned(tenantId, connectionId)
    const orderCount = await this.prisma.order.count({
      where: { tenantId, connectionId },
    })
    if (orderCount > 0) {
      throw new ConflictException(apiMessage('apps.connectionHasOrders'))
    }

    const channel = await this.prisma.salesChannel.findFirst({
      where: { tenantId, connectionId },
    })
    if (channel) {
      const channelOrders = await this.prisma.order.count({
        where: { tenantId, salesChannelId: channel.id },
      })
      if (channelOrders > 0) {
        throw new ConflictException(apiMessage('apps.connectionHasOrders'))
      }
      if (channel.isDefault) {
        throw new BadRequestException(apiMessage('apps.connectionChannelIsDefault'))
      }
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.connectionRequest.deleteMany({
        where: {
          tenantId,
          OR: [
            { connectionId },
            {
              provider: connection.provider,
              externalAccountId: connection.externalAccountId,
            },
          ],
        },
      })
      if (channel) {
        await tx.salesChannel.delete({ where: { id: channel.id } })
      }
      await tx.appConnection.delete({ where: { id: connectionId } })
      await tx.auditLog.create({
        data: {
          tenantId,
          userId: audit.userId ?? null,
          actorUserId: audit.userId ?? null,
          action: 'shopify.connection.deleted',
          description: audit.description,
          entityType: 'AppConnection',
          entityId: connectionId,
          targetType: 'AppConnection',
          targetId: connectionId,
          entityRef: connection.externalAccountId,
          category: 'integrations',
          metadata: {
            provider: connection.provider,
            shop: connection.externalAccountId,
            previousStatus: connection.status,
            channelId: channel?.id ?? null,
          },
        },
      })
    })

    return { ok: true as const, id: connectionId, shop: connection.externalAccountId }
  }

  async markReconciled(connectionId: string, at: Date) {
    const row = await this.prisma.appConnection.findUnique({
      where: { id: connectionId },
      select: {
        id: true,
        lastSyncAt: true,
        lastReconcileError: true,
        lastError: true,
        authFailureCount: true,
      },
    })
    if (!row) return null
    const data: {
      lastReconciledAt: Date
      lastSyncAt?: Date
      lastReconcileError?: null
      lastError?: null
      authFailureCount?: number
    } = { lastReconciledAt: at }
    // Watermark always moves; lastSyncAt is display-only and throttled to 5 min.
    if (isTimestampStale(row.lastSyncAt, JOB_TIMESTAMP_THROTTLE_MS, at)) {
      data.lastSyncAt = at
    }
    if (row.lastReconcileError != null) data.lastReconcileError = null
    if (row.lastError != null) data.lastError = null
    if (row.authFailureCount !== 0) data.authFailureCount = 0
    return this.prisma.appConnection.update({
      where: { id: connectionId },
      data,
    })
  }

  /**
   * Persist last-reconcile miss count (and optional delivery-failure flag) without
   * rewriting other settings keys written concurrently.
   */
  async recordReconcileSyncHealth(
    connectionId: string,
    health: { missedByWebhook: number; webhookDeliveryFailed?: boolean },
  ) {
    const missed = Math.max(0, Math.floor(health.missedByWebhook) || 0)
    const patch: Record<string, unknown> = { [LAST_RECONCILE_MISSED_COUNT_KEY]: missed }
    if (typeof health.webhookDeliveryFailed === 'boolean') {
      patch[WEBHOOK_DELIVERY_FAILED_KEY] = health.webhookDeliveryFailed
    }
    // tenant-scope-ignore: keyed by connection primary key (jobs / reconcile path)
    await this.prisma.$executeRaw`
      UPDATE "AppConnection"
      SET settings = COALESCE(settings, '{}'::jsonb) || ${JSON.stringify(patch)}::jsonb,
          "updatedAt" = NOW()
      WHERE id = ${connectionId}
    `
  }

  async setReconcileError(connectionId: string, message: string) {
    const truncated = message.slice(0, 2000)
    // Skip the write when the stored error text is already identical.
    // tenant-scope-ignore: keyed by connection primary key (jobs / reconcile path)
    return this.prisma.appConnection.updateMany({
      where: {
        id: connectionId,
        OR: [{ lastReconcileError: null }, { lastReconcileError: { not: truncated } }],
      },
      data: { lastReconcileError: truncated },
    })
  }

  async touchWebhookAt(connectionId: string) {
    return this.prisma.appConnection.update({
      where: { id: connectionId },
      data: { lastWebhookAt: new Date() },
    })
  }

  async setBootResyncError(connectionId: string, message: string | null) {
    return this.prisma.appConnection.update({
      where: { id: connectionId },
      data: {
        lastBootResyncError: message
          ? (rewriteShopifyProtectedCustomerDataError(message) ?? message).slice(0, 2000)
          : null,
      },
    })
  }

  /**
   * Retire accessToken (+ oauthState) des credentials chiffrés (disconnect / uninstall).
   * Conserve toujours clientId / clientSecret (nécessaires pour réinstaller).
   */
  async wipeAccessToken(connectionId: string) {
    const row = await this.prisma.appConnection.findUnique({ where: { id: connectionId } })
    if (!row) return null
    let creds: Record<string, unknown>
    try {
      creds = this.crypto.decryptJson(row.credentialsEnc)
    } catch {
      return this.setDisconnected(connectionId)
    }
    const {
      accessToken: _drop,
      refreshToken: _rt,
      accessTokenExpiresAt: _ae,
      refreshTokenExpiresAt: _re,
      refreshRejected: _rr,
      oauthState: _o,
      ...rest
    } = creds
    return this.prisma.appConnection.update({
      where: { id: connectionId },
      data: {
        status: 'DISCONNECTED',
        lastError: null,
        authFailureCount: 0,
        credentialsEnc: this.encryptCredentials(rest),
      },
    })
  }

  /** True si clientId + clientSecret sont présents (réinstall possible sans admin). */
  hasAppCredentials(connection: { credentialsEnc: string }): boolean {
    try {
      const creds = this.crypto.decryptJson<{ clientId?: string; clientSecret?: string }>(
        connection.credentialsEnc,
      )
      return Boolean(creds.clientId?.trim() && creds.clientSecret?.trim())
    } catch {
      return false
    }
  }

  toPublic(row: Parameters<typeof serializeConnection>[0]): PublicAppConnection {
    const flags = this.shopifyPublicFlags(
      row.provider,
      typeof row.credentialsEnc === 'string' ? row.credentialsEnc : undefined,
      row.lastError,
    )
    const { credentialsEnc: _enc, ...rest } = row
    return serializeConnection({ ...rest, ...flags })
  }

  private shopifyPublicFlags(
    provider: string,
    credentialsEnc: string | undefined,
    lastError: string | null,
  ): { shopifyOfflineToken: 'expiring' | 'legacy' | null; shopifyReconnectRequired: boolean } {
    if (provider !== 'shopify' || !credentialsEnc) {
      return { shopifyOfflineToken: null, shopifyReconnectRequired: false }
    }
    try {
      const creds = this.crypto.decryptJson<ShopifyOfflineCredentials>(credentialsEnc)
      return {
        shopifyOfflineToken: shopifyOfflineTokenKind(creds),
        shopifyReconnectRequired:
          shopifyReconnectRequired(creds) || /reconnexion requise/i.test(lastError ?? ''),
      }
    } catch {
      return { shopifyOfflineToken: null, shopifyReconnectRequired: false }
    }
  }

  async assertTenantOwnsExternal(tenantId: string, provider: string, externalAccountId: string) {
    const row = await this.prisma.appConnection.findUnique({
      where: {
        provider_externalAccountId: {
          provider,
          externalAccountId: externalAccountId.trim().toLowerCase(),
        },
      },
    })
    if (!row) return null
    if (row.tenantId !== tenantId) {
      throw new ForbiddenException(apiMessage('apps.externalAccountOtherTenant'))
    }
    return row
  }

  async findByProviderAccount(provider: string, externalAccountId: string) {
    return this.prisma.appConnection.findUnique({
      where: {
        provider_externalAccountId: {
          provider,
          externalAccountId: externalAccountId.trim().toLowerCase(),
        },
      },
    })
  }

  async listRecentReceipts(
    tenantId: string,
    connectionId: string,
    take = 30,
    opts?: { includePayload?: boolean },
  ) {
    await this.getOwned(tenantId, connectionId)
    return this.prisma.webhookReceipt.findMany({
      where: { connectionId },
      orderBy: { createdAt: 'desc' },
      take,
      select: {
        id: true,
        eventId: true,
        topic: true,
        status: true,
        attempts: true,
        lastError: true,
        createdAt: true,
        processedAt: true,
        ...(opts?.includePayload ? { payload: true } : {}),
      },
    })
  }

  /** Remet un receipt DEAD/FAILED en file (platform). */
  async retryReceipt(tenantId: string, connectionId: string, receiptId: string) {
    await this.getOwned(tenantId, connectionId)
    const receipt = await this.prisma.webhookReceipt.findFirst({
      where: { id: receiptId, connectionId },
    })
    if (!receipt) throw new NotFoundException(apiMessage('apps.receiptNotFound'))
    if (receipt.status !== 'DEAD' && receipt.status !== 'FAILED') {
      throw new BadRequestException(apiMessage('apps.receiptRetryOnlyDeadFailed'))
    }
    return this.prisma.webhookReceipt.update({
      where: { id: receiptId },
      data: { status: 'PENDING', attempts: 0, lastError: null, processedAt: null },
      select: {
        id: true,
        eventId: true,
        topic: true,
        status: true,
        attempts: true,
        lastError: true,
        createdAt: true,
        processedAt: true,
      },
    })
  }
}
