import * as crypto from 'crypto'

import { UnauthorizedException } from '@nestjs/common'

export type MetaSignedRequestPayload = {
  user_id?: string | number
  algorithm?: string
  issued_at?: number
  expires?: number
}

function base64UrlDecodeToBuffer(input: string): Buffer {
  const pad = input.length % 4 === 0 ? '' : '='.repeat(4 - (input.length % 4))
  const b64 = input.replace(/-/g, '+').replace(/_/g, '/') + pad
  return Buffer.from(b64, 'base64')
}

function base64UrlDecodeToString(input: string): string {
  return base64UrlDecodeToBuffer(input).toString('utf8')
}

/** Parse et vérifie un `signed_request` Meta (deauthorize / data deletion). */
export function parseMetaSignedRequest(
  signedRequest: string,
  appSecret: string,
): MetaSignedRequestPayload {
  const trimmed = signedRequest.trim()
  const dot = trimmed.indexOf('.')
  if (dot <= 0 || dot >= trimmed.length - 1) {
    throw new UnauthorizedException('Format signed_request Meta invalide')
  }

  const encodedSig = trimmed.slice(0, dot)
  const payload = trimmed.slice(dot + 1)

  const sig = base64UrlDecodeToBuffer(encodedSig)
  const expectedSig = crypto.createHmac('sha256', appSecret).update(payload).digest()

  if (sig.length !== expectedSig.length || !crypto.timingSafeEqual(sig, expectedSig)) {
    throw new UnauthorizedException('Signature Meta invalide')
  }

  let data: MetaSignedRequestPayload
  try {
    data = JSON.parse(base64UrlDecodeToString(payload)) as MetaSignedRequestPayload
  } catch {
    throw new UnauthorizedException('Payload signed_request Meta invalide')
  }

  if (data.algorithm && data.algorithm.toUpperCase() !== 'HMAC-SHA256') {
    throw new UnauthorizedException('Algorithme Meta non supporté')
  }

  if (typeof data.expires === 'number' && data.expires * 1000 < Date.now()) {
    throw new UnauthorizedException('signed_request Meta expiré')
  }

  return data
}

export function metaUserIdFromSignedPayload(payload: MetaSignedRequestPayload): string {
  const raw = payload.user_id
  if (raw == null || `${raw}`.trim() === '') {
    throw new UnauthorizedException('user_id absent du signed_request Meta')
  }
  return String(raw).trim()
}
