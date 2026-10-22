import { availableOf } from './inventory.types'

/**
 * Rejoue le walkthrough After Lead PROXIMITY a–g avec les formules post-audit.
 * Niveaux : Tunis 30/0 ; Sfax 20/0. Hors stock OFF.
 */
describe('Walkthrough a–g (After Lead · PROXIMITY)', () => {
  type L = { onHand: number; reserved: number }
  const avail = (l: L) => availableOf(l, false)

  it('a→g chiffres', () => {
    const tunis: L = { onHand: 30, reserved: 0 }
    const sfax: L = { onHand: 20, reserved: 0 }

    // a) Cmd1 Sfax ×5 → RESERVE Sfax
    sfax.reserved += 5
    expect(avail(sfax)).toBe(15)
    expect(avail(tunis)).toBe(30)

    // b) Cmd2 Sousse ×3 → Tunis (pas de WH Sousse)
    tunis.reserved += 3
    expect(avail(tunis)).toBe(27)
    expect(avail(sfax)).toBe(15)

    // c) Cmd3 Sfax ×18 → Sfax 15<18 → Tunis 27≥18
    tunis.reserved += 18
    expect(avail(tunis)).toBe(9)
    expect(avail(sfax)).toBe(15)

    // d) Transfert 10 Tunis→Sfax refusé (dispo 9)
    expect(avail(tunis)).toBeLessThan(10)

    // e) Annuler Cmd1 → RELEASE Sfax
    sfax.reserved -= 5
    expect(avail(sfax)).toBe(20)
    expect(avail(tunis)).toBe(9)

    // f) Expédier Cmd2 ×3 → SHIP Tunis
    tunis.onHand -= 3
    tunis.reserved -= 3
    expect(tunis).toEqual({ onHand: 27, reserved: 18 })
    expect(avail(tunis)).toBe(9)

    // g) RETURN_IN Cmd2
    tunis.onHand += 3
    expect(tunis).toEqual({ onHand: 30, reserved: 18 })
    expect(avail(tunis)).toBe(12)
    expect(avail(sfax)).toBe(20)
  })
})

describe('Walkthrough Boutique 2 locations', () => {
  it('Disponible = stock boutique (miroir) − réservations locales', () => {
    const tunis = { onHand: 10, reserved: 2 }
    const sfax = { onHand: 7, reserved: 0 }
    expect(availableOf(tunis, true)).toBe(8)
    expect(availableOf(sfax, true)).toBe(7)
    expect(availableOf(tunis, false)).toBe(8)
  })
})
