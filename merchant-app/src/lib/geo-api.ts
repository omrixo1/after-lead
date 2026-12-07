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

/**
 * `typed`: what the agent types in the address search. `guess`: the customer's raw address, the most specific place
 * named in it first.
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
