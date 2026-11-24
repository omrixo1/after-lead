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
 * Parcel preparation (packing, ready parcels, labelling) depends on « Colis prêts uniquement » only:
 * these routes stay open with WMS off. Everything else under /app/wms needs WMS.
 */
const PARCEL_ROUTES = ['/app/wms', '/app/wms/preparation', '/app/wms/dotations', '/app/wms/pack', '/app/wms/labels', '/app/wms/pick']

function isParcelRoute(pathname: string): boolean {
  const clean = pathname.replace(/\/+$/, '')
  return PARCEL_ROUTES.includes(clean)
}

export function wmsRouteAccess(pathname: string, settings: WmsRouteSettings | undefined): WmsRouteAccess {
  if (!isWmsPath(pathname)) return 'allow'
  if (!settings) return 'pending'
  if (settings.wmsEnabled) return 'allow'
  if (settings.reservationMode === 'PARCEL_ONLY' && isParcelRoute(pathname)) return 'allow'
  return 'disabled'
}
