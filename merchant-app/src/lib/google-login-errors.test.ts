import { describe, expect, it } from 'vitest'

import { googleLoginErrorView } from './google-login-errors'
import { translate } from './i18n'

describe('googleLoginErrorView', () => {
  it('platform user → message FR + lien admin', () => {
    const view = googleLoginErrorView('google_platform_user')
    expect(translate('fr', view!.messageKey)).toMatch(/équipe After Lead/i)
    expect(view?.href).toBe('https://admin.afterlead.io')
    expect(view?.hrefLabel).toBe('admin.afterlead.io')
  })

  it('link label appears in the message in every locale (rendered as a link)', () => {
    const view = googleLoginErrorView('google_platform')!
    for (const locale of ['fr', 'en', 'ar'] as const) {
      expect(translate(locale, view.messageKey)).toContain(view.hrefLabel)
    }
  })

  it('no_account → clear contact message, no signup CTA', () => {
    const view = googleLoginErrorView('no_account')
    expect(translate('fr', view!.messageKey)).toMatch(/créés par After Lead/i)
    expect(googleLoginErrorView('google_no_account')).toEqual(
      expect.objectContaining({ messageKey: 'auth.googleError.noAccount' }),
    )
  })

  it('code inconnu google_* → message générique, pas null', () => {
    const view = googleLoginErrorView('google_something_else')
    expect(translate('fr', view!.messageKey)).toMatch(/échouée/i)
  })

  it('ignore les codes non reconnus', () => {
    expect(googleLoginErrorView('oauth_failed')).toBeNull()
  })
})
