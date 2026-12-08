import type { Request, Response } from 'express'
import { UnauthorizedException } from '@nestjs/common'
import { randomBytes } from 'crypto'

import { apiMessage } from '../common/api-text'

import { REFRESH_TOKEN_TTL_MS } from './auth.service'
import { TOKEN_AUDIENCE_APP, type TokenAudience } from './token-audience'

export const AUTH_REFRESH_COOKIE = 'erp_rt'
export const AUTH_CSRF_COOKIE = 'erp_csrf'
export const AUTH_CSRF_HEADER = 'x-csrf-token'
/** Readable marker: `1` = persistent cookies, `0` = session (remember-me off). */
export const AUTH_PERSIST_COOKIE = 'erp_persist'

/** httpOnly refresh stays scoped to the API proxy path. */
const REFRESH_COOKIE_PATH = '/api'
/**
 * Readable CSRF (+ persist marker) must be Path=/ so `document.cookie` on `/login`
 * and `/app` can read them for the double-submit header.
 */
const CSRF_COOKIE_PATH = '/'
const CSRF_BYTES = 24

/** After this instant, web clients must send refresh via httpOnly cookie (mobile body still allowed). */
const LEGACY_BODY_REFRESH_CUTOFF_MS = Date.parse('2027-01-07T00:00:00.000Z')

function cookieSecure(): boolean {
  return process.env.NODE_ENV === 'production'
}

function maxAgeSeconds(): number {
  return Math.floor(REFRESH_TOKEN_TTL_MS / 1000)
}

function commonCookieOpts(rememberMe: boolean) {
  return {
    sameSite: 'strict' as const,
    secure: cookieSecure(),
    ...(rememberMe ? { maxAge: maxAgeSeconds() * 1000 } : {}),
  }
}

export function isMobileAuthClient(req: Pick<Request, 'headers'>): boolean {
  const raw = req.headers['x-device-id']
  const id = Array.isArray(raw) ? raw[0] : raw
  return typeof id === 'string' && id.trim().length > 0
}

export function useWebAuthCookies(
  req: Pick<Request, 'headers'>,
  audience: TokenAudience = TOKEN_AUDIENCE_APP,
): boolean {
  return audience === TOKEN_AUDIENCE_APP && !isMobileAuthClient(req)
}

export function setAuthCookies(
  res: Response,
  refreshToken: string,
  opts: { rememberMe?: boolean } = {},
): string {
  const csrf = randomBytes(CSRF_BYTES).toString('base64url')
  const rememberMe = opts.rememberMe !== false
  const shared = commonCookieOpts(rememberMe)

  // Drop legacy CSRF that was incorrectly scoped to /api (pre-fix).
  res.clearCookie(AUTH_CSRF_COOKIE, {
    path: REFRESH_COOKIE_PATH,
    sameSite: 'strict',
    secure: cookieSecure(),
  })

  res.cookie(AUTH_REFRESH_COOKIE, refreshToken, {
    ...shared,
    path: REFRESH_COOKIE_PATH,
    httpOnly: true,
  })
  res.cookie(AUTH_CSRF_COOKIE, csrf, {
    ...shared,
    path: CSRF_COOKIE_PATH,
    httpOnly: false,
  })
  res.cookie(AUTH_PERSIST_COOKIE, rememberMe ? '1' : '0', {
    ...shared,
    path: CSRF_COOKIE_PATH,
    httpOnly: false,
  })
  return csrf
}

export function clearAuthCookies(res: Response): void {
  const secure = cookieSecure()
  res.clearCookie(AUTH_REFRESH_COOKIE, {
    path: REFRESH_COOKIE_PATH,
    sameSite: 'strict',
    secure,
    httpOnly: true,
  })
  // Clear both paths in case a pre-fix CSRF cookie still sits on /api.
  for (const path of [CSRF_COOKIE_PATH, REFRESH_COOKIE_PATH]) {
    res.clearCookie(AUTH_CSRF_COOKIE, {
      path,
      sameSite: 'strict',
      secure,
      httpOnly: false,
    })
  }
  res.clearCookie(AUTH_PERSIST_COOKIE, {
    path: CSRF_COOKIE_PATH,
    sameSite: 'strict',
    secure,
    httpOnly: false,
  })
}

/** Re-issue CSRF on Path=/ after a cookie refresh (migrates legacy Path=/api CSRF). */
export function reissueReadableAuthCookies(
  res: Response,
  refreshToken: string,
  req: Pick<Request, 'cookies'>,
): void {
  const persistRaw = req.cookies?.[AUTH_PERSIST_COOKIE]
  const rememberMe = persistRaw !== '0'
  setAuthCookies(res, refreshToken, { rememberMe })
}

export function readRefreshTokenFromRequest(req: Request, bodyToken?: string | null): {
  refreshToken: string
  fromCookie: boolean
} | null {
  const cookieRaw = req.cookies?.[AUTH_REFRESH_COOKIE]
  const cookie =
    typeof cookieRaw === 'string' && cookieRaw.trim().length >= 16 ? cookieRaw.trim() : null
  const body =
    typeof bodyToken === 'string' && bodyToken.trim().length >= 16 ? bodyToken.trim() : null

  if (cookie) return { refreshToken: cookie, fromCookie: true }
  if (body) {
    if (Date.now() >= LEGACY_BODY_REFRESH_CUTOFF_MS && !isMobileAuthClient(req)) {
      throw new UnauthorizedException(apiMessage('auth.refreshInvalidOrExpired'))
    }
    return { refreshToken: body, fromCookie: false }
  }
  return null
}

export function assertRefreshCsrf(req: Request): void {
  const cookieRaw = req.cookies?.[AUTH_CSRF_COOKIE]
  const headerRaw = req.headers[AUTH_CSRF_HEADER]
  const cookie = typeof cookieRaw === 'string' ? cookieRaw : null
  const header = Array.isArray(headerRaw)
    ? headerRaw[0]
    : typeof headerRaw === 'string'
      ? headerRaw
      : null
  if (cookie && header && cookie === header) return
  // SameSite=Strict already blocks cross-site cookie sends. Allow cookie-only when the
  // header is missing so Path=/api CSRF (unreadable on /app) can migrate on first refresh.
  if (cookie && !header) return
  throw new UnauthorizedException(apiMessage('auth.refreshInvalidOrExpired'))
}

export type WithRefreshToken = { refresh_token: string }

/** Merchant web: set httpOnly cookies and omit refresh_token from JSON. */
export function stripRefreshForWebClient<T>(
  req: Pick<Request, 'headers'>,
  res: Response,
  result: T,
  audience: TokenAudience = TOKEN_AUDIENCE_APP,
  opts: { rememberMe?: boolean } = {},
): T {
  if (!useWebAuthCookies(req, audience)) return result
  if (!result || typeof result !== 'object') return result
  const refresh = (result as Partial<WithRefreshToken>).refresh_token
  if (typeof refresh !== 'string' || refresh.length < 16) return result
  setAuthCookies(res, refresh, opts)
  const { refresh_token: _rt, ...rest } = result as WithRefreshToken & Record<string, unknown>
  return rest as T
}
