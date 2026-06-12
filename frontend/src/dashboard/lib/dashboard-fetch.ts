import { getStoredToken } from '@/auth/token-storage'
import { apiFetch } from '@/lib/api'

export async function dashboardFetch<T>(
  path: string,
  options?: RequestInit & { token?: string | null },
): Promise<T> {
  const token = options?.token ?? getStoredToken()
  if (!token) {
    throw new Error('Session expirée — reconnectez-vous.')
  }
  return apiFetch<T>(path, { ...options, token })
}

export function buildQuery(params: Record<string, string | number | undefined | null>): string {
  const qs = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value == null || value === '') continue
    qs.set(key, String(value))
  }
  const s = qs.toString()
  return s ? `?${s}` : ''
}
