/** Stored carrier values meaning « no carrier » (After Lead slip / in-house delivery). */
export function isNoCarrierValue(raw: string | null | undefined): boolean {
  const s = (raw ?? '').trim().toLowerCase()
  return s === 'none' || s === 'null'
}

/** Carrier text for display: « Sans transporteur » instead of the raw `none`. */
export function carrierDisplay(raw: string | null | undefined, noCarrierLabel: string): string {
  return isNoCarrierValue(raw) ? noCarrierLabel : (raw ?? '').trim()
}

type CarrierSource = {
  carrierAccount?: { name: string } | null
  assignedCarrier?: { name: string } | null
  carrier?: string | null
}

/** Carrier display name of an order (account name, never the adapter key such as `test` / `intigo`). */
export function orderCarrierName(o: CarrierSource, noCarrierLabel: string): string {
  const name = o.carrierAccount?.name?.trim() || o.assignedCarrier?.name?.trim()
  return name || carrierDisplay(o.carrier, noCarrierLabel)
}
