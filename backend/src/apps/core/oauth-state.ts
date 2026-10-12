import { createHmac, timingSafeEqual } from 'crypto'

export const OAUTH_STATE_TTL_MS = 15 * 60 * 1000

export type OAuthStatePayload = {
  tenantId: string
  connectionId: string
  nonce: string
  exp: number
}

export class OAuthStateError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'OAuthStateError'
  }
}

export function signOAuthState(payload: OAuthStatePayload, secret: string): string {
  if (!secret) throw new OAuthStateError('Secret OAuth manquant')
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url')
  const sig = createHmac('sha256', secret).update(body).digest('base64url')
  return `${body}.${sig}`
}

export function verifyOAuthState(state: string, secret: string, now = Date.now()): OAuthStatePayload {
  if (!secret) throw new OAuthStateError('Secret OAuth manquant')
  const parts = state.split('.')
  if (parts.length !== 2) throw new OAuthStateError('État OAuth malformé')
  const [body, sig] = parts
  const expected = createHmac('sha256', secret).update(body).digest('base64url')
  const a = Buffer.from(sig)
  const b = Buffer.from(expected)
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    throw new OAuthStateError('État OAuth altéré')
  }
  let payload: OAuthStatePayload
  try {
    payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as OAuthStatePayload
  } catch {
    throw new OAuthStateError('État OAuth malformé')
  }
  if (!payload?.tenantId || !payload?.connectionId || !payload?.nonce || typeof payload.exp !== 'number') {
    throw new OAuthStateError('État OAuth incomplet')
  }
  if (payload.exp < now) throw new OAuthStateError('État OAuth expiré')
  return payload
}

export function buildOAuthState(args: {
  tenantId: string
  connectionId: string
  nonce: string
  secret: string
  now?: number
}): string {
  const now = args.now ?? Date.now()
  return signOAuthState(
    {
      tenantId: args.tenantId,
      connectionId: args.connectionId,
      nonce: args.nonce,
      exp: now + OAUTH_STATE_TTL_MS,
    },
    args.secret,
  )
}
