/** Identifiants partenaires fulfillment center (Paramètres → Fulfillment). */
export const FULFILLMENT_CENTER_PARTNER_IDS = {
  SHIPPER: 'fc_tunis',
} as const

export type FulfillmentCenterPartnerId =
  (typeof FULFILLMENT_CENTER_PARTNER_IDS)[keyof typeof FULFILLMENT_CENTER_PARTNER_IDS]

export const DEFAULT_SHIPPER_API_BASE_URL = 'https://server.shipper.network/api/v1'
