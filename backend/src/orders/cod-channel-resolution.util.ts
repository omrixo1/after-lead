export type CodChannelIntegrationRef = {
  id: string
  tenantId: string
}

/**
 * Intégration pour la table Confirmation : Shopify si présente, sinon canal MANUAL vitrine.
 */
export function resolveCodTableChannelIntegrationRef(
  shopify: CodChannelIntegrationRef | null,
  manual: CodChannelIntegrationRef | null,
): CodChannelIntegrationRef | null {
  if (shopify) return shopify
  return manual
}

/** Contexte canal API : boutique Shopify active si disponible, sinon MANUAL. */
export function pickCodApiChannelMode(hasActiveShopifyStore: boolean): 'shopify' | 'manual' {
  return hasActiveShopifyStore ? 'shopify' : 'manual'
}
