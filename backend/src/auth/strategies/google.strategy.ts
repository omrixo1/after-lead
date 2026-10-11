import { Injectable } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { PassportStrategy } from '@nestjs/passport'
import { Strategy, VerifyCallback } from 'passport-google-oauth20'

export type GoogleOAuthProfile = {
  email: string
  fullName: string
  googleId: string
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

  validate(
    _accessToken: string,
    _refreshToken: string,
    profile: {
      id: string
      displayName?: string
      emails?: { value: string }[]
    },
    done: VerifyCallback,
  ): void {
    const email = profile.emails?.[0]?.value?.trim().toLowerCase()
    if (!email) {
      done(new Error('Google account has no email'), undefined)
      return
    }

    done(null, {
      email,
      fullName: profile.displayName?.trim() || email,
      googleId: profile.id,
    } satisfies GoogleOAuthProfile)
  }
}
