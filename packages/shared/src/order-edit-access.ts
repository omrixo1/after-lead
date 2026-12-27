/**
 * Who may change an order's delivery terms (customer delivery fee, carrier). Used by the API guards and the
 * merchant UI alike: the permissions overhaul (orders.change_carrier, …) only has to change this file.
 */
export type OrderEditRole = string | null | undefined

function isCallCentreAgent(role: OrderEditRole): boolean {
  return role === 'AGENT'
}

export function canEditCustomerShippingFee(role: OrderEditRole): boolean {
  return !isCallCentreAgent(role)
}

/** Also covers the carrier cost (« Frais transporteur »): hidden from members who cannot change the carrier. */
export function canChangeCarrier(role: OrderEditRole): boolean {
  return !isCallCentreAgent(role)
}
