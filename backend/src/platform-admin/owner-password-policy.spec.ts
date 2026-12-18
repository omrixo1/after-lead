import { assertOwnerPassword } from './owner-password-policy'

describe('assertOwnerPassword', () => {
  it('accepte un mot de passe conforme', () => {
    expect(() => assertOwnerPassword('InitialPass9!', 'owner@example.com')).not.toThrow()
  })

  it('refuse court, sans lettre/chiffre, ou égal à l’email', () => {
    expect(() => assertOwnerPassword('short1Aa')).toThrow(/10 caractères/)
    expect(() => assertOwnerPassword('onlyletters')).toThrow(/lettre et un chiffre/)
    expect(() => assertOwnerPassword('1234567890')).toThrow(/lettre et un chiffre/)
    expect(() => assertOwnerPassword('owner12345', 'owner12345@example.com')).toThrow(/email/)
  })
})
