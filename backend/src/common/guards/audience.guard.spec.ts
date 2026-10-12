import { ForbiddenException } from '@nestjs/common'
import { Reflector } from '@nestjs/core'

import { TOKEN_AUDIENCE_ADMIN, TOKEN_AUDIENCE_APP } from '../../auth/token-audience'
import { AudienceGuard } from './audience.guard'

function ctx(path: string, user?: { aud?: string }) {
  return {
    getHandler: () => ({}),
    getClass: () => ({}),
    switchToHttp: () => ({
      getRequest: () => ({
        originalUrl: path,
        user,
      }),
    }),
  } as never
}

describe('AudienceGuard', () => {
  const reflector = {
    getAllAndOverride: jest.fn((key: string) => {
      if (key === 'isPublic') return false
      return undefined
    }),
  } as unknown as Reflector

  const guard = new AudienceGuard(reflector)

  it('refuse un jeton marchand sur /platform', () => {
    expect(() =>
      guard.canActivate(ctx('/platform/admins', { aud: TOKEN_AUDIENCE_APP })),
    ).toThrow(ForbiddenException)
  })

  it('accepte un jeton admin sur /platform', () => {
    expect(guard.canActivate(ctx('/platform/admins', { aud: TOKEN_AUDIENCE_ADMIN }))).toBe(true)
  })

  it('laisse passer les routes hors /platform sans décorateur', () => {
    expect(guard.canActivate(ctx('/orders', { aud: TOKEN_AUDIENCE_APP }))).toBe(true)
  })
})
