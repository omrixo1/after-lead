import { DEV_API_ORIGIN } from '@/lib/dev-api-port'

/**
 * URL absolue du backend (OAuth Meta, médias Drive, redirections).
 * `VITE_API_URL` dans `merchant-app/.env` — ex. http://localhost:5001 en local.
 */
export function getApiBase(): string {
  const fromEnv = (import.meta.env.VITE_API_URL as string | undefined)?.trim()
  if (fromEnv) {
    if (fromEnv.startsWith('/')) {
      console.warn(
        `[ERP] VITE_API_URL doit être une URL absolue du backend (ex. ${DEV_API_ORIGIN}), pas un chemin relatif.`,
      )
    }
    return fromEnv.replace(/\/$/, '')
  }

  if (import.meta.env.DEV) {
    return DEV_API_ORIGIN
  }

  return 'https://api.afterlead.io'
}

/**
 * Base pour `apiFetch` et la plupart des `fetch` applicatifs.
 * Par défaut `/api` (proxy Vite en dev, nginx en prod) — pas de CORS.
 * Pour forcer une URL absolue : `VITE_API_FETCH_PREFIX=http://localhost:5001`
 */
export function getApiFetchBase(): string {
  const explicit = (import.meta.env.VITE_API_FETCH_PREFIX as string | undefined)?.trim()
  if (explicit) {
    if (explicit.startsWith('/')) {
      return explicit.replace(/\/$/, '')
    }
    if (/^https?:\/\//i.test(explicit)) {
      return explicit.replace(/\/$/, '')
    }
  }

  return '/api'
}

/** Même origine que les fetch API (évite CORS sur blobs / médias authentifiés). */
export function getApiMediaBase(): string {
  return getApiFetchBase()
}
