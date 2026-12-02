import { displayProductTitle, isNoContactOutcome, isClientRecallOutcome } from './confirmation.types'

describe('confirmation display helpers', () => {
  it('strips Default Title from product labels', () => {
    expect(displayProductTitle('Produit — Default Title')).toBe('Produit')
    expect(displayProductTitle('Default Title')).toBe('Article')
    expect(displayProductTitle('Hoodie', 'Default Title')).toBe('Hoodie')
    expect(displayProductTitle('Hoodie', 'Rouge')).toBe('Hoodie — Rouge')
    expect(displayProductTitle('Hoodie', 'Défaut')).toBe('Hoodie')
  })

  it('says the product once when the shop repeats it as the variant name', () => {
    expect(displayProductTitle('Selling Plans Ski Wax', 'Selling Plans Ski Wax')).toBe('Selling Plans Ski Wax')
    expect(displayProductTitle('Selling Plans Ski Wax — Selling Plans Ski Wax')).toBe('Selling Plans Ski Wax')
    expect(displayProductTitle('Selling Plans Ski Wax', 'Special Selling Plans Ski Wax')).toBe('Special Selling Plans Ski Wax')
    expect(displayProductTitle('Ski Wax', 'Blue')).toBe('Ski Wax — Blue')
  })

  it('classifies outcomes for attempt counters', () => {
    expect(isNoContactOutcome('no_answer')).toBe(true)
    expect(isNoContactOutcome('busy')).toBe(true)
    expect(isNoContactOutcome('phone_off')).toBe(true)
    expect(isNoContactOutcome('recall')).toBe(false)
    expect(isNoContactOutcome('hesitant')).toBe(false)
    expect(isClientRecallOutcome('recall')).toBe(true)
    expect(isClientRecallOutcome('hesitant')).toBe(true)
    expect(isClientRecallOutcome('no_answer')).toBe(false)
  })
})
