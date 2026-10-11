import type { ChannelType, Prisma } from '@prisma/client'

type MappingClient = {
  channelProductMapping: {
    findUnique: Prisma.ChannelProductMappingDelegate['findUnique']
    findFirst: Prisma.ChannelProductMappingDelegate['findFirst']
  }
}

/**
 * Résout un `ChannelProductMapping` pour une ligne de commande.
 * Priorité : (channelIntegrationId, sourceVariantId) puis legacy (tenantId, channelType, sourceVariantId).
 */
export async function resolveChannelProductMapping(
  client: MappingClient,
  params: {
    tenantId: string
    channelType: ChannelType
    sourceVariantId: string
    channelIntegrationId?: string | null
    channelSku?: string | null
  },
) {
  const variantKey = params.sourceVariantId?.trim()
  if (!variantKey) return null

  const integrationId = params.channelIntegrationId?.trim()
  if (integrationId) {
    const byIntegration = await client.channelProductMapping.findUnique({
      where: {
        channelIntegrationId_sourceVariantId: {
          channelIntegrationId: integrationId,
          sourceVariantId: variantKey,
        },
      },
    })
    if (byIntegration?.isActive) return byIntegration
  }

  const byLegacy = await client.channelProductMapping.findUnique({
    where: {
      tenantId_channelType_sourceVariantId: {
        tenantId: params.tenantId,
        channelType: params.channelType,
        sourceVariantId: variantKey,
      },
    },
  })
  if (byLegacy?.isActive) return byLegacy

  const sku = params.channelSku?.trim()
  if (!sku) return null

  return client.channelProductMapping.findFirst({
    where: {
      tenantId: params.tenantId,
      channelType: params.channelType,
      isActive: true,
      channelSku: { equals: sku, mode: 'insensitive' },
      ...(integrationId ? { channelIntegrationId: integrationId } : {}),
    },
    orderBy: { updatedAt: 'desc' },
  })
}
