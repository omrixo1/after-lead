import { hasIntigoNid, intigoBordereauIsCurrent } from './intigo-ready'
import { intigoNidScan } from './intigo-label-scan'

describe('Intigo NID gates', () => {
  it('accepts a real NID and refuses an After Lead number', () => {
    expect(hasIntigoNid('12345S7')).toBe(true)
    expect(hasIntigoNid('AL202612281018D5AC8F')).toBe(false)
    expect(hasIntigoNid(null)).toBe(false)
  })

  it('counts the bordereau as current only after the NID was stored and then printed', () => {
    const synced = new Date('2026-12-28T10:00:00Z')
    expect(
      intigoBordereauIsCurrent({
        carrierKey: 'intigo',
        trackingNumber: '12345S7',
        shipmentSyncedAt: synced,
        labelPrintedAt: new Date('2026-12-28T10:05:00Z'),
        labelVersion: 1,
        labelPrintedVersion: 1,
      }),
    ).toBe(true)
    expect(
      intigoBordereauIsCurrent({
        carrierKey: 'intigo',
        trackingNumber: 'AL202612281018D5AC8F',
        shipmentSyncedAt: synced,
        labelPrintedAt: new Date('2026-12-28T10:05:00Z'),
        labelVersion: 1,
        labelPrintedVersion: 1,
      }),
    ).toBe(false)
    expect(
      intigoBordereauIsCurrent({
        carrierKey: 'intigo',
        trackingNumber: '12345S7',
        shipmentSyncedAt: synced,
        labelPrintedAt: new Date('2026-12-28T09:00:00Z'),
        labelVersion: 1,
        labelPrintedVersion: 1,
      }),
    ).toBe(false)
  })

  it('scanning the NID works once it is stored', () => {
    expect(intigoNidScan('intigo', '12345S7', '12345S7')).toBe('accept')
    expect(intigoNidScan('intigo', null, '12345S7')).toBe('need_nid')
  })
})
