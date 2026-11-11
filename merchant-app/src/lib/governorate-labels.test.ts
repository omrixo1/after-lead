import { describe, expect, it } from 'vitest'

import { governorateLabel } from '@/lib/governorate-labels'
import { TN_GOVERNORATES } from '@/lib/tn-governorates'

describe('governorateLabel', () => {
  it('keeps the stored value in FR and EN', () => {
    expect(governorateLabel('Béja', 'fr')).toBe('Béja')
    expect(governorateLabel('Kef', 'en')).toBe('Kef')
  })

  it('shows Arabic names in AR for every canonical governorate', () => {
    for (const gov of TN_GOVERNORATES) {
      const label = governorateLabel(gov, 'ar')
      expect(label).not.toBe(gov)
      expect(label).toMatch(/[\u0600-\u06FF]/)
    }
  })

  it('matches common spelling variants', () => {
    expect(governorateLabel('Beja', 'ar')).toBe('باجة')
    expect(governorateLabel('MEDENINE', 'ar')).toBe('مدنين')
    expect(governorateLabel('Kef', 'ar')).toBe('الكاف')
    expect(governorateLabel('El Kef', 'ar')).toBe('الكاف')
    expect(governorateLabel('La Manouba', 'ar')).toBe('منوبة')
    expect(governorateLabel(' ben-arous ', 'ar')).toBe('بن عروس')
  })

  it('passes unknown, empty and placeholder values through', () => {
    expect(governorateLabel('Paris', 'ar')).toBe('Paris')
    expect(governorateLabel('—', 'ar')).toBe('—')
    expect(governorateLabel(null, 'ar')).toBe('')
    expect(governorateLabel(undefined, 'fr')).toBe('')
  })
})
