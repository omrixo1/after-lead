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

  it('locations off: the structure routes show the « locations disabled » page, deep links included', () => {
    for (const p of [
      '/app/wms/structure',
      '/app/wms/locations',
      '/app/wms/layout',
      '/app/wms/map',
      '/app/wms/warehouses/w1/layout',
      '/app/wms/move',
      '/app/wms/putaway',
      '/app/wms/putaway/t1',
    ]) {
      for (const reservationMode of ['SHELF', 'PARCEL_ONLY'] as const) {
        expect(wmsRouteAccess(p, { wmsEnabled: false, reservationMode }), `${reservationMode} ${p}`).toBe('disabled')
      }
    }
  })

  it('locations off: preparation, packing, parcels, labelling, reception, counts, hand-over stay open in both modes', () => {
    for (const reservationMode of ['SHELF', 'PARCEL_ONLY'] as const) {
      for (const p of [
        '/app/wms',
        '/app/wms/preparation',
        '/app/wms/colis-prets',
        '/app/wms/dotations',
        '/app/wms/pack',
        '/app/wms/labels',
        '/app/wms/pick',
        '/app/wms/pick/t1',
        '/app/wms/pick/wave/w1',
        '/app/wms/reception',
        '/app/wms/counts',
        '/app/wms/team',
      ]) {
        expect(wmsRouteAccess(p, { wmsEnabled: false, reservationMode }), `${reservationMode} ${p}`).toBe('allow')
      }
    }
  })
})
