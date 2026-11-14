import {
  formatTemplateCode,
  looksLikeTemplateCode,
  orderPrepackSignature,
  prepackSignature,
} from './wms-prepack-match'

describe('pre-packed parcel matching', () => {
  it('same contents in any order give the same signature', () => {
    expect(prepackSignature([{ variantId: 'b', qty: 1 }, { variantId: 'a', qty: 2 }])).toBe('a:2|b:1')
    expect(prepackSignature([{ variantId: 'a', qty: 1 }, { variantId: 'b', qty: 1 }, { variantId: 'a', qty: 1 }])).toBe(
      'a:2|b:1',
    )
  })

  it('orders match exactly: quantities count, unmapped lines never match', () => {
    expect(orderPrepackSignature([{ variantId: 'a', quantity: 1 }])).toBe('a:1')
    expect(orderPrepackSignature([{ variantId: 'a', quantity: 2 }])).toBe('a:2')
    expect(orderPrepackSignature([{ variantId: 'a', quantity: 1 }, { variantId: null, quantity: 1 }])).toBeNull()
    expect(orderPrepackSignature([{ variantId: 'a', quantity: 0 }])).toBeNull()
    expect(orderPrepackSignature(null)).toBeNull()
  })

  it('template codes', () => {
    expect(formatTemplateCode(12)).toBe('PK-000012')
    expect(looksLikeTemplateCode(' pk-000012 ')).toBe(true)
    expect(looksLikeTemplateCode('PK-12')).toBe(false)
    expect(looksLikeTemplateCode('6191234567890')).toBe(false)
  })
})
