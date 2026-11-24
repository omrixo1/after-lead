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

export function wmsRouteAccess(pathname: string, settings: WmsRouteSettings | undefined): WmsRouteAccess {
  if (!isWmsPath(pathname)) return 'allow'
  if (!settings) return 'pending'
  return settings.wmsEnabled ? 'allow' : 'disabled'
}
