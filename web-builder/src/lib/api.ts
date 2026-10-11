const CLIENT_FETCH_TIMEOUT_MS = 30_000

export class ApiError extends Error {
  readonly status: number
  readonly body?: unknown

  constructor(status: number, message: string, body?: unknown) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.body = body
  }
}

function getApiFetchBase(): string {
  const explicit = (import.meta.env.VITE_API_FETCH_PREFIX as string | undefined)?.trim()
  if (explicit) return explicit.replace(/\/$/, '')
  return '/api'
}

function messageFromBody(body: unknown): string | undefined {
  if (!body || typeof body !== 'object') return undefined
  const o = body as Record<string, unknown>
  const msg = o.message
  if (typeof msg === 'string') return msg
  if (Array.isArray(msg)) {
    const joined = msg
      .map((item) => (typeof item === 'string' ? item : ''))
      .filter(Boolean)
      .join(' ')
    return joined || undefined
  }
  if (typeof o.error === 'string') return o.error
  return undefined
}

import { requestFreshTokenFromDashboard } from '@/lib/builder-token-bridge'
import {
  getBuilderAccessToken,
  setBuilderAccessToken,
} from '@/lib/builder-auth-token'

export { getBuilderAccessToken, setBuilderAccessToken }

export function useMockSources(): boolean {
  const flag = (import.meta.env.VITE_USE_MOCK as string | undefined)?.trim().toLowerCase()
  return flag === '1' || flag === 'true' || flag === 'yes'
}

export async function apiFetch<T>(
  path: string,
  options?: RequestInit & { token?: string | null },
): Promise<T> {
  const base = getApiFetchBase()
  const urlPath = path.startsWith('/') ? path : `/${path}`
  const url = `${base}${urlPath}`

  const headers = new Headers(options?.headers)
  if (
    options?.body !== undefined &&
    !(options.body instanceof FormData) &&
    !headers.has('Content-Type')
  ) {
    headers.set('Content-Type', 'application/json')
  }

  const token = options?.token ?? getBuilderAccessToken()
  if (token) headers.set('Authorization', `Bearer ${token}`)

  const timeoutController = new AbortController()
  const timeoutId = setTimeout(() => timeoutController.abort(), CLIENT_FETCH_TIMEOUT_MS)

  let res: Response
  try {
    res = await fetch(url, { ...options, headers, signal: timeoutController.signal })
  } catch (e) {
    const asErr = e as Error
    throw new ApiError(0, asErr.message || 'Erreur réseau')
  } finally {
    clearTimeout(timeoutId)
  }

  const text = await res.text()
  let body: unknown = null
  if (text) {
    try {
      body = JSON.parse(text) as unknown
    } catch {
      body = text
    }
  }

  if (
    res.status === 401 &&
    token &&
    !urlPath.includes('/auth/login') &&
    !urlPath.includes('/auth/register') &&
    !urlPath.includes('/auth/refresh')
  ) {
    const fresh = await requestFreshTokenFromDashboard()
    if (fresh) {
      return apiFetch<T>(path, { ...options, token: fresh })
    }
  }

  if (!res.ok) {
    const msg =
      messageFromBody(body) ??
      (typeof body === 'string' ? body : undefined) ??
      res.statusText ??
      'Request failed'
    throw new ApiError(res.status, msg, body)
  }

  return body as T
}

export function buildQuery(params: Record<string, string | number | undefined | null>): string {
  const qs = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value == null || value === '') continue
    qs.set(key, String(value))
  }
  const s = qs.toString()
  return s ? `?${s}` : ''
}
