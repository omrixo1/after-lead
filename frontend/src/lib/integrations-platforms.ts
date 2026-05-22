export const INTEGRATIONS_HUB_PATH = '/integrations' as const
export const INTEGRATIONS_SHOPIFY_PATH = '/integrations/shopify' as const
export const INTEGRATIONS_META_PATH = '/integrations/meta' as const

export type IntegrationPlatformId = 'shopify' | 'meta'

export type IntegrationPlatformCard = {
  id: IntegrationPlatformId
  name: string
  description: string
  href: string
}

export const INTEGRATION_PLATFORM_CARDS: IntegrationPlatformCard[] = [
  {
    id: 'shopify',
    name: 'Shopify',
    description: 'Commandes, catalogue et synchronisation boutique.',
    href: INTEGRATIONS_SHOPIFY_PATH,
  },
  {
    id: 'meta',
    name: 'Meta',
    description: 'Publicités, Business Manager et catalogues Facebook / Instagram.',
    href: INTEGRATIONS_META_PATH,
  },
]
