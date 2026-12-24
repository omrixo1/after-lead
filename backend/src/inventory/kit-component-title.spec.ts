import { kitComponentDisplayTitle } from './kit-component-title'

describe('kitComponentDisplayTitle', () => {
  it('uses the product name when the variant is Default Title', () => {
    expect(kitComponentDisplayTitle('Gélules', 'Default Title')).toBe('Gélules')
    expect(kitComponentDisplayTitle('Gel', 'Défaut')).toBe('Gel')
  })

  it('keeps a real variant name next to the product', () => {
    expect(kitComponentDisplayTitle('Sérum', '30 ml')).toBe('Sérum — 30 ml')
  })
})
