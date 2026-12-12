import { describe, expect, it } from 'vitest'

import {
  formatMoneyTn,
  formatMoneyTnCompact,
  resolveDelta,
} from './home-format'

describe('home-format', () => {
  it('formate les montants TND fr-TN (3 décimales + séparateur)', () => {
    expect(formatMoneyTn(15981.3, 'fr-TN')).toMatch(/15[\s\u202f]?981,300 TND/)
    expect(formatMoneyTn(0, 'fr-TN')).toBe('0,000 TND')
  })

  it('compacte les grandes valeurs sur les cartes', () => {
    expect(formatMoneyTnCompact(15981.3, 'fr-TN')).toBe('16 k TND')
    expect(formatMoneyTnCompact(500, 'fr-TN')).toMatch(/500,000 TND/)
  })

  it('deltas : Nouveau / — / ±0 / sens', () => {
    expect(resolveDelta(null, 12, 0)).toEqual({ kind: 'new' })
    expect(resolveDelta(null, 0, 0)).toEqual({ kind: 'none' })
    expect(resolveDelta(null, 12)).toEqual({ kind: 'none' })
    expect(resolveDelta(0, 5)).toEqual({ kind: 'zero' })
    expect(resolveDelta(12.5, 10)).toEqual({ kind: 'up', pct: 12.5 })
    expect(resolveDelta(-8, 10)).toEqual({ kind: 'down', pct: -8 })
  })
})
