import * as crypto from 'crypto'

export type GoogleOAuthIntent = 'login' | 'signup'

export type GoogleOAuthStatePayload = {
  intent: GoogleOAuthIntent
  nonce: string
  iat: number
  exp: number
}

const STATE_TTL_SEC = 15 * 60
const STATE_PREFIX = 'goauth1'

function b64url(buf: Buffer): string {
  return buf
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '')
}

function fromB64url(s: string): Buffer {
  const pad = s.length % 4 === 0 ? '' : '='.repeat(4 - (s.length % 4))
  return Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/') + pad, 'base64')
}

/** State OAuth signé (HMAC) — porte l’intent sans cookie de session. */
export function signGoogleOAuthState(
  intent: GoogleOAuthIntent,
  secret: string,
  nowSec = Math.floor(Date.now() / 1000),
): string {
  const payload: GoogleOAuthStatePayload = {
    intent: intent === 'signup' ? 'signup' : 'login',
    nonce: crypto.randomBytes(16).toString('hex'),
    iat: nowSec,
    exp: nowSec + STATE_TTL_SEC,
  }
  const body = b64url(Buffer.from(JSON.stringify(payload), 'utf8'))
  const sig = b64url(
    crypto.createHmac('sha256', secret).update(`${STATE_PREFIX}.${body}`).digest(),
  )
  return `${STATE_PREFIX}.${body}.${sig}`
}

export function verifyGoogleOAuthState(
  raw: string | null | undefined,
  secret: string,
  nowSec = Math.floor(Date.now() / 1000),
): GoogleOAuthStatePayload | null {
  if (!raw || typeof raw !== 'string') return null
  const parts = raw.split('.')
  if (parts.length !== 3 || parts[0] !== STATE_PREFIX) return null
  const [, body, sig] = parts
  const expected = b64url(
    crypto.createHmac('sha256', secret).update(`${STATE_PREFIX}.${body}`).digest(),
  )
  const a = Buffer.from(sig)
  const b = Buffer.from(expected)
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null
  try {
    const payload = JSON.parse(fromB64url(body).toString('utf8')) as GoogleOAuthStatePayload
    if (payload.intent !== 'login' && payload.intent !== 'signup') return null
    if (typeof payload.exp !== 'number' || payload.exp < nowSec) return null
    if (typeof payload.iat !== 'number' || payload.iat > nowSec + 60) return null
    return payload
  } catch {
    return null
  }
}

export function parseGoogleOAuthIntent(raw: unknown): GoogleOAuthIntent {
  const v = Array.isArray(raw) ? raw[0] : raw
  return v === 'signup' ? 'signup' : 'login'
}
