import { describe, expect, it } from 'vitest'

import { isWmsPath, wmsRouteAccess } from './wms-route-access'

describe('wmsRouteAccess', () => {
  it('only guards /app/wms and its sub-routes', () => {
    expect(isWmsPath('/app/wms')).toBe(true)
    expect(isWmsPath('/app/wms/preparation')).toBe(true)
    expect(isWmsPath('/app/wmsx')).toBe(false)
    expect(isWmsPath('/app/products/inventory')).toBe(false)
    expect(wmsRouteAccess('/app/orders', { wmsEnabled: false })).toBe('allow')
  })

  it('waits for the settings before deciding', () => {
    expect(wmsRouteAccess('/app/wms/reception', undefined)).toBe('pending')
  })

  it('WMS on: every warehouse route is open', () => {
    for (const p of ['/app/wms/preparation', '/app/wms/reception', '/app/wms/pick/wave/w1', '/app/wms/counts']) {
      expect(wmsRouteAccess(p, { wmsEnabled: true, reservationMode: 'SHELF' })).toBe('allow')
    }
  })

  it('WMS off: warehouse routes show the « WMS disabled » page, deep links included', () => {
    for (const p of ['/app/wms', '/app/wms/pick/t1', '/app/wms/putaway/t1', '/app/wms/locations']) {
      expect(wmsRouteAccess(p, { wmsEnabled: false, reservationMode: 'SHELF' })).toBe('disabled')
    }
  })

  it('WMS off + parcel mode: Preparation / Packing / Labelling / Dotations stay open; warehouse-only routes stay closed', () => {
    const settings = { wmsEnabled: false, reservationMode: 'PARCEL_ONLY' } as const
    for (const p of [
      '/app/wms',
      '/app/wms/preparation',
      '/app/wms/preparation/',
      '/app/wms/dotations',
      '/app/wms/pack',
      '/app/wms/labels',
      '/app/wms/pick',
    ]) {
      expect(wmsRouteAccess(p, settings), p).toBe('allow')
    }
    for (const p of ['/app/wms/pick/t1', '/app/wms/putaway', '/app/wms/locations', '/app/wms/reception', '/app/wms/counts', '/app/wms/layout']) {
      expect(wmsRouteAccess(p, settings), p).toBe('disabled')
    }
  })
})
