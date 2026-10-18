import { cleanCustomerName, joinCustomerName } from './normalized-order'

describe('cleanCustomerName', () => {
  it('supprime un tiret seul (EasySell last_name vide)', () => {
    expect(joinCustomerName('MEd', '-')).toBe('MEd')
    expect(joinCustomerName('Mohamed', '-')).toBe('Mohamed')
    expect(cleanCustomerName('MEd -')).toBe('MEd')
    expect(cleanCustomerName('Mohamed -')).toBe('Mohamed')
    expect(cleanCustomerName('dali -')).toBe('dali')
    expect(cleanCustomerName('dali-')).toBe('dali')
  })

  it('conserve un vrai nom composé', () => {
    expect(joinCustomerName('Jean', 'Dupont')).toBe('Jean Dupont')
    expect(cleanCustomerName('  Jean   Dupont  ')).toBe('Jean Dupont')
  })
})
