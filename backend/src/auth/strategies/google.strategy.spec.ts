import { UnauthorizedException } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'

import { GoogleStrategy } from './google.strategy'

describe('GoogleStrategy.validate', () => {
  function makeStrategy() {
    const config = {
      getOrThrow: (k: string) => {
        const map: Record<string, string> = {
          GOOGLE_CLIENT_ID: 'cid',
          GOOGLE_CLIENT_SECRET: 'sec',
          GOOGLE_CALLBACK_URL: 'https://api.example/auth/google/callback',
        }
        return map[k] ?? ''
      },
    }
    return new GoogleStrategy(config as ConfigService)
  }

  it('retourne le profil sans appeler done (Nest s’en charge)', async () => {
    const strategy = makeStrategy()
    const profile = await strategy.validate('tok', 'rt', {
      id: 'sub-99',
      displayName: 'Ada Lovelace',
      emails: [{ value: 'ada@example.com', verified: true }],
      photos: [{ value: 'https://lh3.google/ada' }],
    })
    expect(profile).toEqual({
      email: 'ada@example.com',
      fullName: 'Ada Lovelace',
      googleId: 'sub-99',
      picture: 'https://lh3.google/ada',
      emailVerified: true,
    })
  })

  it('inconnu Google (pas de décision DB) — toujours un profil', async () => {
    const strategy = makeStrategy()
    const profile = await strategy.validate('tok', 'rt', {
      id: 'brand-new',
      emails: [{ value: 'Unknown@Example.COM' }],
      _json: { email_verified: 'true' },
    })
    expect(profile.email).toBe('unknown@example.com')
    expect(profile.googleId).toBe('brand-new')
    expect(profile.emailVerified).toBe(true)
  })

  it('refuse un compte sans e-mail', async () => {
    const strategy = makeStrategy()
    await expect(
      strategy.validate('tok', 'rt', { id: 'x', emails: [] }),
    ).rejects.toBeInstanceOf(UnauthorizedException)
  })
})
