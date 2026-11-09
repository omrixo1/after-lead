import { describe, expect, it } from 'vitest'

import { formatRelativeAgo } from '@/lib/relative-ago'

describe('formatRelativeAgo', () => {
  const now = Date.UTC(2026, 9, 24, 20, 0, 0)

  it('instant under 60s', () => {
    expect(formatRelativeAgo(now - 8_000, 'fr', now)).toBe('à l’instant')
    expect(formatRelativeAgo(now - 59_000, 'fr', now)).toBe('à l’instant')
  })

  it('minutes then hours then days', () => {
    expect(formatRelativeAgo(now - 8 * 60_000, 'fr', now)).toBe('il y a 8 min')
    expect(formatRelativeAgo(now - 487_000, 'fr', now)).toBe('il y a 8 min')
    expect(formatRelativeAgo(now - 2 * 3_600_000, 'fr', now)).toBe('il y a 2 h')
    expect(formatRelativeAgo(now - 3 * 86_400_000, 'fr', now)).toBe('il y a 3 j')
  })

  it('en / ar', () => {
    expect(formatRelativeAgo(now - 8_000, 'en', now)).toBe('just now')
    expect(formatRelativeAgo(now - 8 * 60_000, 'en', now)).toBe('8 min ago')
    expect(formatRelativeAgo(now - 8_000, 'ar', now)).toBe('الآن')
  })
})
