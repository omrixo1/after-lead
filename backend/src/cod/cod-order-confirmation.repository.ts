import { Prisma, type CodOrderConfirmation } from '@prisma/client'

export type CodConfirmationKey = {
  tenantId: string
  orderId: string
  shopDomain: string
  channelIntegrationId?: string | null
}

/** shopDomain stable pour enregistrement COD quand le canal n’a pas de domaine (ex. WooCommerce). */
export function codShopDomainForIntegration(integration: {
  id: string
  shopDomain?: string | null
}): string {
  const domain = integration.shopDomain?.trim()
  if (domain) return domain.toLowerCase()
  return `channel:${integration.id}`
}

/**
 * Résolution COD : `channelIntegrationId` + orderId d’abord, puis repli `shopDomain` + orderId (historique).
 */
export async function findCodOrderConfirmation(
  prisma: Prisma.TransactionClient | Prisma.DefaultPrismaClient,
  key: CodConfirmationKey,
): Promise<CodOrderConfirmation | null> {
  const orderId = String(key.orderId)
  const channelIntegrationId = key.channelIntegrationId?.trim() || null

  const tenantId = key.tenantId.trim()

  if (channelIntegrationId) {
    const byChannel = await prisma.codOrderConfirmation.findFirst({
      where: { tenantId, channelIntegrationId, orderId },
    })
    if (byChannel) return byChannel
  }

  return prisma.codOrderConfirmation.findFirst({
    where: {
      tenantId,
      shopDomain: key.shopDomain,
      orderId,
    },
  })
}

export async function upsertCodOrderConfirmation(
  prisma: Prisma.TransactionClient | Prisma.DefaultPrismaClient,
  key: CodConfirmationKey,
  create: Prisma.CodOrderConfirmationCreateInput,
  update: Prisma.CodOrderConfirmationUpdateInput,
): Promise<CodOrderConfirmation> {
  const existing = await findCodOrderConfirmation(prisma, key)
  if (existing) {
    return prisma.codOrderConfirmation.update({
      where: { id: existing.id },
      data: update,
    })
  }

  try {
    return await prisma.codOrderConfirmation.create({ data: create })
  } catch (e) {
    if (
      e instanceof Prisma.PrismaClientKnownRequestError &&
      e.code === 'P2002'
    ) {
      const retry = await findCodOrderConfirmation(prisma, key)
      if (retry) {
        return prisma.codOrderConfirmation.update({
          where: { id: retry.id },
          data: update,
        })
      }
    }
    throw e
  }
}

/** Filtre boutique : canal d’abord, repli shopDomain (enregistrements historiques). */
export function codConfirmationShopScope(
  shopDomain: string,
  channelIntegrationId?: string | null,
): Prisma.CodOrderConfirmationWhereInput {
  const channelId = channelIntegrationId?.trim()
  if (channelId && !channelId.startsWith('shopify-store:')) {
    return {
      OR: [{ channelIntegrationId: channelId }, { shopDomain }],
    }
  }
  return { shopDomain }
}

export function codConfirmationScopedWhere(
  tenantId: string,
  shopDomain: string,
  channelIntegrationId: string | null | undefined,
  extra: Prisma.CodOrderConfirmationWhereInput,
): Prisma.CodOrderConfirmationWhereInput {
  return {
    AND: [{ tenantId: tenantId.trim() }, codConfirmationShopScope(shopDomain, channelIntegrationId), extra],
  }
}
