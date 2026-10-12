import { createHmac, timingSafeEqual } from 'crypto'

import type { AppConnection } from '@prisma/client'

import type { HeadersMap } from '../../core/app-adapter.interface'
import { headerValue } from '../../core/app-adapter.interface'
import { CredentialsCryptoService } from '../../core/credentials-crypto'

export type WooCredentials = {
  siteUrl: string
  consumerKey: string
  consumerSecret: string
  webhookSecret: string
}

export function verifyWooSignature(
  rawBody: Buffer,
  headers: HeadersMap,
  connection: AppConnection,
  crypto: CredentialsCryptoService,
): boolean {
  const signature = headerValue(headers, 'x-wc-webhook-signature')
  if (!signature) return false
  let creds: WooCredentials
  try {
    creds = crypto.decryptJson<WooCredentials>(connection.credentialsEnc)
  } catch {
    return false
  }
  if (!creds.webhookSecret) return false
  const digest = createHmac('sha256', creds.webhookSecret).update(rawBody).digest('base64')
  const a = Buffer.from(digest)
  const b = Buffer.from(signature)
  if (a.length !== b.length) return false
  return timingSafeEqual(a, b)
}
