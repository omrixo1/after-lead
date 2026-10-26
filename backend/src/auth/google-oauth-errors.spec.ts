import { ForbiddenException, UnauthorizedException } from '@nestjs/common'

import {
  mapGoogleQueryError,
  mapLoginWithGoogleError,
  mapPassportGoogleError,
} from './google-oauth-errors'

describe('google-oauth-errors', () => {
  it('maps Google query cancel', () => {
    expect(mapGoogleQueryError('access_denied', 'User denied').clientCode).toBe(
      'google_cancelled',
    )
  })

  it('maps token exchange failures', () => {
    expect(
      mapPassportGoogleError({ message: 'invalid_client', oauthError: 'invalid_client' })
        .clientCode,
    ).toBe('google_token')
    expect(
      mapPassportGoogleError(new Error('redirect_uri_mismatch')).clientCode,
    ).toBe('google_token')
    expect(mapPassportGoogleError(new Error('invalid_grant')).clientCode).toBe(
      'google_token',
    )
  })

  it('maps state / cookie mismatch', () => {
    expect(
      mapPassportGoogleError(
        new Error('Unable to verify authorization request state.'),
      ).clientCode,
    ).toBe('google_state')
  })

  it('maps login business outcomes', () => {
    expect(
      mapLoginWithGoogleError(new UnauthorizedException('Compte désactivé.')).clientCode,
    ).toBe('google_disabled')
    expect(
      mapLoginWithGoogleError(
        new ForbiddenException('Compte After Lead : utilisez admin.afterlead.io'),
      ).clientCode,
    ).toBe('google_platform_user')
    expect(
      mapLoginWithGoogleError(
        new ForbiddenException(
          'Aucune organisation active — contactez le propriétaire du compte.',
        ),
      ).clientCode,
    ).toBe('google_no_tenant')
    expect(
      mapLoginWithGoogleError(
        new UnauthorizedException(
          'Aucun compte After Lead n’est associé à cet e-mail Google',
        ),
      ).clientCode,
    ).toBe('google_no_account')
    expect(
      mapLoginWithGoogleError(
        new UnauthorizedException('Jeton d’inscription Google expiré ou invalide.'),
      ).clientCode,
    ).toBe('google_signup_expired')
  })
})
