import {
  confirmationRateFromOutcomes,
  confirmationRatePct,
  countConfirmationRate,
  isConfirmationTreated,
  isCountedAgentConfirmation,
  rateDeltaPoints,
} from '@afterlead/shared'

describe('confirmation rate helper', () => {
  it('counts confirmed ÷ treated and skips pending, callback, no-answer, duplicates and tests', () => {
    const orders = [
      { status: 'CONFIRMED', confirmedAt: new Date() },
      { status: 'AWAITING_STOCK', confirmedAt: new Date() },
      { status: 'DELIVERED', confirmedAt: new Date() },
      { status: 'CANCELLED' },
      { status: 'PENDING', outcomes: ['price_refuse'] },
      { status: 'PENDING' },
      { status: 'POSTPONED' },
      { status: 'UNREACHABLE' },
      { status: 'CONFIRMED', tags: ['duplicate'] },
      { status: 'CANCELLED', tags: ['test'] },
    ]
    expect(countConfirmationRate(orders)).toEqual({ confirmed: 3, treated: 5 })
    expect(confirmationRatePct(3, 5)).toBe(60)
    expect(isConfirmationTreated({ status: 'POSTPONED' })).toBe(false)
    expect(isConfirmationTreated({ status: 'UNREACHABLE' })).toBe(false)
  })

  it('returns null when nothing was treated, and rate deltas in points', () => {
    expect(confirmationRatePct(0, 0)).toBeNull()
    expect(rateDeltaPoints(82.4, 62.9)).toBe(19.5)
    expect(rateDeltaPoints(50, null)).toBeNull()
    expect(confirmationRateFromOutcomes(['confirmed', 'cancelled', 'no_answer', 'recall', 'duplicate'])).toBe(50)
  })

  it('counts a confirmed outcome in Attente colis / stock, not POSTPONED', () => {
    expect(isCountedAgentConfirmation({ outcome: 'confirmed', nextStatus: 'CONFIRMED' })).toBe(true)
    expect(isCountedAgentConfirmation({ outcome: 'confirmed', nextStatus: 'AWAITING_PARCEL' })).toBe(true)
    expect(isCountedAgentConfirmation({ outcome: 'confirmed', nextStatus: 'AWAITING_STOCK' })).toBe(true)
    expect(isCountedAgentConfirmation({ outcome: 'confirmed', confirmStatus: 'POSTPONED' })).toBe(false)
    expect(isCountedAgentConfirmation({ outcome: 'confirmed', nextStatus: 'POSTPONED' })).toBe(false)
    expect(isCountedAgentConfirmation({ outcome: 'recall', nextStatus: 'POSTPONED' })).toBe(false)
  })
})
