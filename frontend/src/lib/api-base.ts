/** Base URL for ERP API calls. Dev default `/api` is proxied by Vite (see vite.config). */
export function getApiBase(): string {
  const raw = import.meta.env.VITE_API_URL as string | undefined
  return (raw ?? '/api').replace(/\/$/, '')
}
