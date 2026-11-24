import { UnauthorizedException } from '@nestjs/common'

import { ApiKeyGuard } from './api-key.guard'

describe('ApiKeyGuard', () => {
  function ctx(headers: Record<string, string>) {
    return {
      getHandler: () => undefined,
      getClass: () => undefined,
      switchToHttp: () => ({ getRequest: () => ({ headers }) }),
    } as never
  }
  const guard = (verify: () => Promise<unknown>) =>
    new ApiKeyGuard(
      { get: () => 'k3y' } as never,
      { getAllAndOverride: () => false } as never,
      { verifyAsync: verify } as never,
    )

  it('valid browser token or valid API key → allowed', async () => {
    await expect(guard(async () => ({})).canActivate(ctx({ authorization: 'Bearer ok' }))).resolves.toBe(true)
    await expect(guard(async () => Promise.reject(new Error('x'))).canActivate(ctx({ 'x-api-key': 'k3y' }))).resolves.toBe(true)
  })

  it('expired browser token → 401 about the session, not about an « API key »', async () => {
    const err = await guard(async () => Promise.reject(new Error('jwt expired')))
      .canActivate(ctx({ authorization: 'Bearer old' }))
      .catch((e: unknown) => e)
    expect(err).toBeInstanceOf(UnauthorizedException)
    expect(JSON.stringify((err as UnauthorizedException).getResponse())).not.toMatch(/API key/)
  })

  it('no token and wrong key → 401 API key', async () => {
    const err = await guard(async () => ({})).canActivate(ctx({ 'x-api-key': 'nope' })).catch((e: unknown) => e)
    expect(JSON.stringify((err as UnauthorizedException).getResponse())).toMatch(/API key/)
  })
})
