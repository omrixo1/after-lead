import { isTransientError } from './shipment-prepare-queue.service'

describe('isTransientError', () => {
  it('retries network / 5xx / 429', () => {
    expect(isTransientError('timeout')).toBe(true)
    expect(isTransientError('503 Service Unavailable')).toBe(true)
    expect(isTransientError('429 Too Many Requests')).toBe(true)
  })

  it('never retries Intigo 402 / Solde insuffisant (no create loop)', () => {
    expect(isTransientError('Solde Intigo insuffisant')).toBe(false)
    expect(isTransientError('402 Payment Required')).toBe(false)
    expect(isTransientError('shipping.intigoInsufficientBalance')).toBe(false)
    expect(isTransientError('Clé API Intigo refusée')).toBe(false)
  })
})
