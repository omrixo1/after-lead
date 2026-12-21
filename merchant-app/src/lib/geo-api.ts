import { canonicalGovernorate } from '@afterlead/shared'

import { apiFetch } from '@/lib/api'

export type GeoPlaceKind = 'locality' | 'delegation' | 'governorate'

/** A Tunisian place of the reference data (La Poste localités + délégations + gouvernorats). */
export type GeoPlace = {
  kind: GeoPlaceKind
  locality: string | null
  localityAr: string | null
  delegation: string | null
  delegationAr: string | null
  governorate: string
  governorateAr: string | null
  zip: string | null
}

/** Does the order's carrier deliver the place (null: no zone list known) and its fee from the carrier tariff. */
export type GeoCoverage = { covered: boolean | null; fee: number }

export type GeoSearchItem = GeoPlace & { coverage: GeoCoverage | null }

export type GeoSearchResponse = {
  items: GeoSearchItem[]
  carrier: { id: string; name: string; carrierKey: string } | null
}

export type GeoCarrierCoverage = {
  carrier: { id: string; name: string; carrierKey: string }
  coveredGovernorates: string[] | null
  baseFee: number
  tariff: {
    baseDeliveryFee: number
    zones: Array<{ governorate: string; delegation: string | null; deliveryFee: number }>
  } | null
}

export type GeoCarrierCoverageResponse = GeoCarrierCoverage | { carrier: null }

function fold(s: string | null | undefined): string {
  return (s ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
}

function round3(n: number) {
  return Math.round(n * 1000) / 1000
}

/** Same délégation → gouvernorat → base resolution as the API tariff. */
export function coverageOfPlace(
  ctx: GeoCarrierCoverageResponse | null | undefined,
  place: Pick<GeoPlace, 'governorate' | 'delegation'>,
): GeoCoverage | null {
  if (!ctx?.carrier) return null
  const gov = fold(place.governorate)
  const del = fold(place.delegation)
  let fee = ctx.baseFee
  if (ctx.tariff) {
    fee = ctx.tariff.baseDeliveryFee
    if (gov && del) {
      const hit = ctx.tariff.zones.find(
        (z) => fold(z.governorate) === gov && z.delegation != null && fold(z.delegation) === del,
      )
      if (hit) fee = hit.deliveryFee
      else {
        const govHit = ctx.tariff.zones.find(
          (z) => fold(z.governorate) === gov && (z.delegation == null || z.delegation === ''),
        )
        if (govHit) fee = govHit.deliveryFee
      }
    } else if (gov) {
      const govHit = ctx.tariff.zones.find(
        (z) => fold(z.governorate) === gov && (z.delegation == null || z.delegation === ''),
      )
      if (govHit) fee = govHit.deliveryFee
    }
  }
  const canon = canonicalGovernorate(place.governorate) ?? place.governorate
  const covered = ctx.coveredGovernorates
    ? ctx.coveredGovernorates.some((g) => (canonicalGovernorate(g) ?? g) === canon)
    : null
  return { covered, fee: round3(fee) }
}

/**
 * `typed`: what the agent types in the address search. `guess`: the customer's raw address, the most specific place
 * named in it first. Kept for API clients; the merchant app searches locally.
 */
export function searchGeo(
  token: string,
  args: { q: string; mode?: 'typed' | 'guess'; carrierAccountId?: string | null; limit?: number },
  signal?: AbortSignal,
) {
  const p = new URLSearchParams({ q: args.q })
  if (args.mode === 'guess') p.set('mode', 'guess')
  if (args.limit) p.set('limit', String(args.limit))
  if (args.carrierAccountId) p.set('carrierAccountId', args.carrierAccountId)
  return apiFetch<GeoSearchResponse>(`/geo/search?${p}`, { token, signal })
}

/** Coverage + fee of the place already on the order (collapsed address card). */
export function fetchGeoPlaceCoverage(
  token: string,
  args: { gov: string; delegation: string; locality?: string; zip?: string; carrierAccountId: string },
  signal?: AbortSignal,
) {
  const p = new URLSearchParams({ gov: args.gov, delegation: args.delegation, carrierAccountId: args.carrierAccountId })
  if (args.locality) p.set('locality', args.locality)
  if (args.zip) p.set('zip', args.zip)
  return apiFetch<GeoSearchResponse>(`/geo/search?${p}`, { token, signal })
}

/** Carrier zones + tariff, once per session. */
export function fetchGeoCarrierCoverage(token: string, carrierAccountId: string, signal?: AbortSignal) {
  const p = new URLSearchParams({ carrierAccountId })
  return apiFetch<GeoCarrierCoverageResponse>(`/geo/coverage?${p}`, { token, signal })
}
