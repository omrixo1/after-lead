import { apiFetch } from './api'

export type WooCommerceStatusResponse =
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

export type WooCommerceConnectResponse = {
  integrationId: string
  status: 'connected'
  siteUrl: string
  webhooksRegistered: {
    registered: string[]
    skipped: string[]
    failed: string[]
  }
}

export function getWooCommerceStatus(token: string) {
  return apiFetch<WooCommerceStatusResponse>('/woocommerce/status', { token })
}

export function connectWooCommerce(
  token: string,
  body: { siteUrl: string; consumerKey: string; consumerSecret: string },
) {
  return apiFetch<WooCommerceConnectResponse>('/woocommerce/connect', {
    method: 'POST',
    token,
    body: JSON.stringify(body),
  })
}

export function disconnectWooCommerce(token: string, integrationId: string) {
  return apiFetch<{ ok: true }>('/woocommerce/disconnect', {
    method: 'POST',
    token,
    body: JSON.stringify({ integrationId }),
  })
}
