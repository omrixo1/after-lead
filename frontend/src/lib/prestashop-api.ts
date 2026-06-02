import { apiFetch } from './api'

export type PrestaShopStatusResponse =
  | { connected: false }
  | {
      connected: true
      integrationId: string
      siteUrl: string | null
      name: string
      status: string
      lastSyncAt: string | null
      connectedAt: string
    }

export type PrestaShopConnectResponse = {
  integrationId: string
  status: 'connected'
  siteUrl: string
}

export function getPrestaShopStatus(token: string) {
  return apiFetch<PrestaShopStatusResponse>('/prestashop/status', { token })
}

export function connectPrestaShop(
  token: string,
  body: { siteUrl: string; apiKey: string },
) {
  return apiFetch<PrestaShopConnectResponse>('/prestashop/connect', {
    method: 'POST',
    token,
    body: JSON.stringify(body),
  })
}

export function disconnectPrestaShop(token: string, integrationId: string) {
  return apiFetch<{ ok: true }>('/prestashop/disconnect', {
    method: 'POST',
    token,
    body: JSON.stringify({ integrationId }),
  })
}
