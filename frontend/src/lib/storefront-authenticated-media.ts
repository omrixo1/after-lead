import { getStoredToken } from '@/auth/token-storage'
import { getApiMediaBase } from '@/lib/api-base'

const SERVE_PATH_RE = /^\/storefront\/product-images\/serve\b/

const blobCache = new Map<string, string>()
const inFlight = new Map<string, Promise<string>>()

/** Anciennes URLs S3 directes (bucket privé) → chemin proxy ERP. */
export function normalizeStorefrontImageSrc(src: string): string {
  const trimmed = src?.trim()
  if (!trimmed) return ''
  if (trimmed.startsWith('/storefront/product-images/serve')) return trimmed
  if (trimmed.startsWith('data:') || trimmed.startsWith('blob:')) return trimmed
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

export function isStorefrontProtectedImageUrl(src: string): boolean {
  if (!src?.trim()) return false
  const normalized = normalizeStorefrontImageSrc(src)
  const path = canonicalStorefrontImagePath(normalized)
  return SERVE_PATH_RE.test(path)
}

export function canonicalStorefrontImagePath(src: string): string {
  if (!src) return src
  if (src.startsWith('/storefront/')) return src
  try {
    const base = getApiMediaBase()
    const absolute = src.startsWith('http')
      ? src
      : `${window.location.origin}${resolveStorefrontMediaUrl(src)}`
    const parsed = new URL(absolute)
    const apiPrefix = base.startsWith('http') ? new URL(base).pathname : base
    let normalized = parsed.pathname
    if (normalized.startsWith(apiPrefix)) {
      normalized = normalized.slice(apiPrefix.length)
    }
    const idx = normalized.indexOf('/storefront/product-images/serve')
    if (idx !== -1) {
      const path = normalized.slice(idx)
      const key = parsed.searchParams.get('key')
      return key ? `${path}?key=${key}` : path
    }
  } catch {
    // ignore
  }
  return src
}

/** URL fetchable (préfixe `/api` ou base absolue). */
export function resolveStorefrontMediaUrl(src: string): string {
  if (!src?.trim()) return src
  if (src.startsWith('data:') || src.startsWith('blob:')) return src
  if (/^https?:\/\//i.test(src)) return src
  const base = getApiMediaBase()
  const path = src.startsWith('/') ? src : `/${src}`
  if (base.startsWith('http')) {
    return `${base.replace(/\/$/, '')}${path}`
  }
  const prefix = base.startsWith('/') ? base : `/${base}`
  return `${prefix.replace(/\/$/, '')}${path}`
}

export function peekStorefrontImageSrc(src: string): string | null {
  if (!src) return null
  const normalized = normalizeStorefrontImageSrc(src)
  if (normalized.startsWith('data:') || normalized.startsWith('blob:')) {
    return normalized
  }
  if (!isStorefrontProtectedImageUrl(normalized)) return resolveStorefrontMediaUrl(normalized)
  const cacheKey = canonicalStorefrontImagePath(normalized)
  return blobCache.get(cacheKey) ?? null
}

function storefrontAuthHeaders(token: string): Headers {
  const headers = new Headers()
  headers.set('Authorization', `Bearer ${token}`)
  const apiKey = import.meta.env.VITE_API_KEY as string | undefined
  if (apiKey?.trim()) headers.set('x-api-key', apiKey.trim())
  return headers
}

export async function getAuthenticatedStorefrontImageSrc(
  src: string,
  token?: string | null,
): Promise<string> {
  if (!src) return src
  const normalized = normalizeStorefrontImageSrc(src)
  if (normalized.startsWith('data:') || normalized.startsWith('blob:')) {
    return normalized
  }
  if (!isStorefrontProtectedImageUrl(normalized)) {
    return resolveStorefrontMediaUrl(normalized)
  }

  const authToken = token ?? getStoredToken()
  if (!authToken) return resolveStorefrontMediaUrl(normalized)

  const cacheKey = canonicalStorefrontImagePath(normalized)
  const cached = blobCache.get(cacheKey)
  if (cached) return cached

  const pending = inFlight.get(cacheKey)
  if (pending) return pending

  const load = (async (): Promise<string> => {
    const url = resolveStorefrontMediaUrl(normalized)
    const res = await fetch(url, { headers: storefrontAuthHeaders(authToken) })
    if (!res.ok) {
      throw new Error(`Image inaccessible (${res.status})`)
    }
    const blob = await res.blob()
    const blobUrl = URL.createObjectURL(blob)
    blobCache.set(cacheKey, blobUrl)
    return blobUrl
  })()

  inFlight.set(cacheKey, load)
  try {
    return await load
  } catch (e) {
    inFlight.delete(cacheKey)
    throw e
  } finally {
    if (inFlight.get(cacheKey) === load) inFlight.delete(cacheKey)
  }
}
