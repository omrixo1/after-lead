import {
  afterLeadLabelPrintedOnIntigo,
  isAfterLeadTracking,
  isApiCarrierKey,
  trackingValidForCarrier,
  readCredentialsStatus,
  withCredentialsStatus,
} from './carrier-tracking'

describe('carrier-tracking', () => {
  it('detects After Lead provisional numbers', () => {
    expect(isAfterLeadTracking('AL20261209M7F15815')).toBe(true)
    expect(isAfterLeadTracking('al20261209x')).toBe(true)
    expect(isAfterLeadTracking('NID-100')).toBe(false)
    expect(isAfterLeadTracking('TST123')).toBe(false)
    expect(isAfterLeadTracking('')).toBe(false)
    expect(isAfterLeadTracking(null)).toBe(false)
  })

  it('API carriers = Intigo/Shipper; not none/internal/test', () => {
    expect(isApiCarrierKey('intigo')).toBe(true)
    expect(isApiCarrierKey('shipper')).toBe(true)
    expect(isApiCarrierKey('none')).toBe(false)
    expect(isApiCarrierKey('internal')).toBe(false)
    expect(isApiCarrierKey('test')).toBe(false)
    expect(isApiCarrierKey(null)).toBe(false)
  })

  it('AL tracking valid only for non-API carriers; API needs a real NID', () => {
    expect(trackingValidForCarrier('none', 'AL20261209M7F15815')).toBe(true)
    expect(trackingValidForCarrier('internal', 'AL20261209M7F15815')).toBe(true)
    expect(trackingValidForCarrier('test', 'AL20261209M7F15815')).toBe(true)
    expect(trackingValidForCarrier('test', 'TST99')).toBe(true)
    expect(trackingValidForCarrier('intigo', 'AL20261209M7F15815')).toBe(false)
    expect(trackingValidForCarrier('intigo', 'NID-100')).toBe(true)
    expect(trackingValidForCarrier('shipper', '')).toBe(false)
    expect(trackingValidForCarrier('shipper', null)).toBe(false)
  })

  it('flags an After Lead label printed for an Intigo order', () => {
    expect(
      afterLeadLabelPrintedOnIntigo({
        carrierKey: 'intigo',
        trackingNumber: 'AL20261209M7F15815',
        labelPrintedAt: '2026-12-28T10:00:00.000Z',
      }),
    ).toBe(true)
    expect(
      afterLeadLabelPrintedOnIntigo({
        carrierKey: 'intigo',
        trackingNumber: '12345S7',
        labelPrintedAt: '2026-12-28T10:00:00.000Z',
        shipmentSyncedAt: '2026-12-28T10:05:00.000Z',
      }),
    ).toBe(true)
    expect(
      afterLeadLabelPrintedOnIntigo({
        carrierKey: 'intigo',
        trackingNumber: '12345S7',
        labelPrintedAt: '2026-12-28T10:05:00.000Z',
        shipmentSyncedAt: '2026-12-28T10:04:00.000Z',
      }),
    ).toBe(false)
    expect(
      afterLeadLabelPrintedOnIntigo({
        carrierKey: 'internal',
        trackingNumber: 'AL20261209M7F15815',
        labelPrintedAt: '2026-12-28T10:00:00.000Z',
      }),
    ).toBe(false)
  })

  it('credentials status helpers round-trip', () => {
    expect(readCredentialsStatus(null).status).toBe('untested')
    const refused = withCredentialsStatus({}, { status: 'refused', error: 'Clé API Intigo refusée' })
    expect(readCredentialsStatus(refused)).toMatchObject({
      status: 'refused',
      lastError: expect.stringMatching(/refusée/),
    })
    const ok = withCredentialsStatus(refused, { status: 'ok' })
    expect(readCredentialsStatus(ok).status).toBe('ok')
    expect(readCredentialsStatus(ok).lastError).toBeNull()
  })
})
