import { BadRequestException, Injectable } from '@nestjs/common'
import { ChannelType, type Prisma } from '@prisma/client'

import { PrismaService } from '../prisma/prisma.service'
import { WebsiteChannelService } from '../websites/website-channel.service'

type Tx = Prisma.TransactionClient

/**
 * Maintient les `ChannelProductMapping` MANUAL par site vitrine.
 * @see STOREFRONT_CHANNEL_MAPPING.md
 */
@Injectable()
export class StorefrontChannelMappingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly websiteChannel: WebsiteChannelService,
  ) {}

  private async resolveChannelIntegrationId(
    client: Tx | PrismaService,
    tenantId: string,
    websiteId: string,
  ): Promise<string> {
    const website = await client.website.findFirst({
      where: { id: websiteId, tenantId },
      select: {
        id: true,
        tenantId: true,
        name: true,
        channelIntegrationId: true,
      },
    })
    if (!website) {
      throw new BadRequestException('Site vitrine introuvable pour cette organisation.')
    }
    return this.websiteChannel.ensureChannelForWebsite(website)
  }

  async upsertPublishedMapping(
    client: Tx,
    params: {
      tenantId: string
      websiteId: string
      storefrontProductId: string
      inventoryItemId: string
      title: string
    },
  ): Promise<void> {
    const channelIntegrationId = await this.resolveChannelIntegrationId(
      client,
      params.tenantId,
      params.websiteId,
    )

    await client.channelProductMapping.upsert({
      where: {
        channelIntegrationId_sourceVariantId: {
          channelIntegrationId,
          sourceVariantId: params.storefrontProductId,
        },
      },
      create: {
        tenantId: params.tenantId,
        channelIntegrationId,
        inventoryItemId: params.inventoryItemId,
        channelType: ChannelType.MANUAL,
        sourceVariantId: params.storefrontProductId,
        channelName: params.title.trim(),
        isActive: true,
      },
      update: {
        inventoryItemId: params.inventoryItemId,
        channelName: params.title.trim(),
        isActive: true,
      },
    })
  }

  async deactivateMapping(
    client: Tx | PrismaService,
    params: {
      tenantId: string
      websiteId: string
      storefrontProductId: string
    },
  ): Promise<void> {
    const website = await client.website.findFirst({
      where: { id: params.websiteId, tenantId: params.tenantId },
      select: { channelIntegrationId: true },
    })
    const channelIntegrationId = website?.channelIntegrationId?.trim()
    if (!channelIntegrationId) return

    await client.channelProductMapping.updateMany({
      where: {
        tenantId: params.tenantId,
        channelIntegrationId,
        channelType: ChannelType.MANUAL,
        sourceVariantId: params.storefrontProductId,
      },
      data: { isActive: false },
    })
  }

  /** Backfill : mappings pour fiches déjà publiées (migration). */
  async backfillPublishedMappingsForTenant(tenantId: string): Promise<number> {
    const published = await this.prisma.storefrontProduct.findMany({
      where: { tenantId, status: 'PUBLISHED' },
      select: {
        id: true,
        tenantId: true,
        websiteId: true,
        inventoryItemId: true,
        title: true,
      },
    })
    let count = 0
    for (const row of published) {
      await this.prisma.$transaction(async (tx) => {
        await this.upsertPublishedMapping(tx, {
          tenantId: row.tenantId,
          websiteId: row.websiteId,
          storefrontProductId: row.id,
          inventoryItemId: row.inventoryItemId,
          title: row.title,
        })
      })
      count += 1
    }
    return count
  }
}
