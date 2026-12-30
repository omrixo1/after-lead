import { describe, expect, it } from 'vitest'
import { formatOrderNumber, formatOrderRef } from './format-order-ref'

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

describe('formatOrderNumber', () => {
  it('garde le numéro boutique ou manuel', () => {
    expect(formatOrderNumber('#M12')).toBe('#M12')
    expect(formatOrderNumber('1026')).toBe('#1026')
  })

  it('n’utilise jamais l’id interne', () => {
    expect(formatOrderNumber(null)).toBe('—')
    expect(formatOrderNumber('')).toBe('—')
  })
})
