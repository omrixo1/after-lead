import { ChannelType, type Prisma } from '@prisma/client'

/** Canaux externes (Shopify, Woo, etc.) — utilisés pour les badges multi-canal du picker vitrine. */
export const EXTERNAL_STOREFRONT_CHANNEL_TYPES: ChannelType[] = [
  ChannelType.SHOPIFY,
  ChannelType.WOOCOMMERCE,
  ChannelType.PRESTASHOP,
  ChannelType.TIKTOK_SHOP,
  ChannelType.INSTAGRAM,
  ChannelType.FACEBOOK_SHOP,
]

export const EXTERNAL_CHANNEL_LABELS: Record<ChannelType, string> = {
  [ChannelType.SHOPIFY]: 'Shopify',
  [ChannelType.WOOCOMMERCE]: 'WooCommerce',
  [ChannelType.PRESTASHOP]: 'PrestaShop',
  [ChannelType.TIKTOK_SHOP]: 'TikTok Shop',
  [ChannelType.INSTAGRAM]: 'Instagram',
  [ChannelType.FACEBOOK_SHOP]: 'Facebook Shop',
  [ChannelType.MANUAL]: 'Manuel',
  [ChannelType.API]: 'API',
}

export function externalChannelLabel(channelType: ChannelType): string {
  return EXTERNAL_CHANNEL_LABELS[channelType] ?? channelType
}

export function activeExternalChannelMappingFilter(): Prisma.ChannelProductMappingWhereInput {
  return {
    isActive: true,
    channelType: { in: EXTERNAL_STOREFRONT_CHANNEL_TYPES },
  }
}

/** Filtre optionnel : articles sans mapping canal externe actif (non utilisé par le picker vitrine). */
export function nativeInventoryItemWhere(
  base: Prisma.InventoryItemWhereInput = {},
): Prisma.InventoryItemWhereInput {
  return {
    ...base,
    NOT: {
      channelMappings: {
        some: activeExternalChannelMappingFilter(),
      },
    },
  }
}
