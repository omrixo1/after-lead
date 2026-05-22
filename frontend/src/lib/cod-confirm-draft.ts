import { codThirdPartyDeliveryUiLabel } from '@/lib/cod-delivery-ui-labels'
import type { CodAppSettings, FulfillmentAppSettings } from '@/lib/app-settings-api'
import { deriveCodPurchaseReasonsForUi } from '@/lib/cod-purchase-reasons-ui'
import { deliveryUiOptionsForOrderFulfillmentConfig } from '@/lib/order-fulfillment-delivery-options'
import type { CodDeliveryType, CodOrderConfirmation } from '@/lib/shopify-api'
import { customerLabel, phoneFromOrder, type ShopifyOrder } from '@/lib/shopify-api'

export type DeliveryUiOption = 'internal' | 'externe' | 'fulfillment'

export function deliveryOptionToType(opt: DeliveryUiOption): CodDeliveryType {
  return opt === 'internal' ? 'internal' : 'shipper'
}

export function deliveryOptionLabel(
  opt: DeliveryUiOption,
  fulfillmentSettings: FulfillmentAppSettings | null,
): string {
  if (opt === 'internal') return 'Interne'
  if (opt === 'externe') return 'Externe'
  if (opt === 'fulfillment') return 'Fulfillment'
  return codThirdPartyDeliveryUiLabel(fulfillmentSettings)
}

export type CodConfirmDraft = {
  customerName: string
  customerPhone: string
  secondaryPhone: string
  deliveryType: CodDeliveryType | null
  deliveryUiOption: DeliveryUiOption | null
  deliveryAvailableFrom: string
  deliveryAvailableTo: string
  addressLine2: string
  notes: string
  purchaseReasonId: string
}

export const emptyCodConfirmDraft = (): CodConfirmDraft => ({
  customerName: '',
  customerPhone: '',
  secondaryPhone: '',
  deliveryType: null,
  deliveryUiOption: null,
  deliveryAvailableFrom: '',
  deliveryAvailableTo: '',
  addressLine2: '',
  notes: '',
  purchaseReasonId: '',
})

/** Créneaux 30 min pour disponibilité client (livraison interne). */
export const COD_CLIENT_AVAIL_TIME_SLOTS: string[] = (() => {
  const slots: string[] = []
  for (let h = 8; h <= 22; h += 1) {
    for (const mm of ['00', '30'] as const) {
      if (h === 22 && mm === '30') continue
      slots.push(`${String(h).padStart(2, '0')}:${mm}`)
    }
  }
  return slots
})()

export function buildCodConfirmDraft(
  order: ShopifyOrder,
  conf: CodOrderConfirmation | undefined,
  codSettings: CodAppSettings | null,
  codDeliveryUiOptions: DeliveryUiOption[],
  codDeliveryForcedOption: DeliveryUiOption | null,
): CodConfirmDraft {
  const shopPhone = phoneFromOrder(order)
  const primary = conf?.customerPhone?.trim() || (shopPhone === '—' ? '' : shopPhone)
  const prSaved = conf?.purchaseReason?.trim()
  const purchaseOpts = codSettings ? deriveCodPurchaseReasonsForUi(codSettings) : []
  const matchId =
    prSaved && purchaseOpts.length
      ? purchaseOpts.find((o) => o.label.trim() === prSaved)?.id ?? ''
      : ''
  const storedDt = conf?.deliveryType
  const resolvedFromStored =
    storedDt === 'internal' || storedDt === 'shipper' ? storedDt : null
  const orderOpts = deliveryUiOptionsForOrderFulfillmentConfig(
    order.fulfillmentConfigType ?? conf?.fulfillmentConfigType,
    codDeliveryUiOptions,
  )
  const orderForced = orderOpts.length === 1 ? orderOpts[0] : null
  const effectiveForced = orderForced ?? codDeliveryForcedOption
  const inferredOptionFromStored: DeliveryUiOption | null =
    resolvedFromStored === 'internal'
      ? 'internal'
      : resolvedFromStored === 'shipper'
        ? orderOpts.includes('externe')
          ? 'externe'
          : orderOpts.includes('fulfillment')
            ? 'fulfillment'
            : null
        : null
  const selectedOption =
    effectiveForced ?? inferredOptionFromStored ?? orderOpts[0] ?? null
  const effectiveDelivery =
    selectedOption != null ? deliveryOptionToType(selectedOption) : null
  return {
    customerName: conf?.customerName?.trim() || customerLabel(order),
    customerPhone: primary,
    secondaryPhone: conf?.secondaryPhone?.trim() ?? '',
    deliveryType: effectiveDelivery,
    deliveryUiOption: selectedOption,
    deliveryAvailableFrom:
      effectiveDelivery === 'internal' ? (conf?.deliveryAvailableFrom?.trim() ?? '') : '',
    deliveryAvailableTo:
      effectiveDelivery === 'internal' ? (conf?.deliveryAvailableTo?.trim() ?? '') : '',
    addressLine2: conf?.addressLine2?.trim() ?? order.shipping_address?.address2?.trim() ?? '',
    notes: conf?.notes ?? '',
    purchaseReasonId: matchId,
  }
}
