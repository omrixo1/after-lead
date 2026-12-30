import { HEARTBEAT_INTERVAL_MS, LOCK_TTL_MS, PREFETCH_TTL_MS, SLA_MS } from './confirmation.types'

describe('confirmation queue constants', () => {
  it('CURRENT lock TTL is 10 minutes and heartbeat is 20 seconds', () => {
    expect(LOCK_TTL_MS).toBe(10 * 60 * 1000)
    expect(HEARTBEAT_INTERVAL_MS).toBe(20 * 1000)
    expect(PREFETCH_TTL_MS).toBe(2 * 60 * 1000)
  })

  it('SLA window is 24h', () => {
    expect(SLA_MS).toBe(24 * 60 * 60 * 1000)
  })
})
