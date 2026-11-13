import { describe, expect, it } from 'vitest'

import { hasShipperAccount } from '@/lib/shipper-api'

describe('hasShipperAccount', () => {
  it('no account, or not loaded: show the connect form', () => {
    expect(hasShipperAccount(null)).toBe(false)
    expect(hasShipperAccount(undefined)).toBe(false)
    expect(hasShipperAccount({ connected: false })).toBe(false)
  })

  it('connected or in error: list the account', () => {
    expect(hasShipperAccount({ connected: true, accountId: 'a1', status: 'CONNECTED' })).toBe(true)
    expect(hasShipperAccount({ connected: false, accountId: 'a1', status: 'ERROR' })).toBe(true)
  })

  it('disconnected: connect form again', () => {
    expect(hasShipperAccount({ connected: false, accountId: 'a1', status: 'DISCONNECTED' })).toBe(false)
  })
})
