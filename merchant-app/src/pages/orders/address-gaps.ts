export type AddressSource = { shippingAddress?: string | null; shippingGov?: string | null; shippingCity?: string | null }

export const blank = (v: string | null | undefined) => {
  const s = (v ?? '').trim()
  return s === '' || s === '-'
}

/** Incomplete = no street or no délégation (the carrier cannot deliver without both). */
export function addressGaps(order: AddressSource) {
  const street = blank(order.shippingAddress)
  const city = blank(order.shippingCity)
  return { street, city, incomplete: street || city }
}
