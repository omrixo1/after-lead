import { isSenderAddressComplete } from '@afterlead/shared'

import { mapTnGovernorate } from '../../orders/tn-governorates'

export type PickupAddressSource = {
  street: string
  city: string
  governorate: string
  source: 'warehouse' | 'company'
}

export type IntigoCityRegion = {
  externalId: number
  name: string
  matchedGov: string | null
  matchKind: string
  parentExternalId?: number | null
}

/** Warehouse address if complete enough; else company; else null. */
export function resolvePickupAddressSource(args: {
  warehouse: { address?: string | null; city?: string | null; governorate?: string | null }
  company: { address?: string | null; city?: string | null; governorate?: string | null } | null
}): PickupAddressSource | null {
  const whStreet = args.warehouse.address?.trim() || ''
  const whCity = args.warehouse.city?.trim() || ''
  const whGov = args.warehouse.governorate?.trim() || ''
  if (isSenderAddressComplete(args.warehouse)) {
    return {
      street: whStreet || [whCity, whGov].join(', '),
      city: whCity,
      governorate: whGov,
      source: 'warehouse',
    }
  }
  const coStreet = args.company?.address?.trim() || ''
  const coCity = args.company?.city?.trim() || ''
  const coGov = args.company?.governorate?.trim() || ''
  if (isSenderAddressComplete(args.company)) {
    return {
      street: coStreet || [coCity, coGov].join(', '),
      city: coCity,
      governorate: coGov,
      source: 'company',
    }
  }
  if (whStreet && (whCity || whGov)) {
    return {
      street: whStreet,
      city: whCity,
      governorate: whGov,
      source: 'warehouse',
    }
  }
  if (coStreet && (coCity || coGov)) {
    return {
      street: coStreet,
      city: coCity,
      governorate: coGov,
      source: 'company',
    }
  }
  return null
}

export function pickupSummaryLine(src: PickupAddressSource): string {
  return [src.city, src.governorate].filter(Boolean).join(', ') || src.street
}

/**
 * Map our gouvernorat (+ optional délégation) to an Intigo city_id.
 * Intigo "cities" ≈ gouvernorats; districts ≈ délégations.
 */
export function resolveIntigoCityId(args: {
  governorate: string
  city?: string
  overrideCityId?: number | null
  cityRegions: IntigoCityRegion[]
}): { cityId: number | null; reason: 'override' | 'matched' | 'unmatched' } {
  if (args.overrideCityId != null && Number.isFinite(args.overrideCityId) && args.overrideCityId > 0) {
    return { cityId: Math.trunc(args.overrideCityId), reason: 'override' }
  }
  const gov =
    mapTnGovernorate(args.governorate) ||
    (args.governorate.trim() ? args.governorate.trim() : null)
  if (!gov) return { cityId: null, reason: 'unmatched' }

  const exact = args.cityRegions.find(
    (r) => r.matchedGov && r.matchedGov.toLowerCase() === gov.toLowerCase() && r.matchKind === 'matched',
  )
  if (exact) return { cityId: exact.externalId, reason: 'matched' }

  const fuzzy = args.cityRegions.find(
    (r) => r.matchedGov && r.matchedGov.toLowerCase() === gov.toLowerCase(),
  )
  if (fuzzy) return { cityId: fuzzy.externalId, reason: 'matched' }

  const byName = args.cityRegions.find(
    (r) => r.name.trim().toLowerCase() === gov.toLowerCase(),
  )
  if (byName) return { cityId: byName.externalId, reason: 'matched' }

  return { cityId: null, reason: 'unmatched' }
}
