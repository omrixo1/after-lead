import { assertStrongPassword } from './password-policy'

describe('assertStrongPassword', () => {
  it('accepte un mot de passe solide', () => {
    expect(() => assertStrongPassword('Plateforme!2026', 'owner@afterlead.io')).not.toThrow()
  })

  it('refuse un mot de passe court, simple, ou identique à l’email', () => {
    expect(() => assertStrongPassword('court1!A')).toThrow(/12 caractères/)
    expect(() => assertStrongPassword('seulementdeslettres')).toThrow(/symbole/)
    expect(() => assertStrongPassword('Owner1@afterlead.io', 'owner1@afterlead.io')).toThrow(/email/)
  })
})
