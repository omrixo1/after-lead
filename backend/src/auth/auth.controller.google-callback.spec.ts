import { ForbiddenException } from '@nestjs/common'
import type { Response } from 'express'

import { AuthController } from './auth.controller'

jest.mock('passport', () => {
  const authenticate = jest.fn()
  return {
    __esModule: true,
    default: { authenticate },
  }
})

import passport from 'passport'

describe('AuthController.googleCallback', () => {
  function makeRes() {
    const redirects: string[] = []
    const res = {
      headersSent: false,
      redirect(url: string) {
        if (this.headersSent) {
          throw new Error('ERR_HTTP_HEADERS_SENT')
        }
        this.headersSent = true
        redirects.push(url)
      },
    } as unknown as Response & { headersSent: boolean }
    return { res, redirects }
  }

  function makeController(loginImpl: () => Promise<unknown>) {
    const auth = {
      verifyGoogleOAuthState: jest.fn(() => ({ intent: 'login' as const, v: 1, iat: 1 })),
      parseGoogleOAuthIntent: jest.fn(),
      signGoogleOAuthState: jest.fn(),
      loginWithGoogle: jest.fn(loginImpl),
    }
    const config = {
      get: jest.fn((key: string) => {
        if (key === 'FRONTEND_URL') return 'https://app.afterlead.io'
        return undefined
      }),
    }
    const controller = new AuthController(
      auth as never,
      { verifyTurnstileToken: jest.fn() } as never,
      config as never,
      { verifyLogin: jest.fn() } as never,
    )
    return { controller, auth }
  }

  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('login_platform_user → un seul 302, process stable (pas de 2ᵉ redirect)', async () => {
    const { controller } = makeController(async () => {
      throw new ForbiddenException('Compte After Lead : utilisez admin.afterlead.io')
    })
    const { res, redirects } = makeRes()
    const req = {
      query: { state: 'signed' },
      headers: {},
      requestId: 'req1',
    }

    ;(passport.authenticate as jest.Mock).mockImplementation(
      (_strategy: string, _opts: unknown, cb: (err: null, user: unknown) => void) => {
        return (_req: unknown, _res: unknown, _next: unknown) => {
          cb(null, {
            email: 'staff@afterlead.io',
            fullName: 'Staff',
            googleId: 'g1',
            picture: null,
            emailVerified: true,
          })
        }
      },
    )

    await expect(
      controller.googleCallback(req as never, res),
    ).resolves.toBeUndefined()

    expect(redirects).toHaveLength(1)
    expect(redirects[0]).toContain('/login?error=google_platform')
    expect(res.headersSent).toBe(true)

    // Un second appel « fantôme » ne doit pas throw ni ajouter de redirect.
    expect(() => {
      ;(res as { redirect: (u: string) => void }).redirect('https://evil.example/')
    }).toThrow(/ERR_HTTP_HEADERS_SENT/)
    expect(redirects).toHaveLength(1)
  })

  it('erreur Google query → un seul 302 sans appeler passport', async () => {
    const { controller, auth } = makeController(async () => {
      throw new Error('should not run')
    })
    const { res, redirects } = makeRes()
    await controller.googleCallback(
      {
        query: { error: 'access_denied', error_description: 'User cancelled' },
        headers: {},
        requestId: 'req2',
      } as never,
      res,
    )
    expect(passport.authenticate).not.toHaveBeenCalled()
    expect(auth.loginWithGoogle).not.toHaveBeenCalled()
    expect(redirects).toEqual([
      'https://app.afterlead.io/login?error=google_cancelled',
    ])
  })
})
