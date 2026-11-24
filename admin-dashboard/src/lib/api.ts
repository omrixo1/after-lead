import { getApiFetchBase } from '@/lib/api-base'
import { clearSessionAndRedirectToLogin } from '@/auth/access'
import { REFRESH_UNAVAILABLE, refreshAccessToken } from '@/lib/auth-refresh'

const SERVICE_UNAVAILABLE_MESSAGE = 'Service temporairement indisponible. Réessayez dans un instant.'

/** Connexion / réseau impossible (pas de réponse HTTP). */
export const NETWORK_ERROR_STATUS = 0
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

/** Seconds until retry, from a 429 response body `{ retryAfter }`. */
export function parseApiRetryAfter(err: unknown): number | null {
  if (!(err instanceof ApiError) || err.status !== 429) return null
  if (err.body && typeof err.body === 'object' && err.body !== null && 'retryAfter' in err.body) {
    const n = Number((err.body as { retryAfter: unknown }).retryAfter)
    if (Number.isFinite(n) && n > 0) return Math.ceil(n)
  }
  return 30
}

function parseBody(text: string): unknown {
  if (!text) return null
  try {
    return JSON.parse(text) as unknown
  } catch {
    return text
  }
}

function messageFromBody(body: unknown): string | undefined {
  if (!body || typeof body !== 'object') return undefined
  const o = body as Record<string, unknown>
  const msg = o.message

  if (typeof msg === 'string') return msg
  if (Array.isArray(msg)) {
    const parts = msg.map((item) => {
      if (typeof item === 'string') return item
      if (
        item &&
        typeof item === 'object' &&
        'constraints' in item &&
        typeof (item as { constraints: unknown }).constraints === 'object' &&
        (item as { constraints: Record<string, string> }).constraints
      ) {
        return Object.values((item as { constraints: Record<string, string> }).constraints).join(
          ', ',
        )
      }
      return ''
    })
    const joined = parts.filter(Boolean).join(' ')
    return joined || undefined
  }

  if (typeof o.error === 'string') return o.error
  return undefined
}

function resolveErrorMessage(body: unknown, statusText: string): string {
  return (
    messageFromBody(body) ??
    (typeof body === 'string' ? body : undefined) ??
    (statusText?.trim() || undefined) ??
    'Request failed'
  )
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

  const token = options?.token
  if (token) headers.set('Authorization', `Bearer ${token}`)

  const { token: _omit, ...rest } = options ?? {}

  let res: Response
  const timeoutController = new AbortController()
  const upstreamSignal = options?.signal
  let detachUpstreamAbort: (() => void) | null = null
  if (upstreamSignal) {
    const forwardAbort = () => timeoutController.abort()
    if (upstreamSignal.aborted) {
      forwardAbort()
    } else {
      upstreamSignal.addEventListener('abort', forwardAbort, { once: true })
      detachUpstreamAbort = () =>
        upstreamSignal.removeEventListener('abort', forwardAbort)
    }
  }
  const timeoutId = setTimeout(() => {
    timeoutController.abort(
      new DOMException(
        `Request timeout after ${Math.round(CLIENT_FETCH_TIMEOUT_MS / 1000)}s`,
        'AbortError',
      ),
    )
  }, CLIENT_FETCH_TIMEOUT_MS)
  try {
    res = await fetch(url, { ...rest, headers, signal: timeoutController.signal })
  } catch (e) {
    const asErr = e as Error
    const isTimeout =
      asErr?.name === 'AbortError' ||
      /timeout/i.test(asErr?.message || '')
    const reason = isTimeout
      ? `Délai d'attente dépassé (${Math.round(CLIENT_FETCH_TIMEOUT_MS / 1000)}s)`
      : asErr.message || 'Erreur réseau'
    const relativeProxy = !/^https?:\/\//i.test(base)
    const hint = import.meta.env.DEV
      ? relativeProxy
        ? ' Démarrez le backend : `cd backend && npm run start:dev` (port dans backend/.env, défaut 5001). Les appels passent par /api (proxy Vite).'
        : /^https?:\/\//i.test(base)
          ? ' Appel direct au backend : vérifiez qu’il écoute et que CORS autorise cette page, ou retirez VITE_API_FETCH_PREFIX pour utiliser /api.'
          : ''
      : relativeProxy
        ? ' Vérifiez que le conteneur backend tourne et que nginx proxy /api est actif (docker compose prod).'
        : ' Vérifiez api.afterlead.io, CORS (FRONTEND_PUBLIC_URL) et que le backend écoute sur le port 5001 du conteneur.'
    throw new ApiError(NETWORK_ERROR_STATUS, `${reason}.${hint}`.trim(), undefined)
  } finally {
    if (detachUpstreamAbort) detachUpstreamAbort()
    clearTimeout(timeoutId)
  }

  const text = await res.text()
  const body = parseBody(text)

  if (
    res.status === 401 &&
    token &&
    !urlPath.includes('/auth/login') &&
    !urlPath.includes('/auth/register') &&
    !urlPath.includes('/auth/refresh')
  ) {
    const newToken = await refreshAccessToken()
    if (newToken === REFRESH_UNAVAILABLE) {
      // Server / DB down while refreshing: keep the session; the caller retries.
      throw new ApiError(503, SERVICE_UNAVAILABLE_MESSAGE, body)
    }
    if (newToken) {
      return apiFetch<T>(path, { ...options, token: newToken })
    }
    clearSessionAndRedirectToLogin('session_expired')
    throw new ApiError(401, 'Session expirée', body)
  }

  if (!res.ok) {
    let msg = resolveErrorMessage(body, res.statusText)

    if (res.status === 502 || res.status === 503) {
      const fromBody = messageFromBody(body)
      const trivial502503 =
        typeof fromBody !== 'string' ||
        !fromBody.trim() ||
        fromBody === 'Bad Gateway' ||
        fromBody === 'Service Unavailable'

      if (trivial502503) {
        msg = import.meta.env.DEV
          ? '502/503 — Proxy Vite : backend injoignable (Nest arrêté sur le port 5001). npm run dev:api à la racine du repo.'
          : SERVICE_UNAVAILABLE_MESSAGE
      }
    }

    throw new ApiError(res.status, msg, body)
  }

  return body as T
}
