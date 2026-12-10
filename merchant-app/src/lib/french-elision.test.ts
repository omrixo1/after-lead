import { describe, expect, it } from 'vitest'

import { frenchDe } from '@/lib/french-elision'

describe('frenchDe', () => {
  it('uses d’ before a vowel or h', () => {
    expect(frenchDe('Ahmed')).toBe("d'Ahmed")
    expect(frenchDe('Émile')).toBe("d'Émile")
    expect(frenchDe('Omar')).toBe("d'Omar")
    expect(frenchDe('Yassine')).toBe("d'Yassine")
    expect(frenchDe('Habib')).toBe("d'Habib")
  })

  it('uses de before a consonant', () => {
    expect(frenchDe('Marie')).toBe('de Marie')
    expect(frenchDe('Karim')).toBe('de Karim')
  })
})
