import { parseBuilderRoute } from '@/lib/builder-route'
import { setBuilderAccessToken } from '@/lib/builder-auth-token'

export const BUILDER_TOKEN_REQUEST = 'afterlead-builder-token-request'
export const BUILDER_TOKEN_RESPONSE = 'afterlead-builder-token-response'

function erpDashboardOrigin(): string {
  const route = parseBuilderRoute()
  if (route?.erpOrigin) return route.erpOrigin

  const raw =
    (import.meta.env.VITE_DASHBOARD_API_URL as string | undefined)?.replace(/\/$/, '') ??
    'http://localhost:3003'
  return new URL(raw).origin
}

/** Demande un JWT frais au dashboard parent (session + refresh côté ERP). */
export function requestFreshTokenFromDashboard(timeoutMs = 4_000): Promise<string | null> {
  return new Promise((resolve) => {
    if (!window.opener) {
      resolve(null)
      return
    }

    const erp = erpDashboardOrigin()

    const onMessage = (event: MessageEvent) => {
      if (event.origin !== erp) return
      const data = event.data as { type?: string; accessToken?: string | null }
      if (data?.type !== BUILDER_TOKEN_RESPONSE) return
      window.removeEventListener('message', onMessage)
      window.clearTimeout(timeout)
      const token = typeof data.accessToken === 'string' ? data.accessToken.trim() : ''
      if (token) {
        setBuilderAccessToken(token)
        resolve(token)
        return
      }
      resolve(null)
    }

    const timeout = window.setTimeout(() => {
      window.removeEventListener('message', onMessage)
      resolve(null)
    }, timeoutMs)

    window.addEventListener('message', onMessage)
    window.opener.postMessage({ type: BUILDER_TOKEN_REQUEST }, erp)
  })
}
