import type { FulfillmentAppSettings } from '@/lib/app-settings-api'
import type { CodDeliveryType } from '@/lib/shopify-api'

/** Libellé pour `deliveryType === 'shipper'` selon les modes actifs (éviter « Fulfillment » si le FC est coupé et seule LIVRAISON_EXTERNE compte). */
export function codThirdPartyDeliveryUiLabel(settings: FulfillmentAppSettings | null): string {
  const modes = settings?.fulfillmentActiveModes
  if (!modes?.length) return 'Fulfillment'
  const active = new Set(modes)
  // Si la livraison externe est active, prioriser ce libellé pour refléter l'opération réelle.
  if (active.has('LIVRAISON_EXTERNE')) return 'Externe'
  if (active.has('FULFILLMENT_CENTER') || active.has('ERP_FULL_SERVICE')) return 'Fulfillment'
  return 'Fulfillment'
}

/** Libellé « tiers » selon la config liée à la commande (prioritaire) ou les modes actifs du tenant. */
export function codShipperUiLabelForOrderContext(
  fulfillmentSettings: FulfillmentAppSettings | null | undefined,
  orderFulfillmentConfigType?: string | null,
  orderExecutionFulfillmentType?: string | null,
): string {
  const frozen = orderExecutionFulfillmentType ?? orderFulfillmentConfigType
  if (frozen === 'FULFILLMENT_CENTER') return 'Fulfillment'
  if (frozen === 'LIVRAISON_EXTERNE') return 'Externe'
  return codThirdPartyDeliveryUiLabel(fulfillmentSettings ?? null)
}

export function codDeliveryTypeUiLabel(
  d: CodDeliveryType | null | undefined,
  fulfillmentSettings?: FulfillmentAppSettings | null,
  orderFulfillmentConfigType?: string | null,
  orderExecutionFulfillmentType?: string | null,
): string {
  if (d === 'internal') return 'Interne'
  if (d === 'shipper') {
    return codShipperUiLabelForOrderContext(
      fulfillmentSettings ?? null,
      orderFulfillmentConfigType,
      orderExecutionFulfillmentType,
    )
  }
  return '—'
}
