import { getApiFetchBase } from '@/lib/api-base'
import { clearSessionAndRedirectToLogin } from '@/auth/access'
import { refreshAccessToken } from '@/lib/auth-refresh'
import { recordBugApiCall } from '@/lib/bug-report/rings'

/** Connexion / réseau impossible (pas de réponse HTTP). */
export const NETWORK_ERROR_STATUS = 0
const CLIENT_FETCH_TIMEOUT_MS = 30_000

export class ApiError extends Error {
  readonly status: number
  readonly body?: unknown
  readonly code?: string
  readonly requestId?: string

  constructor(
    status: number,
    message: string,
    body?: unknown,
    meta?: { code?: string; requestId?: string },
  ) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.body = body
    this.code = meta?.code
    this.requestId = meta?.requestId
  }
}

/** Message clair affiché quand l’API refuse une action faute de permission (403). */
export const PERMISSION_DENIED_MESSAGE =
  'Vous n’avez pas la permission d’effectuer cette action. Vérifiez vos équipes dans Réglages → Utilisateurs & Équipes.'

export function isPermissionDenied(err: unknown): boolean {
  return err instanceof ApiError && err.status === 403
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

type ApiFetchOptions = RequestInit & {
  token?: string | null
  /** Internal: already retried once for transient 502/503/network. */
  _transientRetried?: boolean
}

function isIdempotentMethod(method: string): boolean {
  return method === 'GET' || method === 'HEAD' || method === 'OPTIONS'
}

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms))
}

/** UI language kept in `<html lang>` by i18n (importing i18n here would create an import cycle). */
function activeUiLocale(): string {
  const lang = typeof document === 'undefined' ? '' : document.documentElement.lang
  return lang === 'en' || lang === 'ar' ? lang : 'fr'
}

export async function apiFetch<T>(
  path: string,
  options?: ApiFetchOptions,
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
  if (!headers.has('Accept-Language')) headers.set('Accept-Language', activeUiLocale())

  const { token: _omit, _transientRetried, ...rest } = options ?? {}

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
  const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now()
  const method = (rest.method || 'GET').toString().toUpperCase()
  try {
    res = await fetch(url, { ...rest, headers, signal: timeoutController.signal })
  } catch (e) {
    const asErr = e as Error
    const isTimeout =
      asErr?.name === 'AbortError' ||
      /timeout/i.test(asErr?.message || '')
    const userMessage = isTimeout
      ? 'Le serveur ne répond pas — réessayez'
      : 'Impossible de joindre le serveur — réessayez'
    if (import.meta.env.DEV) {
      const relativeProxy = !/^https?:\/\//i.test(base)
      const hint = relativeProxy
        ? 'Démarrez le backend : cd backend && npm run start:dev (port dans backend/.env, défaut 5001). Proxy Vite /api.'
        : 'Vérifiez que le backend écoute et que CORS autorise cette page.'
      console.warn('[api]', asErr?.message || 'network', '→', hint)
    }
    recordBugApiCall({
      method,
      path: urlPath,
      status: NETWORK_ERROR_STATUS,
      durationMs: (typeof performance !== 'undefined' ? performance.now() : Date.now()) - startedAt,
      requestId: null,
    })
    // Silent one-shot retry for background/refetch during Nest restart / pool blip.
    // ~1.2s gives watch-mode Nest time to finish boot before the second attempt.
    if (!_transientRetried && isIdempotentMethod(method) && !upstreamSignal?.aborted) {
      await sleep(1200)
      return apiFetch<T>(path, { ...options, _transientRetried: true })
    }
    throw new ApiError(NETWORK_ERROR_STATUS, userMessage, undefined)
  } finally {
    if (detachUpstreamAbort) detachUpstreamAbort()
    clearTimeout(timeoutId)
  }

  const text = await res.text()
  const body = parseBody(text)
  {
    const bodyObj =
      body && typeof body === 'object' ? (body as Record<string, unknown>) : null
    recordBugApiCall({
      method,
      path: urlPath,
      status: res.status,
      durationMs: (typeof performance !== 'undefined' ? performance.now() : Date.now()) - startedAt,
      requestId:
        (typeof bodyObj?.requestId === 'string' ? bodyObj.requestId : null) ||
        res.headers.get('x-request-id'),
    })
  }

  if (
    res.status === 401 &&
    token &&
    !urlPath.includes('/auth/login') &&
    !urlPath.includes('/auth/register') &&
    !urlPath.includes('/auth/refresh')
  ) {
    const newToken = await refreshAccessToken()
    if (newToken) {
      return apiFetch<T>(path, { ...options, token: newToken, _transientRetried })
    }
    clearSessionAndRedirectToLogin('session_expired')
    throw new ApiError(401, 'Session expirée', body)
  }

  if (!res.ok) {
    let msg = resolveErrorMessage(body, res.statusText)
    const bodyObj =
      body && typeof body === 'object' ? (body as Record<string, unknown>) : null
    const code = typeof bodyObj?.code === 'string' ? bodyObj.code : undefined
    const requestId =
      (typeof bodyObj?.requestId === 'string' ? bodyObj.requestId : undefined) ||
      res.headers.get('x-request-id') ||
      undefined

    // Never surface stack / paths from accidental leaky messages
    if (/\/Users\/|node_modules|ENOENT|at\s+\S+\s+\(/.test(msg)) {
      msg = 'Une erreur est survenue. Réessayez dans un instant.'
    }

    if (res.status === 502 || res.status === 503) {
      const fromBody = messageFromBody(body)
      const trivial502503 =
        typeof fromBody !== 'string' ||
        !fromBody.trim() ||
        fromBody === 'Bad Gateway' ||
        fromBody === 'Service Unavailable'

      if (trivial502503) {
        msg = 'Service temporairement indisponible. Réessayez dans un instant.'
      }

      // Silent retry once — covers Nest watch restarts + pool warm-up (no toast on refetch).
      if (!_transientRetried && isIdempotentMethod(method) && !upstreamSignal?.aborted) {
        await sleep(1200)
        return apiFetch<T>(path, { ...options, _transientRetried: true })
      }
    }

    throw new ApiError(res.status, msg, body, { code, requestId })
  }

  return body as T
}
