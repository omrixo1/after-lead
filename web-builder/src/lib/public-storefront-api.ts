export type PublicStorefrontErrorBody = {
  statusCode: number
  code: string
  message: string
  retryAfter?: number
}

export class PublicStorefrontApiError extends Error {
  readonly status: number
  readonly code: string
  readonly body?: PublicStorefrontErrorBody

  constructor(status: number, code: string, message: string, body?: PublicStorefrontErrorBody) {
    super(message)
    this.name = 'PublicStorefrontApiError'
    this.status = status
    this.code = code
    this.body = body
  }
}

function getPublicApiBase(): string {
  const explicit = (import.meta.env.VITE_PUBLIC_API_FETCH_PREFIX as string | undefined)?.trim()
  if (explicit) return explicit.replace(/\/$/, '')
  return '/api'
}

function messageFromBody(body: unknown): string | undefined {
  if (!body || typeof body !== 'object') return undefined
  const o = body as Record<string, unknown>
  if (typeof o.message === 'string') return o.message
  return undefined
}

export async function publicStorefrontFetch<T>(
  path: string,
  storefrontHost: string,
  options?: RequestInit,
): Promise<T> {
  const base = getPublicApiBase()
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
  headers.set('X-Forwarded-Host', storefrontHost)

  const res = await fetch(url, { ...options, headers })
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
    const errBody = body as PublicStorefrontErrorBody | null
    const msg =
      errBody?.message ??
      messageFromBody(body) ??
      (typeof body === 'string' ? body : undefined) ??
      res.statusText ??
      'Requête impossible'
    throw new PublicStorefrontApiError(
      res.status,
      errBody?.code ?? 'STOREFRONT_ERROR',
      msg,
      errBody ?? undefined,
    )
  }

  return body as T
}
