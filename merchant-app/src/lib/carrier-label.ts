/** Stored carrier values meaning « no carrier » (After Lead slip / in-house delivery). */
export function isNoCarrierValue(raw: string | null | undefined): boolean {
  const s = (raw ?? '').trim().toLowerCase()
  return s === 'none' || s === 'null'
}

/** Carrier text for display: « Sans transporteur » instead of the raw `none`. */
export function carrierDisplay(raw: string | null | undefined, noCarrierLabel: string): string {
  return isNoCarrierValue(raw) ? noCarrierLabel : (raw ?? '').trim()
}
