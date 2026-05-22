/** Partenaires transporteur (IDs stockés dans `deliveryCompanyPartner`). */
export const deliveryCompanyOptions = [
  { id: 'first_delivery', name: 'First Delivery' },
  { id: 'aramex', name: 'Aramex' },
  { id: 'nvex', name: 'Nvex' },
  { id: 'intigo', name: 'Intigo' },
  { id: 'welcome_tn', name: 'Welcome.tn' },
] as const

/** @deprecated Alias — utiliser `deliveryCompanyOptions`. */
export const DELIVERY_COMPANY_PARTNERS = deliveryCompanyOptions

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
