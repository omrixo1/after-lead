import { describe, expect, it } from 'vitest'

import {
  computeDeltaPct,
  formatAnalyticsDeltaChip,
  resolveAnalyticsDelta,
} from '@/lib/analytics-delta'

describe('analytics delta', () => {
  it('computes (current − previous) ÷ previous, never a fake % when previous is 0', () => {
    expect(computeDeltaPct(36, 0)).toBeNull()
    expect(computeDeltaPct(79, 0)).toBeNull()
    expect(computeDeltaPct(10, 0)).toBeNull()
    expect(computeDeltaPct(0, 0)).toBeNull()
    expect(computeDeltaPct(12, 10)).toBe(20)
    expect(computeDeltaPct(8, 10)).toBe(-20)
    expect(computeDeltaPct(36, 18)).toBe(100)
  })

  it('resolves Nouveau when previous is empty and current > 0', () => {
    expect(resolveAnalyticsDelta(null, 36, 0)).toEqual({ kind: 'new' })
    expect(resolveAnalyticsDelta(null, 79, 0)).toEqual({ kind: 'new' })
    expect(resolveAnalyticsDelta(null, 0, 0)).toEqual({ kind: 'none' })
    expect(resolveAnalyticsDelta(null, 36)).toEqual({ kind: 'none' })
    expect(resolveAnalyticsDelta(0, 5, 10)).toEqual({ kind: 'zero' })
    expect(resolveAnalyticsDelta(20, 10, 5)).toEqual({ kind: 'up', pct: 20 })
    expect(resolveAnalyticsDelta(-8, 10, 20)).toEqual({ kind: 'down', pct: -8 })
  })

  it('formats chips with Nouveau / — / ↑↓ %, never absolute diffs as %', () => {
    expect(formatAnalyticsDeltaChip({ kind: 'new' }, 'Nouveau').text).toBe('Nouveau')
    expect(formatAnalyticsDeltaChip({ kind: 'none' }, 'Nouveau').text).toBe('—')
    expect(formatAnalyticsDeltaChip({ kind: 'zero' }, 'Nouveau').text).toBe('0 %')
    expect(formatAnalyticsDeltaChip({ kind: 'up', pct: 12 }, 'Nouveau')).toEqual({
      text: '↑ 12 %',
      tone: 'up',
    })
    // Absolute +36 must not appear: previous 0 → Nouveau via null delta.
    const pct = computeDeltaPct(36, 0)
    const chip = formatAnalyticsDeltaChip(resolveAnalyticsDelta(pct, 36, 0), 'Nouveau')
    expect(chip.text).toBe('Nouveau')
  })
})
