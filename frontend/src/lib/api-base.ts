/** Base URL for ERP API calls. Prod: VITE_API_URL. Dev: `/api` proxied by Vite (see vite.config). */
export function getApiBase(): string {
  const raw = import.meta.env.VITE_API_URL as string | undefined
  const base = raw?.trim()
    ? raw.trim()
    : import.meta.env.DEV
      ? '/api'
      : 'http://localhost:5002'
  return base.replace(/\/$/, '')
}
