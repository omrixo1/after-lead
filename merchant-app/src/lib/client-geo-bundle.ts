/** Lazy chunk: Tunisian localities + the shared matcher. Loaded once per session by the address card. */
export { geoIndex, guessDeliveryZone, localitiesOf, prepareGeoIndex, searchDelegations, searchGeo } from '../../../packages/shared/src/geo-search'
export type { GeoPlace, GeoPlaceKind } from '../../../packages/shared/src/geo-search'
export { TN_LOCALITIES } from '../../../packages/shared/src/tn-localities-data'
