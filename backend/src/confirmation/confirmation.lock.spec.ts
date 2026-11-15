import { LOCK_TTL_MS, SLA_MS } from './confirmation.types'

describe('confirmation queue constants', () => {
  it('lock TTL is 2 minutes', () => {
    expect(LOCK_TTL_MS).toBe(2 * 60 * 1000)
  })

  it('SLA window is 24h', () => {
    expect(SLA_MS).toBe(24 * 60 * 60 * 1000)
  })
})
