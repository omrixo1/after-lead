export const INTEGRATIONS_HUB_PATH = '/integrations' as const
export const INTEGRATIONS_META_PATH = '/integrations/meta' as const
export const INTEGRATIONS_SHIPPER_PATH = '/integrations/shipper' as const

export type IntegrationPlatformId = 'meta' | 'shipper'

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
