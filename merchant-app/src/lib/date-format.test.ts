import { describe, expect, it } from 'vitest'

import { appDateLocale } from './date-format'

const SAMPLE = new Date('2026-10-21T12:00:00Z')

describe('appDateLocale — calendrier grégorien forcé', () => {
  it.each(['fr', 'en', 'ar'] as const)(
    '%s : resolvedOptions().calendar vaut gregory',
    (locale) => {
      const fmt = new Intl.DateTimeFormat(appDateLocale(locale))
      expect(fmt.resolvedOptions().calendar).toBe('gregory')
    },
  )

  it('arabe : chiffres latins par défaut', () => {
    const fmt = new Intl.DateTimeFormat(appDateLocale('ar'), {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    })
    expect(fmt.resolvedOptions().numberingSystem).toBe('latn')
    expect(fmt.format(SAMPLE)).toMatch(/[0-9]/)
    expect(fmt.format(SAMPLE)).not.toMatch(/[٠-٩]/)
  })

  it('arabe : chiffres arabes uniquement sur choix explicite', () => {
    const fmt = new Intl.DateTimeFormat(appDateLocale('ar', 'arab'), {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    })
    expect(fmt.resolvedOptions().calendar).toBe('gregory')
    expect(fmt.resolvedOptions().numberingSystem).toBe('arab')
    expect(fmt.format(SAMPLE)).toMatch(/[٠-٩]/)
  })

  it('arabe : la date affichée est la date grégorienne (21 octobre 2026)', () => {
    const parts = new Intl.DateTimeFormat(appDateLocale('ar'), {
      day: 'numeric',
      month: 'numeric',
      year: 'numeric',
      timeZone: 'UTC',
    }).formatToParts(SAMPLE)
    const get = (type: string) => parts.find((p) => p.type === type)?.value
    expect(get('day')).toBe('21')
    expect(get('month')).toBe('10')
    expect(get('year')).toBe('2026')
  })

  it('aucune locale ne résout vers un calendrier islamique', () => {
    for (const locale of ['fr', 'en', 'ar'] as const) {
      for (const numbering of ['latn', 'arab'] as const) {
        const cal = new Intl.DateTimeFormat(
          appDateLocale(locale, numbering),
        ).resolvedOptions().calendar
        expect(cal).not.toMatch(/islamic/)
      }
    }
  })

  it.each(['fr', 'en', 'ar'] as const)('%s : horloge 24 h (21:45, jamais PM)', (locale) => {
    const out = new Date('2026-11-29T20:45:00Z').toLocaleTimeString(appDateLocale(locale), {
      timeStyle: 'short',
      timeZone: 'Africa/Tunis',
    })
    expect(out).toContain('21:45')
    expect(out).not.toMatch(/PM|AM|م|ص/)
  })
})
