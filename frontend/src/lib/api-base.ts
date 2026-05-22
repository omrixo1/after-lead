/**
 * Base URL du backend ERP (sans slash final).
 * Définir `VITE_API_URL` dans `.env` (dev) ou `.env.production` (build prod).
 * Doit être une URL absolue (ex. http://127.0.0.1:5002), pas `/api` — requis pour OAuth Meta.
 */
export function getApiBase(): string {
  const fromEnv = (import.meta.env.VITE_API_URL as string | undefined)?.trim()
  if (fromEnv) {
    if (fromEnv.startsWith('/')) {
      console.warn(
        '[ERP] VITE_API_URL doit être une URL absolue du backend (ex. http://127.0.0.1:5002), pas un chemin relatif.',
      )
    }
    return fromEnv.replace(/\/$/, '')
  }

  if (import.meta.env.DEV) {
    return 'http://127.0.0.1:5002'
  }

  console.warn(
    '[ERP] VITE_API_URL manquant au build — repli http://localhost:5002. Définir VITE_API_URL dans .env.production.',
  )
  return 'http://localhost:5002'
}

/** Préfixe pour les appels `fetch` : en dev, `/api` passe par le proxy Vite si vous préférez éviter le CORS. */
export function getApiFetchBase(): string {
  const base = getApiBase()
  if (!import.meta.env.DEV) return base

  const proxyPath = (import.meta.env.VITE_API_FETCH_PREFIX as string | undefined)?.trim()
  if (proxyPath?.startsWith('/')) {
    return proxyPath.replace(/\/$/, '')
  }

  return base
}
