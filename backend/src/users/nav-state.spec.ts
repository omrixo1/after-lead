import { sanitizeNavState } from './nav-state-sanitize'

describe('sanitizeNavState', () => {
  it('conserve les ids connus à valeur booléenne', () => {
    expect(
      sanitizeNavState({ orders: false, 'settings.workflow': true, 'settings.inventory': false }),
    ).toEqual({ orders: false, 'settings.workflow': true, 'settings.inventory': false })
  })

  it('ignore les ids inconnus et les valeurs non booléennes', () => {
    expect(
      sanitizeNavState({
        orders: 'non',
        inconnu: false,
        products: 0,
        'settings.teams': null,
      }),
    ).toEqual({})
  })

  it('renvoie {} pour les entrées non objets', () => {
    expect(sanitizeNavState(undefined)).toEqual({})
    expect(sanitizeNavState(null)).toEqual({})
    expect(sanitizeNavState('orders')).toEqual({})
    expect(sanitizeNavState([true])).toEqual({})
  })
})
