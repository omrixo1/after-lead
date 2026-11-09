import { describe, expect, it } from 'vitest'

import { googleLoginErrorMessage, googleLoginErrorView } from './google-login-errors'

describe('googleLoginErrorView', () => {
  it('platform user → message FR + lien admin', () => {
    const view = googleLoginErrorView('google_platform_user')
    expect(view?.message).toMatch(/équipe After Lead/i)
    expect(view?.href).toBe('https://admin.afterlead.io')
    expect(view?.hrefLabel).toBe('admin.afterlead.io')
  })

  it('no_account → message + CTA signup', () => {
    const view = googleLoginErrorView('google_no_account')
    expect(view?.message).toMatch(/Aucun compte/i)
    expect(view?.showSignupCta).toBe(true)
  })

  it('code inconnu google_* → message générique, pas null', () => {
    expect(googleLoginErrorMessage('google_something_else')).toMatch(/échouée/i)
  })

  it('ignore les codes non-google', () => {
    expect(googleLoginErrorView('oauth_failed')).toBeNull()
  })
})
