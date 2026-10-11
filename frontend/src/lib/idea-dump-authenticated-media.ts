import { getApiMediaBase } from '@/lib/api-base'
import { resolveIdeaDumpMediaUrl } from '@/lib/idea-dump-api'

/** blob: URLs (fetch S3/API). */
const blobCache = new Map<string, string>()
/** data: URLs (après compression locale / avant remplacement par l’URL API). */
const dataUrlCache = new Map<string, string>()
const inFlight = new Map<string, Promise<string>>()

const ASSET_PATH_RE = /\/idea-dump\/assets\/[0-9a-f-]{36}\/content/gi

export function isIdeaDumpProtectedAssetUrl(src: string): boolean {
  const path = canonicalIdeaDumpAssetPath(src)
  return path.includes('/idea-dump/assets/') && path.includes('/content')
}

/** Chemin API stable pour le cache (ex. `/idea-dump/assets/{id}/content`). */
export function canonicalIdeaDumpAssetPath(src: string): string {
  if (!src) return src
  if (src.startsWith('/idea-dump/')) return src.split('?')[0] ?? src
  try {
    const base = getApiMediaBase()
    const absolute = src.startsWith('http')
      ? src
      : `${window.location.origin}${resolveIdeaDumpMediaUrl(src)}`
    const pathname = new URL(absolute).pathname
    const apiPrefix = base.startsWith('http') ? new URL(base).pathname : base
    const normalized = pathname.startsWith(apiPrefix)
      ? pathname.slice(apiPrefix.length)
      : pathname
    const idx = normalized.indexOf('/idea-dump/assets/')
    if (idx !== -1) return normalized.slice(idx).split('?')[0] ?? normalized
  } catch {
    // ignore
  }
  return src
}

export function extractAssetPathsFromHtml(html: string): string[] {
  if (!html.includes('/idea-dump/assets/')) return []
  const paths: string[] = []
  const re = new RegExp(ASSET_PATH_RE.source, ASSET_PATH_RE.flags)
  let match: RegExpExecArray | null
  while ((match = re.exec(html)) !== null) {
    const path = match[0]
    if (!paths.includes(path)) paths.push(path)
  }
  return paths
}

/** Lecture synchrone du cache (affichage immédiat si déjà chargé). */
export function peekIdeaDumpMediaSrc(src: string): string | null {
  if (!src) return null
  if (src.startsWith('data:') || /^https?:\/\//i.test(src)) return src
  const path = canonicalIdeaDumpAssetPath(src)
  if (!isIdeaDumpProtectedAssetUrl(path)) return resolveIdeaDumpMediaUrl(src)
  return dataUrlCache.get(path) ?? blobCache.get(path) ?? null
}

/** Évite un second téléchargement après upload (data URL déjà en mémoire). */
export function primeIdeaDumpMediaDataUrl(src: string, dataUrl: string): void {
  if (!dataUrl.startsWith('data:')) return
  dataUrlCache.set(canonicalIdeaDumpAssetPath(src), dataUrl)
}

export function invalidateIdeaDumpAssetCache(assetId: string) {
  const path = `/idea-dump/assets/${assetId}/content`
  dataUrlCache.delete(path)
  inFlight.delete(path)
  const cached = blobCache.get(path)
  if (cached) {
    URL.revokeObjectURL(cached)
    blobCache.delete(path)
  }
}

/** Ne révoque que les blob URLs orphelines (pas celles encore dans blobCache). */
export function revokeIdeaDumpMediaBlob(blobUrl: string) {
  if (!blobUrl.startsWith('blob:')) return
  let inCache = false
  for (const value of blobCache.values()) {
    if (value === blobUrl) {
      inCache = true
      break
    }
  }
  if (!inCache) URL.revokeObjectURL(blobUrl)
}

/**
 * Précharge les images d’une note en arrière-plan (ouverture éditeur / liste).
 */
export function prefetchIdeaDumpMediaFromHtml(
  html: string,
  token: string | null | undefined,
): void {
  if (!token || typeof window === 'undefined') return
  const paths = extractAssetPathsFromHtml(html)
  for (const path of paths) {
    if (peekIdeaDumpMediaSrc(path)) continue
    void getAuthenticatedIdeaDumpMediaSrc(path, token).catch(() => {})
  }
}

/**
 * URL affichable dans l’éditeur : cache mémoire, déduplication des requêtes en vol,
 * fetch authentifié pour les assets ERP.
 */
export async function getAuthenticatedIdeaDumpMediaSrc(
  src: string,
  token: string | null | undefined,
): Promise<string> {
  if (!src) return src
  if (src.startsWith('data:') || /^https?:\/\//i.test(src)) {
    return src
  }

  const path = canonicalIdeaDumpAssetPath(src)
  if (!isIdeaDumpProtectedAssetUrl(path)) {
    return resolveIdeaDumpMediaUrl(src)
  }

  if (!token) {
    return resolveIdeaDumpMediaUrl(src)
  }

  const dataCached = dataUrlCache.get(path)
  if (dataCached) return dataCached

  const blobCached = blobCache.get(path)
  if (blobCached) return blobCached

  const pending = inFlight.get(path)
  if (pending) return pending

  const load = (async (): Promise<string> => {
    const url = resolveIdeaDumpMediaUrl(path)
    const headers = new Headers()
    headers.set('Authorization', `Bearer ${token}`)
    const apiKey = import.meta.env.VITE_API_KEY as string | undefined
    if (apiKey?.trim()) headers.set('x-api-key', apiKey.trim())

    const res = await fetch(url, { headers })
    if (!res.ok) {
      throw new Error(`Image inaccessible (${res.status})`)
    }

    const blob = await res.blob()
    const blobUrl = URL.createObjectURL(blob)
    blobCache.set(path, blobUrl)
    return blobUrl
  })()

  inFlight.set(path, load)
  try {
    return await load
  } catch (e) {
    inFlight.delete(path)
    throw e
  } finally {
    if (inFlight.get(path) === load) inFlight.delete(path)
  }
}
