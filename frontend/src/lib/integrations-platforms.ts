export const INTEGRATIONS_HUB_PATH = '/integrations' as const
export const INTEGRATIONS_SHOPIFY_PATH = '/integrations/shopify' as const
export const INTEGRATIONS_META_PATH = '/integrations/meta' as const
export const INTEGRATIONS_SHIPPER_PATH = '/integrations/shipper' as const
export const INTEGRATIONS_WOOCOMMERCE_PATH = '/integrations/woocommerce' as const
export const INTEGRATIONS_PRESTASHOP_PATH = '/integrations/prestashop' as const

export type IntegrationPlatformId =
  | 'shopify'
  | 'meta'
  | 'shipper'
  | 'woocommerce'
  | 'prestashop'

export type IntegrationCategoryId = 'ecommerce' | 'marketing' | 'fulfillment'

export type IntegrationCategory = {
  id: IntegrationCategoryId
  title: string
}

export type IntegrationPlatformCard = {
  id: IntegrationPlatformId
  name: string
  description: string
  href: string
  category: IntegrationCategoryId
}

export const INTEGRATION_CATEGORIES: IntegrationCategory[] = [
  { id: 'ecommerce', title: 'Boutiques en ligne' },
  { id: 'marketing', title: 'Marketing & publicité' },
  { id: 'fulfillment', title: 'Fulfillment & livraison' },
]

export const INTEGRATION_PLATFORM_CARDS: IntegrationPlatformCard[] = [
  {
    id: 'shopify',
    name: 'Shopify',
    description: 'Commandes, catalogue et synchronisation boutique.',
    href: INTEGRATIONS_SHOPIFY_PATH,
    category: 'ecommerce',
  },
  {
    id: 'woocommerce',
    name: 'WooCommerce',
    description: 'Commandes et catalogue depuis votre boutique WordPress.',
    href: INTEGRATIONS_WOOCOMMERCE_PATH,
    category: 'ecommerce',
  },
  {
    id: 'prestashop',
    name: 'PrestaShop',
    description: 'Commandes et catalogue depuis votre boutique PrestaShop.',
    href: INTEGRATIONS_PRESTASHOP_PATH,
    category: 'ecommerce',
  },
  {
    id: 'meta',
    name: 'Meta',
    description: 'Publicités, Business Manager et catalogues Facebook / Instagram.',
    href: INTEGRATIONS_META_PATH,
    category: 'marketing',
  },
  {
    id: 'shipper',
    name: 'Shipper',
    description: 'Centre de fulfillment, préparation des commandes et livraison partenaire.',
    href: INTEGRATIONS_SHIPPER_PATH,
    category: 'fulfillment',
  },
]

export function groupPlatformsByCategory(
  platforms: IntegrationPlatformCard[],
): Array<{ category: IntegrationCategory; platforms: IntegrationPlatformCard[] }> {
  return INTEGRATION_CATEGORIES.map((category) => ({
    category,
    platforms: platforms.filter((p) => p.category === category.id),
  })).filter((section) => section.platforms.length > 0)
}
