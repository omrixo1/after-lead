import {
  formatGregorianDate,
  formatGregorianDateTime,
  GREGORIAN_DATE_LOCALE,
} from './gregorian-date'

describe('gregorian-date — calendrier grégorien forcé (serveur)', () => {
  const sample = new Date('2026-10-21T12:00:00Z')

  it('la locale résout vers gregory + chiffres latins', () => {
    const resolved = new Intl.DateTimeFormat(
      GREGORIAN_DATE_LOCALE,
    ).resolvedOptions()
    expect(resolved.calendar).toBe('gregory')
    expect(resolved.numberingSystem).toBe('latn')
    expect(resolved.calendar).not.toMatch(/islamic/)
  })

  it('formatGregorianDate affiche la date grégorienne', () => {
    const parts = new Intl.DateTimeFormat(GREGORIAN_DATE_LOCALE, {
      day: 'numeric',
      month: 'numeric',
      year: 'numeric',
      timeZone: 'UTC',
    }).formatToParts(sample)
    const get = (type: string) => parts.find((p) => p.type === type)?.value
    expect(get('day')).toBe('21')
    expect(get('month')).toBe('10')
    expect(get('year')).toBe('2026')
    expect(formatGregorianDate(sample, { timeZone: 'UTC' })).toMatch(/2026/)
  })

  it('formatGregorianDateTime ne contient aucun chiffre arabe-oriental', () => {
    expect(formatGregorianDateTime(sample, { timeZone: 'UTC' })).not.toMatch(
      /[٠-٩]/,
    )
  })
})
