import { getStoredToken } from '@/auth/token-storage'
import { getApiFetchBase } from '@/lib/api-base'
import { clearSessionAndRedirectToLogin } from '@/auth/access'
import { REFRESH_UNAVAILABLE, refreshAccessToken } from '@/lib/auth-refresh'
import {
  isApiDown,
  isUnreachableStatus,
  markApiReachable,
  markApiUnreachable,
  recordQueryAttempt,
  shouldThrottleQuery,
} from '@/lib/api-reachability'
import { coalesceIdempotentGet, idempotentGetKey } from '@/lib/api-get-dedupe'
import { recordBugApiCall } from '@/lib/bug-report/rings'
import { uiText } from '@/lib/ui-text-bridge'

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
  /** Overrides the default client timeout (long server-side batches). */
  timeoutMs?: number
  /** Internal: already retried once for transient 502/503/network. */
  _transientRetried?: boolean
  /** Internal: bypass GET coalescing (called from coalesce wrapper). */
  _coalesced?: boolean
  /** Call-screen retries during a deploy restart: ignore the API-down circuit. */
  skipCircuit?: boolean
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
  const urlPath = path.startsWith('/') ? path : `/${path}`
  const method = ((options?.method as string | undefined) || 'GET').toString().toUpperCase()
  if (method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS') {
    try {
      if (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('erp.accessPreview.v1')) {
        throw new ApiError(403, 'Read-only preview')
      }
    } catch (err) {
      if (err instanceof ApiError) throw err
    }
  }
  const mayCoalesce =
    isIdempotentMethod(method) &&
    !options?._transientRetried &&
    !options?._coalesced &&
    !options?.signal
  if (mayCoalesce) {
    return coalesceIdempotentGet(idempotentGetKey(method, urlPath), () =>
      apiFetch<T>(path, { ...options, _coalesced: true }),
    )
  }

  const base = getApiFetchBase()
  const url = `${base}${urlPath}`

  const headers = new Headers(options?.headers)
  if (
    options?.body !== undefined &&
    !(options.body instanceof FormData) &&
    !headers.has('Content-Type')
  ) {
    headers.set('Content-Type', 'application/json')
  }

  // Prefer the token last written by refresh/login so stale React closures never replay a dead JWT.
  const token =
    typeof options?.token === 'string' && options.token
      ? (getStoredToken() ?? options.token)
      : options?.token
  if (token) headers.set('Authorization', `Bearer ${token}`)
  if (!headers.has('Accept-Language')) headers.set('Accept-Language', activeUiLocale())

  const { token: _omit, _transientRetried, timeoutMs: _timeout, skipCircuit, ...rest } = options ?? {}
  const timeoutMs = options?.timeoutMs ?? CLIENT_FETCH_TIMEOUT_MS

  // Circuit: while DB/API is down, block all traffic except /health (probe owns backoff).
  if (!skipCircuit && shouldThrottleQuery(method, urlPath)) {
    throw new ApiError(NETWORK_ERROR_STATUS, uiText('errors.apiDownBanner'), undefined)
  }
  if (isIdempotentMethod(method)) recordQueryAttempt(method, urlPath)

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
        `Request timeout after ${Math.round(timeoutMs / 1000)}s`,
        'AbortError',
      ),
    )
  }, timeoutMs)
  const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now()
  try {
    res = await fetch(url, {
      ...rest,
      headers,
      signal: timeoutController.signal,
      credentials: rest.credentials ?? 'include',
    })
  } catch (e) {
    const asErr = e as Error
    const isTimeout =
      asErr?.name === 'AbortError' ||
      /timeout/i.test(asErr?.message || '')
    const userMessage = uiText(isTimeout ? 'errors.serverTimeout' : 'errors.serverUnreachable')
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
    const wasDown = isApiDown()
    markApiUnreachable()
    // One silent retry only on the first transition to down (Nest watch blip).
    if (!_transientRetried && !wasDown && isIdempotentMethod(method) && !upstreamSignal?.aborted) {
      await sleep(1200)
      return apiFetch<T>(path, { ...options, _transientRetried: true })
    }
    throw new ApiError(NETWORK_ERROR_STATUS, userMessage, undefined, {
      code: isTimeout ? 'TIMEOUT' : 'NETWORK',
    })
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
    if (newToken === REFRESH_UNAVAILABLE) {
      // Server / DB down while refreshing: keep the session, show the reconnect banner, retry later.
      markApiUnreachable()
      throw new ApiError(503, uiText('errors.apiDownBanner'), body, { code: 'SERVICE_UNAVAILABLE' })
    }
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
      msg = uiText('errors.generic')
    }

    if (isUnreachableStatus(res.status)) {
      const fromBody = messageFromBody(body)
      const trivial502503 =
        typeof fromBody !== 'string' ||
        !fromBody.trim() ||
        fromBody === 'Bad Gateway' ||
        fromBody === 'Service Unavailable'

      if (trivial502503) {
        msg = uiText('errors.serviceUnavailable')
      }

      const wasDown = isApiDown()
      markApiUnreachable()
      if (!_transientRetried && !wasDown && isIdempotentMethod(method) && !upstreamSignal?.aborted) {
        await sleep(1200)
        return apiFetch<T>(path, { ...options, _transientRetried: true })
      }
    }

    throw new ApiError(res.status, msg, body, { code, requestId })
  }

  if (isApiDown()) markApiReachable()
  return body as T
}
