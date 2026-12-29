/**
 * Who may change an order's delivery terms (customer delivery fee, carrier). Used by the API guards and the
 * merchant UI alike: the permissions overhaul (orders.change_carrier, …) only has to change this file.
 */
export type OrderEditRole = string | null | undefined

function isCallCentreAgent(role: OrderEditRole): boolean {
  return role === 'AGENT'
}

/** Customer delivery fee: every member who can open the order or the call queue. */
export function canEditCustomerShippingFee(_role?: OrderEditRole): boolean {
  return true
}

export const CUSTOMER_SHIPPING_FEE_MAX = 100

export const SHIPPING_FEE_WAIVE_REASONS = ['commercial', 'shopify_error', 'loyal'] as const
export type ShippingFeeWaiveReason = (typeof SHIPPING_FEE_WAIVE_REASONS)[number]

export function isShippingFeeWaiveReason(value: unknown): value is ShippingFeeWaiveReason {
  return typeof value === 'string' && (SHIPPING_FEE_WAIVE_REASONS as readonly string[]).includes(value)
}

/** Also covers the carrier cost (« Frais transporteur »): hidden from members who cannot change the carrier. */
export function canChangeCarrier(role: OrderEditRole): boolean {
  return !isCallCentreAgent(role)
}
