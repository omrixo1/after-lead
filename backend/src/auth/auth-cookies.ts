import type { Request, Response } from 'express'
import { UnauthorizedException } from '@nestjs/common'
import { randomBytes } from 'crypto'

import { apiMessage } from '../common/api-text'

import { REFRESH_TOKEN_TTL_MS } from './auth.service'
import { TOKEN_AUDIENCE_APP, type TokenAudience } from './token-audience'

export const AUTH_REFRESH_COOKIE = 'erp_rt'
export const AUTH_CSRF_COOKIE = 'erp_csrf'
export const AUTH_CSRF_HEADER = 'x-csrf-token'

const COOKIE_PATH = '/api'
const CSRF_BYTES = 24

/** After this instant, web clients must send refresh via httpOnly cookie (mobile body still allowed). */
const LEGACY_BODY_REFRESH_CUTOFF_MS = Date.parse('2027-01-07T00:00:00.000Z')

function cookieSecure(): boolean {
  return process.env.NODE_ENV === 'production'
}

function maxAgeSeconds(): number {
  return Math.floor(REFRESH_TOKEN_TTL_MS / 1000)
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
  const base = {
    sameSite: 'strict' as const,
    path: COOKIE_PATH,
    secure: cookieSecure(),
    ...(rememberMe ? { maxAge: maxAgeSeconds() * 1000 } : {}),
  }
  res.cookie(AUTH_REFRESH_COOKIE, refreshToken, { ...base, httpOnly: true })
  res.cookie(AUTH_CSRF_COOKIE, csrf, { ...base, httpOnly: false })
  return csrf
}

export function clearAuthCookies(res: Response): void {
  const base = {
    sameSite: 'strict' as const,
    path: COOKIE_PATH,
    secure: cookieSecure(),
  }
  res.clearCookie(AUTH_REFRESH_COOKIE, { ...base, httpOnly: true })
  res.clearCookie(AUTH_CSRF_COOKIE, { ...base, httpOnly: false })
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
  if (!cookie || !header || cookie !== header) {
    throw new UnauthorizedException(apiMessage('auth.refreshInvalidOrExpired'))
  }
}

export type WithRefreshToken = { refresh_token: string }

/** Merchant web: set httpOnly cookies and omit refresh_token from JSON. */
export function stripRefreshForWebClient<T>(
  req: Pick<Request, 'headers'>,
  res: Response,
  result: T,
  audience: TokenAudience = TOKEN_AUDIENCE_APP,
): T {
  if (!useWebAuthCookies(req, audience)) return result
  if (!result || typeof result !== 'object') return result
  const refresh = (result as Partial<WithRefreshToken>).refresh_token
  if (typeof refresh !== 'string' || refresh.length < 16) return result
  setAuthCookies(res, refresh)
  const { refresh_token: _rt, ...rest } = result as WithRefreshToken & Record<string, unknown>
  return rest as T
}