import { Injectable } from '@nestjs/common'

import { PrismaService } from '../prisma/prisma.service'

import { FULFILLMENT_CENTER_PARTNER_IDS } from './fulfillment-center.constants'
import {
  FULFILLMENT_CENTER_ERROR_CODES,
  fulfillmentCenterBadRequest,
} from './fulfillment-center.errors'

export type UserPartnerCredentialMeta = {
  partnerId: string
  configured: boolean
  apiKeyMasked: string | null
  apiBaseUrl: string | null
}

export type UserPartnerCredentialSecrets = {
  apiKey: string
  apiBaseUrl: string | null
}

@Injectable()
export class UserFulfillmentPartnerCredentialsService {
  constructor(private readonly prisma: PrismaService) {}

  maskApiKey(key: string): string {
    const k = key.trim()
    if (k.length <= 8) return '••••••••'
    return `${k.slice(0, 4)}…${k.slice(-4)}`
  }

  async getMeta(userId: string, partnerId: string): Promise<UserPartnerCredentialMeta> {
    const row = await this.prisma.userFulfillmentPartnerCredential.findUnique({
      where: { userId_partnerId: { userId, partnerId } },
      select: { apiKey: true, apiBaseUrl: true },
    })
    const key = row?.apiKey?.trim()
    return {
      partnerId,
      configured: Boolean(key),
      apiKeyMasked: key ? this.maskApiKey(key) : null,
      apiBaseUrl: row?.apiBaseUrl?.trim() || null,
    }
  }

  async upsert(
    userId: string,
    partnerId: string,
    apiKey: string,
    apiBaseUrl?: string | null,
  ): Promise<UserPartnerCredentialMeta> {
    const key = apiKey.trim()
    if (!key) {
      throw fulfillmentCenterBadRequest(
        FULFILLMENT_CENTER_ERROR_CODES.API_KEY_MISSING,
        'La clé API ne peut pas être vide.',
      )
    }
    const base = apiBaseUrl?.trim() || null
    await this.prisma.userFulfillmentPartnerCredential.upsert({
      where: { userId_partnerId: { userId, partnerId } },
      create: { userId, partnerId, apiKey: key, apiBaseUrl: base },
      update: { apiKey: key, apiBaseUrl: base },
    })
    return this.getMeta(userId, partnerId)
  }

  async clear(userId: string, partnerId: string): Promise<UserPartnerCredentialMeta> {
    await this.prisma.userFulfillmentPartnerCredential.deleteMany({
      where: { userId, partnerId },
    })
    return this.getMeta(userId, partnerId)
  }

  private async findTenantCredential(
    tenantId: string,
    partnerId: string,
  ): Promise<(UserPartnerCredentialSecrets & { credentialUserId: string }) | null> {
    const tenantUser = await this.prisma.user.findFirst({
      where: {
        tenantId,
        fulfillmentPartnerCredentials: {
          some: { partnerId, apiKey: { not: '' } },
        },
      },
      orderBy: [{ isSuperAdmin: 'desc' }, { createdAt: 'asc' }],
      select: {
        id: true,
        fulfillmentPartnerCredentials: {
          where: { partnerId },
          take: 1,
          select: { apiKey: true, apiBaseUrl: true },
        },
      },
    })
    const tenantCred = tenantUser?.fulfillmentPartnerCredentials[0]
    if (!tenantCred?.apiKey?.trim()) return null
    return {
      credentialUserId: tenantUser!.id,
      apiKey: tenantCred.apiKey.trim(),
      apiBaseUrl: tenantCred.apiBaseUrl?.trim() || null,
    }
  }

  private legacySecrets(
    legacyConfigApiKey: string | null | undefined,
    legacyConfigApiBaseUrl: string | null | undefined,
    credentialUserId: string,
  ): (UserPartnerCredentialSecrets & { credentialUserId: string }) | null {
    const legacy = legacyConfigApiKey?.trim()
    if (!legacy) return null
    return {
      credentialUserId,
      apiKey: legacy,
      apiBaseUrl: legacyConfigApiBaseUrl?.trim() || null,
    }
  }

  /**
   * Clé pour un appel API : utilisateur qui agit, sinon admin du tenant, sinon legacy boutique.
   */
  async resolveSecretsForDispatch(args: {
    actingUserId: string
    tenantId: string
    partnerId: string
    legacyConfigApiKey?: string | null
    legacyConfigApiBaseUrl?: string | null
  }): Promise<UserPartnerCredentialSecrets & { credentialUserId: string }> {
    const acting = await this.prisma.userFulfillmentPartnerCredential.findUnique({
      where: {
        userId_partnerId: { userId: args.actingUserId, partnerId: args.partnerId },
      },
    })
    if (acting?.apiKey?.trim()) {
      return {
        credentialUserId: args.actingUserId,
        apiKey: acting.apiKey.trim(),
        apiBaseUrl: acting.apiBaseUrl?.trim() || null,
      }
    }

    const tenant = await this.findTenantCredential(args.tenantId, args.partnerId)
    if (tenant) return tenant

    const legacy = this.legacySecrets(
      args.legacyConfigApiKey,
      args.legacyConfigApiBaseUrl,
      args.actingUserId,
    )
    if (legacy) return legacy

    throw fulfillmentCenterBadRequest(
      FULFILLMENT_CENTER_ERROR_CODES.API_KEY_MISSING,
      'Aucune clé API Shipper sur votre compte ni sur un administrateur de cette organisation. Enregistrez-la dans Intégrations → Shipper.',
    )
  }

  /** Ingestion auto (sans utilisateur) : clé d’un admin du tenant. */
  async resolveSecretsForTenant(args: {
    tenantId: string
    partnerId: string
    legacyConfigApiKey?: string | null
    legacyConfigApiBaseUrl?: string | null
  }): Promise<UserPartnerCredentialSecrets & { credentialUserId: string }> {
    const tenant = await this.findTenantCredential(args.tenantId, args.partnerId)
    if (tenant) return tenant

    const legacy = this.legacySecrets(
      args.legacyConfigApiKey,
      args.legacyConfigApiBaseUrl,
      '',
    )
    if (legacy) return legacy

    throw fulfillmentCenterBadRequest(
      FULFILLMENT_CENTER_ERROR_CODES.API_KEY_MISSING,
      'Aucune clé API Shipper pour cette organisation.',
    )
  }

  /** Indique si le tenant dispose d’au moins une clé utilisateur (ou legacy boutique). */
  async tenantHasPartnerCredential(
    tenantId: string,
    partnerId: string,
    legacyConfigApiKey?: string | null,
  ): Promise<{ configured: boolean; masked: string | null }> {
    const tenant = await this.findTenantCredential(tenantId, partnerId)
    if (tenant) {
      return { configured: true, masked: this.maskApiKey(tenant.apiKey) }
    }
    const legacy = legacyConfigApiKey?.trim()
    if (legacy) {
      return { configured: true, masked: this.maskApiKey(legacy) }
    }
    return { configured: false, masked: null }
  }

  normalizePartnerId(raw: string | undefined): string {
    const id = raw?.trim() || FULFILLMENT_CENTER_PARTNER_IDS.SHIPPER
    return id
  }
}
