import { createHmac, timingSafeEqual } from 'crypto'

import type { AppConnection } from '@prisma/client'

import { headerValue, type HeadersMap } from '../../core/app-adapter.interface'
import { CredentialsCryptoService } from '../../core/credentials-crypto'

export type ShopifyCredentials = {
  /** Mode OAuth boutique */
  accessToken?: string
  clientId?: string
  clientSecret?: string
  /** Mode dev : clé de signature webhook admin store */
  webhookSecret?: string
  shop?: string
  refreshToken?: string
  accessTokenExpiresAt?: string
  refreshTokenExpiresAt?: string
  refreshRejected?: boolean
}

export function verifyShopifyHmac(
  rawBody: Buffer,
  headers: HeadersMap,
  connection: AppConnection,
  crypto: CredentialsCryptoService,
): boolean {
  const hmacHeader = headerValue(headers, 'x-shopify-hmac-sha256')
  if (!hmacHeader) return false

  let creds: ShopifyCredentials
  try {
    creds = crypto.decryptJson<ShopifyCredentials>(connection.credentialsEnc)
  } catch {
    return false
  }

  const secret = creds.webhookSecret || creds.clientSecret
  if (!secret) return false

  const digest = createHmac('sha256', secret).update(rawBody).digest('base64')
  const a = Buffer.from(digest)
  const b = Buffer.from(hmacHeader)
  if (a.length !== b.length) return false
  return timingSafeEqual(a, b)
}
