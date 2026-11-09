import { describe, expect, it } from 'vitest'

import {
  ALLOWED_TRANSITIONS_API,
  FULFILLMENT_ONLY_TARGETS_API,
  allowedUiTransitions,
} from './orders-api'

describe('manual status dropdown targets', () => {
  it('never offers PACKING / READY_TO_SHIP / SHIPPED', () => {
    for (const targets of Object.values(ALLOWED_TRANSITIONS_API)) {
      for (const blocked of FULFILLMENT_ONLY_TARGETS_API) {
        expect(targets).not.toContain(blocked)
      }
    }
    expect(allowedUiTransitions('confirmed')).not.toContain('packing')
    expect(allowedUiTransitions('confirmed')).not.toContain('ready')
    expect(allowedUiTransitions('stock')).not.toContain('packing')
    expect(allowedUiTransitions('packing')).not.toContain('ready')
    expect(allowedUiTransitions('ready')).not.toContain('shipped')
  })
})
