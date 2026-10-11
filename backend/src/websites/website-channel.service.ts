import { Injectable } from '@nestjs/common'
import type { Prisma, Website } from '@prisma/client'

import { PrismaService } from '../prisma/prisma.service'

type Tx = Prisma.TransactionClient

/** Forme canonique unique — identique canal, commandes, confirmations et promotion UO. */
export function websiteStorefrontShopDomain(websiteId: string): string {
  return `storefront-${websiteId}.myshopify.com`
}

/** Ancien format (pré-unification) — utilisé pour la migration des données existantes. */
export function legacyStorefrontShopDomain(websiteId: string): string {
  return `storefront-${websiteId}`
}

export function extractStorefrontWebsiteIdFromShopDomain(
  shopDomain: string,
): string | null {
  const d = shopDomain.trim().toLowerCase()
  const m = /^storefront-([a-z0-9]+)(?:\.myshopify\.com)?$/i.exec(d)
  return m?.[1] ?? null
}

@Injectable()
export class WebsiteChannelService {
  constructor(private readonly prisma: PrismaService) {}

  /** Aligne le canal MANUAL vitrine sur le domaine canonique (évite les doublons). */
  async migrateChannelShopDomainToCanonical(
    client: Tx | PrismaService,
    websiteId: string,
    channelIntegrationId: string,
  ): Promise<string> {
    const canonical = websiteStorefrontShopDomain(websiteId)
    const legacy = legacyStorefrontShopDomain(websiteId)
    const channel = await client.channelIntegration.findFirst({
      where: { id: channelIntegrationId },
      select: { shopDomain: true },
    })
    if (!channel?.shopDomain || channel.shopDomain === canonical) {
      return canonical
    }
    const oldDomains = [channel.shopDomain, legacy].filter(
      (d, i, arr) => d && arr.indexOf(d) === i,
    )
    await client.channelIntegration.update({
      where: { id: channelIntegrationId },
      data: { shopDomain: canonical },
    })
    for (const old of oldDomains) {
      if (old === canonical) continue
      await client.manualCodOrder.updateMany({
        where: { shopDomain: old },
        data: { shopDomain: canonical },
      })
      await client.codOrderConfirmation.updateMany({
        where: { shopDomain: old },
        data: { shopDomain: canonical },
      })
      await client.storefrontCheckoutIdempotency.updateMany({
        where: { shopDomain: old },
        data: { shopDomain: canonical },
      })
    }
    return canonical
  }

  async createChannelForWebsite(
    tx: Tx,
    website: { id: string; tenantId: string; name: string },
  ): Promise<string> {
    const shopDomain = websiteStorefrontShopDomain(website.id)
    const channel = await tx.channelIntegration.create({
      data: {
        tenantId: website.tenantId,
        type: 'MANUAL',
        name: website.name.trim(),
        shopDomain,
        status: 'CONNECTED',
      },
      select: { id: true },
    })
    await tx.website.update({
      where: { id: website.id },
      data: { channelIntegrationId: channel.id },
    })
    return channel.id
  }

  /** Crée le canal MANUAL manquant (sites existants avant la migration). */
  async ensureChannelForWebsite(
    website: Pick<Website, 'id' | 'tenantId' | 'name' | 'channelIntegrationId'>,
  ): Promise<string> {
    if (website.channelIntegrationId?.trim()) {
      await this.migrateChannelShopDomainToCanonical(
        this.prisma,
        website.id,
        website.channelIntegrationId.trim(),
      )
      return website.channelIntegrationId.trim()
    }
    return this.prisma.$transaction(async (tx) => {
      const fresh = await tx.website.findFirst({
        where: { id: website.id, tenantId: website.tenantId },
        select: { id: true, tenantId: true, name: true, channelIntegrationId: true },
      })
      if (!fresh) {
        throw new Error('Website introuvable pour le canal vitrine.')
      }
      if (fresh.channelIntegrationId?.trim()) {
        await this.migrateChannelShopDomainToCanonical(
          tx,
          fresh.id,
          fresh.channelIntegrationId.trim(),
        )
        return fresh.channelIntegrationId.trim()
      }
      return this.createChannelForWebsite(tx, fresh)
    })
  }
}
