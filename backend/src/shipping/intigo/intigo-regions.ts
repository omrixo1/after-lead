import { mapTnGovernorate, TN_GOVERNORATES } from '../../orders/tn-governorates'
import { matchDivision, type ShipperDivision } from '../../fulfillment/shipper/shipper-divisions'

export type RegionMatchKind = 'matched' | 'fuzzy' | 'unmatched'

const GOV_OPTIONS: ShipperDivision[] = TN_GOVERNORATES.map((name, i) => ({
  id: i + 1,
  name,
  level: 1,
  parent_id: null,
}))

/**
 * Ville Intigo → gouvernorat After Lead : exact (alias canoniques), puis
 * normalisé, puis flou — même approche que les divisions Shipper.
 */
export function matchCityToGovernorate(name: string): {
  matchedGov: string | null
  matchKind: RegionMatchKind
} {
  const canonical = mapTnGovernorate(name)
  if (canonical) return { matchedGov: canonical, matchKind: 'matched' }
  const hit = matchDivision(name, GOV_OPTIONS)
  if (!hit) return { matchedGov: null, matchKind: 'unmatched' }
  if (hit.confident) return { matchedGov: hit.division.name, matchKind: 'matched' }
  return { matchedGov: hit.division.name, matchKind: 'fuzzy' }
}
