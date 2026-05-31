export type DeliveryCompanyOption = {
  id: string
  name: string
  logoSrc?: string
  logoWide?: boolean
  comingSoon?: boolean
}

/** Partenaires transporteur (IDs stockés dans `deliveryCompanyPartner`). */
export const deliveryCompanyOptions: DeliveryCompanyOption[] = [
  { id: 'first_delivery', name: 'First Delivery', logoSrc: '/logos/first-delivery-logo.png' },
  { id: 'aramex', name: 'Aramex', logoSrc: '/logos/aramex-logo.webp' },
  { id: 'intigo', name: 'Intigo', logoSrc: '/logos/intigo-logo.png' },
  { id: '_other', name: 'Autre', comingSoon: true },
]

/** @deprecated Alias — utiliser `deliveryCompanyOptions`. */
export const DELIVERY_COMPANY_PARTNERS = deliveryCompanyOptions

export function resolveDeliveryCompanyPartnerId(raw: string | null | undefined): string {
  const selectable = deliveryCompanyOptions.filter((c) => !c.comingSoon)
  const id = raw?.trim()
  if (id && selectable.some((c) => c.id === id)) return id
  return selectable[0]?.id ?? 'first_delivery'
}

export function deliveryCompanyDisplayName(partnerId: string | null | undefined): string {
  const id = partnerId?.trim()
  if (!id) return 'Transporteur externe'
  const hit = deliveryCompanyOptions.find((c) => c.id === id)
  return hit?.name ?? id
}

export function resolveShopifyChannelIntegrationId(
  shopDomain: string | null | undefined,
  integrations: ReadonlyArray<{ id: string; type: string; shopDomain?: string | null }>,
): string | undefined {
  const domain = shopDomain?.trim().toLowerCase()
  if (!domain) return undefined
  return integrations.find(
    (i) =>
      i.type === 'SHOPIFY' &&
      (i.shopDomain ?? '').trim().toLowerCase() === domain,
  )?.id
}
