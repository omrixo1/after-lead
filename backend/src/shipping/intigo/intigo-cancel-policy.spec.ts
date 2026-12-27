import {
  classifyIntigoCancel,
  intigoCancelOrderTarget,
  parseIntigoStatusCode,
} from './intigo-cancel-policy'

describe('classifyIntigoCancel', () => {
  it('1000–1008: free pickup cancel', () => {
    expect(classifyIntigoCancel(1000)).toEqual({ kind: 'pickup', cancellable: true, blockReason: null })
    expect(classifyIntigoCancel(1008).kind).toBe('pickup')
    expect(intigoCancelOrderTarget('pickup', 'AT_FULFILLMENT')).toBe('CANCELLED')
  })

  it('2xxx: warehouse return, keep Retour en cours', () => {
    expect(classifyIntigoCancel(2004)).toEqual({ kind: 'warehouse', cancellable: true, blockReason: null })
    expect(classifyIntigoCancel(2100).kind).toBe('warehouse')
    expect(intigoCancelOrderTarget('warehouse', 'SHIPPED')).toBe('RETURN_IN_TRANSIT')
  })

  it('3xxx: request, order status stays', () => {
    expect(classifyIntigoCancel(3100)).toEqual({ kind: 'transit', cancellable: true, blockReason: null })
    expect(intigoCancelOrderTarget('transit', 'SHIPPED')).toBe('KEEP')
  })

  it('4xxx / 5xxx / 6000+ / already cancelled: blocked', () => {
    expect(classifyIntigoCancel(4000)).toMatchObject({ cancellable: false, blockReason: 'route' })
    expect(classifyIntigoCancel(5000)).toMatchObject({ cancellable: false, blockReason: 'delivered' })
    expect(classifyIntigoCancel(6000)).toMatchObject({ cancellable: false, blockReason: 'returning' })
    expect(classifyIntigoCancel(6900)).toMatchObject({ cancellable: false, blockReason: 'returning' })
    expect(classifyIntigoCancel(1100)).toMatchObject({ cancellable: false, blockReason: 'cancelled' })
    expect(classifyIntigoCancel(9004)).toMatchObject({ cancellable: false, blockReason: 'cancelled' })
  })

  it('parses carrierStatusRaw', () => {
    expect(parseIntigoStatusCode('1000')).toBe(1000)
    expect(parseIntigoStatusCode(null)).toBeNull()
  })
})
