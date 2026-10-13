import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common'
import { AppConnectionStatus, Prisma } from '@prisma/client'

import { PrismaService } from '../../prisma/prisma.service'
import { serializeConnection, serializeConnections, type PublicAppConnection } from './connection-serializer'
import { CredentialsCryptoService } from './credentials-crypto'

@Injectable()
export class ConnectionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CredentialsCryptoService,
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
        lastError: true,
        authFailureCount: true,
        settings: true,
        createdAt: true,
        updatedAt: true,
        _count: { select: { orders: true } },
      },
    })
    return serializeConnections(rows)
  }

  async getOwned(tenantId: string, connectionId: string) {
    const row = await this.prisma.appConnection.findUnique({
      where: { id: connectionId },
    })
    if (!row) throw new NotFoundException('Connexion introuvable')
    if (row.tenantId !== tenantId) {
      throw new ForbiddenException('Connexion appartenant à un autre espace')
    }
    return row
  }

  async getById(connectionId: string) {
    const row = await this.prisma.appConnection.findUnique({ where: { id: connectionId } })
    if (!row) throw new NotFoundException('Connexion introuvable')
    return row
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
    if (!externalAccountId) throw new BadRequestException('externalAccountId requis')

    const existing = await this.prisma.appConnection.findUnique({
      where: { provider_externalAccountId: { provider, externalAccountId } },
    })
    if (existing && existing.tenantId !== args.tenantId) {
      throw new ConflictException('Ce compte externe est déjà lié à un autre espace.')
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

  async markError(connectionId: string, message: string) {
    return this.prisma.appConnection.update({
      where: { id: connectionId },
      data: { status: 'ERROR', lastError: message.slice(0, 2000) },
    })
  }

  async recordAuthFailure(connectionId: string, message = 'Authentification fournisseur refusée (401)') {
    const row = await this.prisma.appConnection.findUnique({ where: { id: connectionId } })
    if (!row) return null
    const next = row.authFailureCount + 1
    return this.prisma.appConnection.update({
      where: { id: connectionId },
      data: {
        authFailureCount: next,
        lastError: message.slice(0, 2000),
        ...(next >= 3 ? { status: 'ERROR' as const } : {}),
      },
    })
  }

  async clearAuthFailures(connectionId: string) {
    return this.prisma.appConnection.update({
      where: { id: connectionId },
      data: { authFailureCount: 0, lastError: null },
    })
  }

  async touchSync(connectionId: string) {
    return this.prisma.appConnection.update({
      where: { id: connectionId },
      data: { lastSyncAt: new Date(), lastError: null, authFailureCount: 0 },
    })
  }

  async setLastRegisteredCallbackUrl(connectionId: string, callbackUrl: string) {
    return this.prisma.appConnection.update({
      where: { id: connectionId },
      data: { lastRegisteredCallbackUrl: callbackUrl },
    })
  }

  async listConnectedShopifyNeedingWebhookResync(currentCallbackUrl: string) {
    return this.prisma.appConnection.findMany({
      where: {
        provider: 'shopify',
        status: 'CONNECTED',
        OR: [{ lastRegisteredCallbackUrl: null }, { lastRegisteredCallbackUrl: { not: currentCallbackUrl } }],
      },
      orderBy: { updatedAt: 'asc' },
    })
  }

  async setDisconnected(connectionId: string) {
    const row = await this.prisma.appConnection.update({
      where: { id: connectionId },
      data: { status: 'DISCONNECTED', lastError: null },
    })
    return serializeConnection(row)
  }

  async markReconciled(connectionId: string, at: Date) {
    return this.prisma.appConnection.update({
      where: { id: connectionId },
      data: {
        lastReconciledAt: at,
        lastReconcileError: null,
        lastSyncAt: at,
        lastError: null,
        authFailureCount: 0,
      },
    })
  }

  async setReconcileError(connectionId: string, message: string) {
    return this.prisma.appConnection.update({
      where: { id: connectionId },
      data: { lastReconcileError: message.slice(0, 2000) },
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
      data: { lastBootResyncError: message ? message.slice(0, 2000) : null },
    })
  }

  /** Retire accessToken des credentials chiffrés (disconnect / uninstall). */
  async wipeAccessToken(connectionId: string) {
    const row = await this.prisma.appConnection.findUnique({ where: { id: connectionId } })
    if (!row) return null
    let creds: Record<string, unknown>
    try {
      creds = this.crypto.decryptJson(row.credentialsEnc)
    } catch {
      return this.setDisconnected(connectionId)
    }
    const { accessToken: _drop, oauthState: _o, ...rest } = creds
    return this.prisma.appConnection.update({
      where: { id: connectionId },
      data: {
        status: 'DISCONNECTED',
        lastError: null,
        credentialsEnc: this.encryptCredentials(rest),
      },
    })
  }

  toPublic(row: Parameters<typeof serializeConnection>[0]): PublicAppConnection {
    return serializeConnection(row)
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
      throw new ForbiddenException('Compte externe déjà rattaché à un autre tenant.')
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

  async listRecentReceipts(tenantId: string, connectionId: string, take = 30) {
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
      },
    })
  }

  /** Remet un receipt DEAD/FAILED en file (platform). */
  async retryReceipt(tenantId: string, connectionId: string, receiptId: string) {
    await this.getOwned(tenantId, connectionId)
    const receipt = await this.prisma.webhookReceipt.findFirst({
      where: { id: receiptId, connectionId },
    })
    if (!receipt) throw new NotFoundException('Receipt introuvable')
    if (receipt.status !== 'DEAD' && receipt.status !== 'FAILED') {
      throw new BadRequestException('Seuls les receipts DEAD ou FAILED peuvent être relancés')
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
