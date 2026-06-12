/** Identifiants commande COD (Shopify positifs ou manuel / vitrine négatifs). */
export const COD_SCOPED_ORDER_ID = /^-?\d+$/

export function isCodScopedOrderId(orderId: string): boolean {
  return COD_SCOPED_ORDER_ID.test(orderId.trim())
}

export function filterCodScopedOrderIds(orderIds: string[]): string[] {
  return orderIds.map((id) => id.trim()).filter(isCodScopedOrderId)
}
