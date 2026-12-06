import { canonicalGovernorate, checkDelegation, matchDelegation } from '@afterlead/shared'

/** One delivery address model (same keys as the order). */
export type AddressValue = {
  shippingGov: string
  /** Délégation, picked from the reference list. */
  shippingCity: string
  shippingAddress: string
  /** Optional details (free text): localité, repère, code postal. */
  shippingLocality: string
  shippingLandmark: string
  shippingZip: string
}

export type AddressField = 'shippingGov' | 'shippingCity' | 'shippingAddress'

const ADDRESS_KEYS = [
  'shippingGov',
  'shippingCity',
  'shippingAddress',
  'shippingLocality',
  'shippingLandmark',
  'shippingZip',
] as const

export const EMPTY_ADDRESS: AddressValue = {
  shippingGov: '',
  shippingCity: '',
  shippingAddress: '',
  shippingLocality: '',
  shippingLandmark: '',
  shippingZip: '',
}

/** A code postal is 4 digits (empty is fine). */
export const zipInvalid = (v: string) => v.trim() !== '' && !/^\d{4}$/.test(v.trim())

export const blankAddressPart = (v: string | null | undefined) => {
  const s = (v ?? '').trim()
  return s === '' || s === '-'
}

export function toAddressValue(o: {
  shippingGov?: string | null
  shippingCity?: string | null
  shippingAddress?: string | null
  shippingLocality?: string | null
  shippingLandmark?: string | null
  shippingZip?: string | null
}): AddressValue {
  return {
    shippingGov: o.shippingGov ?? '',
    shippingCity: o.shippingCity ?? '',
    shippingAddress: o.shippingAddress ?? '',
    shippingLocality: o.shippingLocality ?? '',
    shippingLandmark: o.shippingLandmark ?? '',
    shippingZip: o.shippingZip ?? '',
  }
}

/**
 * What is missing for the carrier: a street, a gouvernorat of the list, and (when the carrier requires it) a délégation
 * of that gouvernorat picked from the list. A délégation of another gouvernorat is always wrong, required or not.
 */
export function addressIssues(value: AddressValue, opts: { requireDelegation: boolean }) {
  const street = blankAddressPart(value.shippingAddress)
  const governorate = !canonicalGovernorate(value.shippingGov)
  const inList = Boolean(matchDelegation(value.shippingGov, value.shippingCity))
  const zone = checkDelegation(value.shippingGov, value.shippingCity)
  const wrongGovernorate = zone.kind === 'elsewhere' ? zone : null
  const delegation =
    wrongGovernorate != null || (opts.requireDelegation && (blankAddressPart(value.shippingCity) || !inList))
  const first: AddressField | null = governorate ? 'shippingGov' : delegation ? 'shippingCity' : street ? 'shippingAddress' : null
  return { street, governorate, delegation, inList, wrongGovernorate, first, incomplete: first !== null }
}

/** A changed gouvernorat / délégation must be a pair of the list (the server refuses anything else). */
export function zoneEditInvalid(before: AddressValue, after: AddressValue): boolean {
  const same = (k: 'shippingGov' | 'shippingCity') => before[k].trim() === after[k].trim()
  if (same('shippingGov') && same('shippingCity')) return false
  return checkDelegation(after.shippingGov, after.shippingCity).kind !== 'ok'
}

/** Only the fields that changed (trimmed), ready to PATCH. */
export function addressPatch(before: AddressValue, after: AddressValue): Partial<AddressValue> {
  const out: Partial<AddressValue> = {}
  for (const k of ADDRESS_KEYS) {
    const next = after[k].trim()
    if (next !== before[k].trim()) out[k] = next
  }
  return out
}

/**
 * The part of an edit the server accepts now: a gouvernorat / délégation pair not of the list and a code postal that is
 * not 4 digits stay in the draft (`held`) until fixed; every other changed field can be saved.
 */
export function savableAddressPatch(
  before: AddressValue,
  after: AddressValue,
): { patch: Partial<AddressValue>; held: boolean } {
  const patch = addressPatch(before, after)
  let held = false
  if (zoneEditInvalid(before, after)) {
    held = 'shippingGov' in patch || 'shippingCity' in patch
    delete patch.shippingGov
    delete patch.shippingCity
  }
  if ('shippingZip' in patch && zipInvalid(after.shippingZip)) {
    held = true
    delete patch.shippingZip
  }
  return { patch, held }
}

/** Read view, line 1: « Rue / adresse · Repère ». */
export function addressStreetLine(v: AddressValue): string {
  return [v.shippingAddress, v.shippingLandmark]
    .map((x) => x.trim())
    .filter((x) => x && x !== '-')
    .join(' · ')
}
