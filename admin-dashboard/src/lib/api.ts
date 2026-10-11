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

function getApiBase() {
  const explicit = import.meta.env.VITE_API_FETCH_PREFIX?.trim()
  if (explicit) {
    if (explicit.startsWith('/')) return explicit.replace(/\/$/, '')
    if (/^https?:\/\//i.test(explicit)) return explicit.replace(/\/$/, '')
  }
  /** Proxy Vite `/api` en dev — évite CORS (comme frontend ERP). */
  return '/api'
}

function messageFromBody(body: unknown): string | undefined {
  if (!body || typeof body !== 'object') return undefined
  const msg = (body as { message?: unknown }).message
  if (typeof msg === 'string') return msg
  if (Array.isArray(msg)) return msg.filter((x) => typeof x === 'string').join(' ')
  return undefined
}

export async function apiFetch<T>(
  path: string,
  options?: RequestInit & { token?: string | null },
): Promise<T> {
  const url = `${getApiBase()}${path.startsWith('/') ? path : `/${path}`}`
  const headers = new Headers(options?.headers)

  if (
    options?.body !== undefined &&
    !(options.body instanceof FormData) &&
    !headers.has('Content-Type')
  ) {
    headers.set('Content-Type', 'application/json')
  }

  if (options?.token) headers.set('Authorization', `Bearer ${options.token}`)

  const apiKey = import.meta.env.VITE_API_KEY?.trim()
  if (apiKey && !headers.has('x-api-key')) headers.set('x-api-key', apiKey)

  const { token: _token, ...rest } = options ?? {}

  let res: Response
  try {
    res = await fetch(url, { ...rest, headers })
  } catch {
    throw new ApiError(
      0,
      'Impossible de joindre l’API. Démarrez le backend (cd backend && npm run start:dev) sur le port 5002.',
    )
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

  if (!res.ok) {
    throw new ApiError(
      res.status,
      messageFromBody(body) ?? res.statusText ?? 'Request failed',
      body,
    )
  }

  return body as T
}
