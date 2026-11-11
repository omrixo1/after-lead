import { describe, expect, it } from 'vitest'

import { displayProductTitle, isDefaultVariantTitle, variantSubtitle } from '@/lib/variant-display'

describe('variant display', () => {
  it('treats Shopify and manual default variant titles as hidden', () => {
    expect(isDefaultVariantTitle('Default Title')).toBe(true)
    expect(isDefaultVariantTitle('Défaut')).toBe(true)
    expect(isDefaultVariantTitle('defaut')).toBe(true)
    expect(isDefaultVariantTitle('Rouge')).toBe(false)
    expect(variantSubtitle('Défaut')).toBeNull()
  })

  it('uses the caller fallback only when nothing else is known', () => {
    expect(displayProductTitle('Default Title', null, 'Item')).toBe('Item')
    expect(displayProductTitle('', '')).toBe('')
    expect(displayProductTitle('Hoodie', 'Défaut', 'Item')).toBe('Hoodie')
    expect(displayProductTitle('Hoodie', 'Rouge')).toBe('Hoodie — Rouge')
  })
})
