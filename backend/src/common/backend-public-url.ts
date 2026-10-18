import type { ConfigService } from '@nestjs/config'

import { DEV_API_PORT } from './dev-api-port'

/** URL publique HTTPS de l’API (webhooks Shopify, OAuth callbacks, etc.). */
export function resolveBackendPublicUrl(config: ConfigService): string {
  const raw =
    config.get<string>('BACKEND_URL')?.trim() ||
    config.get<string>('BACKEND_PUBLIC_URL')?.trim() ||
    `http://localhost:${config.get<string>('PORT')?.trim() || String(DEV_API_PORT)}`
  return raw.replace(/\/$/, '')
}

export function isHttpsPublicBackendUrl(url: string): boolean {
  return url.trim().toLowerCase().startsWith('https://')
}
