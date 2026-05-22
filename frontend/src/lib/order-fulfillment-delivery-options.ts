import type { DeliveryUiOption } from '@/lib/cod-confirm-draft'

/** Prisma `FulfillmentConfig.type` — options livraison COD alignées sur la config liée à la commande. */
export type OrderFulfillmentConfigType =
  | 'FULFILLMENT_CENTER'
  | 'LIVRAISON_INTERNE'
  | 'LIVRAISON_EXTERNE'

export function deliveryUiOptionsForOrderFulfillmentConfig(
  fulfillmentConfigType: string | null | undefined,
  tenantNavOptions: DeliveryUiOption[],
): DeliveryUiOption[] {
  if (fulfillmentConfigType === 'FULFILLMENT_CENTER') return ['fulfillment']
  if (fulfillmentConfigType === 'LIVRAISON_INTERNE') return ['internal']
  if (fulfillmentConfigType === 'LIVRAISON_EXTERNE') return ['externe']
  return tenantNavOptions
}
