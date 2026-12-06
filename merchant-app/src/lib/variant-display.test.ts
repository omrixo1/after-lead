import { describe, expect, it } from 'vitest'

import { displayProductTitle, isDefaultVariantTitle, splitLineTitle, variantSubtitle } from '@/lib/variant-display'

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

  it('shows the product name once: « X — X », « X — X — X », a variant named like its product', () => {
    expect(displayProductTitle('Selling Plans Ski Wax — Selling Plans Ski Wax')).toBe('Selling Plans Ski Wax')
    expect(displayProductTitle('Selling Plans Ski Wax - Selling Plans Ski Wax', 'Selling Plans Ski Wax')).toBe('Selling Plans Ski Wax')
    expect(displayProductTitle('Selling Plans Ski Wax', 'Selling Plans Ski Wax — Selling Plans Ski Wax')).toBe('Selling Plans Ski Wax')
    expect(displayProductTitle('Selling Plans Ski Wax', 'Large')).toBe('Selling Plans Ski Wax — Large')
  })
})

describe('splitLineTitle', () => {
  it('shows the product once and the variant only when it adds something', () => {
    expect(splitLineTitle('Wax — Special Wax', 'Special Wax')).toEqual({ product: 'Wax', variant: 'Special Wax' })
    expect(splitLineTitle('Wax — Default Title', 'Default Title')).toEqual({ product: 'Wax', variant: null })
    expect(splitLineTitle('Wax — Wax', 'Wax')).toEqual({ product: 'Wax', variant: null })
    expect(splitLineTitle('Tee — Red / M', 'Red / M')).toEqual({ product: 'Tee', variant: 'Red / M' })
    expect(splitLineTitle('', null, 'Article')).toEqual({ product: 'Article', variant: null })
  })
})
