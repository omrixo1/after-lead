import { getBuilderAccessToken } from '@/lib/api'

const SERVE_PATH_RE = /^\/storefront\/product-images\/serve\b/
const PUBLIC_SERVE_PATH_RE = /^\/public\/product-images\/serve\b/

const blobCache = new Map<string, string>()
const inFlight = new Map<string, Promise<string>>()

function getApiFetchBase(): string {
  const explicit = (import.meta.env.VITE_API_FETCH_PREFIX as string | undefined)?.trim()
  if (explicit) return explicit.replace(/\/$/, '')
  return '/api'
}

function getPublicApiBase(): string {
  const explicit = (import.meta.env.VITE_PUBLIC_API_FETCH_PREFIX as string | undefined)?.trim()
  if (explicit) return explicit.replace(/\/$/, '')
  return getApiFetchBase()
}

/** Anciennes URLs S3 directes ou clés brutes → chemin proxy ERP. */
export function normalizeBuilderMediaSrc(src: string): string {
  const trimmed = src?.trim()
  if (!trimmed) return ''
  if (
    trimmed.startsWith('/storefront/product-images/serve') ||
    trimmed.startsWith('/public/product-images/serve')
  ) {
    return trimmed
  }
  if (trimmed.startsWith('data:') || trimmed.startsWith('blob:') || /^https?:\/\//i.test(trimmed)) {
    return trimmed
  }
  try {
    const parsed = new URL(trimmed)
    const path = decodeURIComponent(parsed.pathname.replace(/^\//, ''))
    if (path.startsWith('storefront-catalog/')) {
      return `/storefront/product-images/serve?key=${encodeURIComponent(path)}`
    }
  } catch {
    if (trimmed.startsWith('storefront-catalog/')) {
      return `/storefront/product-images/serve?key=${encodeURIComponent(trimmed)}`
    }
  }
  return trimmed
}

export function isBuilderProtectedMediaUrl(src: string): boolean {
  if (!src?.trim()) return false
  const normalized = normalizeBuilderMediaSrc(src)
  if (normalized.startsWith('data:') || normalized.startsWith('blob:')) return false
  if (/^https?:\/\//i.test(normalized)) return false
  const path = normalized.startsWith('http')
    ? (() => {
        try {
          return new URL(normalized).pathname
        } catch {
          return normalized
        }
      })()
    : normalized
  return SERVE_PATH_RE.test(path) || PUBLIC_SERVE_PATH_RE.test(path)
}

export function resolveBuilderMediaFetchUrl(src: string): string {
  if (!src?.trim()) return src
  if (src.startsWith('data:') || src.startsWith('blob:') || /^https?:\/\//i.test(src)) {
    return src
  }
  const base = getApiFetchBase()
  const path = src.startsWith('/') ? src : `/${src}`
  if (base.startsWith('http')) {
    return `${base.replace(/\/$/, '')}${path}`
  }
  const prefix = base.startsWith('/') ? base : `/${base}`
  return `${prefix.replace(/\/$/, '')}${path}`
}

function dashboardToPublicServePath(src: string): string {
  if (src.startsWith('/storefront/product-images/serve')) {
    return src.replace('/storefront/', '/public/')
  }
  return src
}

function authHeaders(token: string): Headers {
  const headers = new Headers()
  headers.set('Authorization', `Bearer ${token}`)
  return headers
}

async function fetchBlobUrl(
  fetchUrl: string,
  headers?: Headers,
  cacheKey?: string,
): Promise<string> {
  const key = cacheKey ?? fetchUrl
  const cached = blobCache.get(key)
  if (cached) return cached

  const pending = inFlight.get(key)
  if (pending) return pending

  const load = (async (): Promise<string> => {
    const res = await fetch(fetchUrl, headers ? { headers } : undefined)
    if (!res.ok) {
      throw new Error(`Image inaccessible (${res.status})`)
    }
    const blob = await res.blob()
    const blobUrl = URL.createObjectURL(blob)
    blobCache.set(key, blobUrl)
    return blobUrl
  })()

  inFlight.set(key, load)
  try {
    return await load
  } catch (e) {
    inFlight.delete(key)
    throw e
  } finally {
    if (inFlight.get(key) === load) inFlight.delete(key)
  }
}

export type ResolveBuilderImageOptions = {
  mode: 'editor' | 'preview'
  accessToken?: string | null
  storefrontHost?: string | null
}

/**
 * Résout l’URL affichable dans l’éditeur / l’aperçu.
 * - data: / blob: / https (Pexels…) → inchangé
 * - proxy S3 → fetch JWT (éditeur) ou route publique (aperçu vitrine)
 */
export async function resolveBuilderImageDisplaySrc(
  src: string,
  options: ResolveBuilderImageOptions,
): Promise<string> {
  if (!src?.trim()) return ''

  const normalized = normalizeBuilderMediaSrc(src)
  if (
    normalized.startsWith('data:') ||
    normalized.startsWith('blob:') ||
    /^https?:\/\//i.test(normalized)
  ) {
    return normalized
  }

  if (!isBuilderProtectedMediaUrl(normalized)) {
    return resolveBuilderMediaFetchUrl(normalized)
  }

  const token = options.accessToken ?? getBuilderAccessToken()
  if (token) {
    const fetchUrl = resolveBuilderMediaFetchUrl(normalized)
    return fetchBlobUrl(fetchUrl, authHeaders(token), normalized)
  }

  if (options.storefrontHost?.trim()) {
    const publicPath = dashboardToPublicServePath(normalized)
    const base = getPublicApiBase()
    const path = publicPath.startsWith('/') ? publicPath : `/${publicPath}`
    const fetchUrl = base.startsWith('http')
      ? `${base.replace(/\/$/, '')}${path}`
      : `${(base.startsWith('/') ? base : `/${base}`).replace(/\/$/, '')}${path}`
    const headers = new Headers()
    headers.set('X-Forwarded-Host', options.storefrontHost.trim())
    return fetchBlobUrl(fetchUrl, headers, `public:${options.storefrontHost}:${normalized}`)
  }

  return resolveBuilderMediaFetchUrl(normalized)
}
