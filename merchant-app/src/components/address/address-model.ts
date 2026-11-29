import { canonicalGovernorate, matchDelegation } from '@afterlead/shared'

/** One delivery address model (same keys as the order). */
export type AddressValue = {
  shippingGov: string
  /** Délégation, picked from the reference list. */
  shippingCity: string
  shippingAddress: string
}

export type AddressField = 'shippingGov' | 'shippingCity' | 'shippingAddress'

export const blankAddressPart = (v: string | null | undefined) => {
  const s = (v ?? '').trim()
  return s === '' || s === '-'
}

export function toAddressValue(o: {
  shippingGov?: string | null
  shippingCity?: string | null
  shippingAddress?: string | null
}): AddressValue {
  return { shippingGov: o.shippingGov ?? '', shippingCity: o.shippingCity ?? '', shippingAddress: o.shippingAddress ?? '' }
}

/**
 * What is missing for the carrier: a street, a gouvernorat of the list, and (when the carrier requires it) a délégation
 * of that gouvernorat picked from the list.
 */
export function addressIssues(value: AddressValue, opts: { requireDelegation: boolean }) {
  const street = blankAddressPart(value.shippingAddress)
  const governorate = !canonicalGovernorate(value.shippingGov)
  const inList = Boolean(matchDelegation(value.shippingGov, value.shippingCity))
  const delegation = opts.requireDelegation && (blankAddressPart(value.shippingCity) || !inList)
  const first: AddressField | null = governorate ? 'shippingGov' : delegation ? 'shippingCity' : street ? 'shippingAddress' : null
  return { street, governorate, delegation, inList, first, incomplete: first !== null }
}

/** Only the fields that changed (trimmed), ready to PATCH. */
export function addressPatch(before: AddressValue, after: AddressValue): Partial<AddressValue> {
  const out: Partial<AddressValue> = {}
  for (const k of ['shippingGov', 'shippingCity', 'shippingAddress'] as const) {
    const next = after[k].trim()
    if (next !== before[k].trim()) out[k] = next
  }
  return out
}
