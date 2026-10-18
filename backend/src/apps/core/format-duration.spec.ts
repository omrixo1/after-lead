import { formatDurationFr } from './format-duration'

describe('formatDurationFr', () => {
  it('minutes sous 1 h', () => {
    expect(formatDurationFr(45 * 60_000)).toBe('45 min')
  })
  it('heures sous 48 h', () => {
    expect(formatDurationFr(736 * 60_000)).toBe('12 h')
  })
  it('jours au-delà', () => {
    expect(formatDurationFr(50 * 60 * 60_000)).toBe('2 j')
  })
})
