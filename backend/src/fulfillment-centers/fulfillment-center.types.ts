import type { FulfillmentCenterPartnerId } from './fulfillment-center.constants'

export type FulfillmentCenterCredentials = {
  apiKey: string
  apiBaseUrl?: string | null
}

export type FulfillmentCenterCreateOrderLine = {
  partnerProductId: string
  quantity: number
  totalPrice?: number
}

export type FulfillmentCenterCreateOrderInput = {
  partnerId: FulfillmentCenterPartnerId | string
  credentials: FulfillmentCenterCredentials
  recipientName: string
  phone1: string
  phone2?: string | null
  address1: string
  address2?: string | null
  division1?: string | null
  division2?: string | null
  countryCode: string
  lines: FulfillmentCenterCreateOrderLine[]
  isCod: boolean
  shippingTotal?: number
  autoFulfill: boolean
  withConfirmation: boolean
  storeName?: string | null
  externalOrderId: string
  externalOrderUrl?: string | null
}

export type FulfillmentCenterCreateOrderResult = {
  externalOrderId: string
  raw?: unknown
}

export interface FulfillmentCenterAdapter {
  readonly partnerId: string
  createOrder(input: FulfillmentCenterCreateOrderInput): Promise<FulfillmentCenterCreateOrderResult>
}

export type DispatchUniversalOrderContext = {
  tenantId: string
  channelIntegrationId: string
  shopDomain: string
  shopifyOrderId: number
  orderNumber?: string | null
}
