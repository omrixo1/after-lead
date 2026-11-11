import { Injectable, UnauthorizedException } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { PassportStrategy } from '@nestjs/passport'
import { Strategy } from 'passport-google-oauth20'
import { apiMessage } from '../../common/api-text'

/**
 * Profil Google vérifié — la strategy ne décide JAMAIS login vs signup.
 * NestJS PassportStrategy appelle `done(null, returnValue)` après validate :
 * ne pas appeler `done` soi-même (sinon double callback → passport_no_user +
 * ERR_HTTP_HEADERS_SENT).
 */
export type GoogleOAuthProfile = {
  email: string
  fullName: string
  googleId: string
  picture: string | null
  emailVerified: boolean
}

@Injectable()
export class GoogleStrategy extends PassportStrategy(Strategy, 'google') {
  constructor(config: ConfigService) {
    super({
      clientID: config.getOrThrow<string>('GOOGLE_CLIENT_ID'),
      clientSecret: config.getOrThrow<string>('GOOGLE_CLIENT_SECRET'),
      callbackURL: config.getOrThrow<string>('GOOGLE_CALLBACK_URL'),
      scope: ['email', 'profile'],
    })
  }

  /**
   * Retourne toujours le profil Google (email, sub, name, avatar, email_verified).
   * Intent signup/login = state signé, résolu dans AuthController / AuthService.
   */
  async validate(
    _accessToken: string,
    _refreshToken: string,
    profile: {
      id: string
      displayName?: string
      emails?: { value: string; verified?: boolean }[]
      photos?: { value: string }[]
      _json?: { email_verified?: boolean | string; picture?: string; sub?: string }
    },
  ): Promise<GoogleOAuthProfile> {
    const email = profile.emails?.[0]?.value?.trim().toLowerCase()
    if (!email) {
      throw new UnauthorizedException(apiMessage('auth.googleNoEmail'))
    }

    const googleId = (profile.id || profile._json?.sub || '').toString().trim()
    if (!googleId) {
      throw new UnauthorizedException(apiMessage('auth.googleNoSubject'))
    }

    const emailVerified =
      profile.emails?.[0]?.verified === true ||
      profile._json?.email_verified === true ||
      profile._json?.email_verified === 'true'

    const picture =
      profile.photos?.[0]?.value?.trim() ||
      profile._json?.picture?.trim() ||
      null

    return {
      email,
      fullName: profile.displayName?.trim() || email,
      googleId,
      picture,
      emailVerified,
    }
  }
}
