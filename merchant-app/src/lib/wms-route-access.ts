/**
 * Who may open a `/app/wms/*` route, from the workspace inventory settings.
 * `pending` while the settings are unknown (never mount a WMS page on a guess).
 */
export type WmsRouteAccess = 'allow' | 'disabled' | 'pending'

export type WmsRouteSettings = {
  wmsEnabled?: boolean
  reservationMode?: 'SHELF' | 'PARCEL_ONLY'
}

const WMS_PREFIX = '/app/wms'

export function isWmsPath(pathname: string): boolean {
  return pathname === WMS_PREFIX || pathname.startsWith(`${WMS_PREFIX}/`)
}

/**
 * « Emplacements (zones & casiers) » (wmsEnabled) only switches the warehouse STRUCTURE: zones, aisles, bins,
 * location codes, put-away and manual moves. Everything else under /app/wms (preparation, packing, ready parcels,
 * labelling, reception, counts, hand-over…) works with locations on or off.
 */
const STRUCTURE_ROUTES = [
  '/app/wms/structure',
  '/app/wms/locations',
  '/app/wms/layout',
  '/app/wms/map',
  '/app/wms/warehouses',
  '/app/wms/move',
  '/app/wms/putaway',
]

function isStructureRoute(pathname: string): boolean {
  const clean = pathname.replace(/\/+$/, '')
  return STRUCTURE_ROUTES.some((r) => clean === r || clean.startsWith(`${r}/`))
}

export function wmsRouteAccess(pathname: string, settings: WmsRouteSettings | undefined): WmsRouteAccess {
  if (!isWmsPath(pathname)) return 'allow'
  if (!settings) return 'pending'
  if (settings.wmsEnabled) return 'allow'
  return isStructureRoute(pathname) ? 'disabled' : 'allow'
}
