import { describe, expect, it } from 'vitest'

import { classifyIntigoCancel, intigoCancelOutcomeKey } from './intigo-cancel-policy'

describe('classifyIntigoCancel', () => {
  it('maps Partner V3 cancel outcomes', () => {
    expect(classifyIntigoCancel(1000).kind).toBe('pickup')
    expect(intigoCancelOutcomeKey(classifyIntigoCancel(1000))).toBe('orders.intigo.cancelOutcomePickup')
    expect(classifyIntigoCancel(2004).kind).toBe('warehouse')
    expect(classifyIntigoCancel(3100).kind).toBe('transit')
    expect(classifyIntigoCancel(4000).cancellable).toBe(false)
    expect(intigoCancelOutcomeKey(classifyIntigoCancel(4000))).toBe('orders.intigo.cancelBlockedRoute')
    expect(intigoCancelOutcomeKey(classifyIntigoCancel(5000))).toBe('orders.intigo.cancelBlockedDelivered')
    expect(intigoCancelOutcomeKey(classifyIntigoCancel(6000))).toBe('orders.intigo.cancelBlockedReturning')
  })
})
