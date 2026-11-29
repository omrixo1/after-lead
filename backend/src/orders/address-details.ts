import { BadRequestException } from '@nestjs/common'

import { apiMessage } from '../common/api-text'

export type AddressDetailsBody = {
  shippingLocality?: string | null
  shippingLandmark?: string | null
  shippingZip?: string | null
}
export type AddressDetails = { shippingLocality: string | null; shippingLandmark: string | null; shippingZip: string | null }

const DETAIL_MAX = 120

const clean = (v: string | null | undefined) => {
  const s = (v ?? '').replace(/\s+/g, ' ').trim()
  return s ? s.slice(0, DETAIL_MAX) : null
}

/** A Tunisian code postal is 4 digits; anything else from a store is dropped rather than stored. */
export function storeZip(v: string | null | undefined): string | null {
  const s = (v ?? '').replace(/\s+/g, '')
  return /^\d{4}$/.test(s) ? s : null
}

/** Only the detail fields present in the body, trimmed (blank → null). A typed code postal must be 4 digits. */
export function addressDetailsPatch(body: AddressDetailsBody): Partial<AddressDetails> {
  const out: Partial<AddressDetails> = {}
  if (body.shippingLocality !== undefined) out.shippingLocality = clean(body.shippingLocality)
  if (body.shippingLandmark !== undefined) out.shippingLandmark = clean(body.shippingLandmark)
  if (body.shippingZip !== undefined) {
    const raw = clean(body.shippingZip)
    const zip = storeZip(raw)
    if (raw && !zip) throw new BadRequestException({ code: 'ZIP_INVALID', ...apiMessage('orders.zipInvalid', { value: raw }) })
    out.shippingZip = zip
  }
  return out
}
