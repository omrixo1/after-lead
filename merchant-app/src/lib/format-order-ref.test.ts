import { describe, expect, it } from 'vitest'
import { formatOrderRef } from './format-order-ref'

describe('formatOrderRef', () => {
  it('ne double pas le # déjà présent', () => {
    expect(formatOrderRef('#1026')).toBe('#1026')
  })

  it('ajoute # si absent', () => {
    expect(formatOrderRef('1026')).toBe('#1026')
  })

  it('fallback id court', () => {
    expect(formatOrderRef(null, 'abcdef12zzzz')).toBe('#abcdef12')
  })
})
