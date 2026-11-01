import { createSign } from 'node:crypto'

export type FcmServiceAccount = {
  client_email: string
  private_key: string
  project_id?: string
}

type TokenCache = { accessToken: string; expiresAtMs: number }

let cached: TokenCache | null = null
let noopLogged = false

export function resetFcmStateForTests() {
  cached = null
  noopLogged = false
}

export function isFcmConfigured(): boolean {
  return Boolean(
    process.env.FCM_PROJECT_ID?.trim() && process.env.FCM_SERVICE_ACCOUNT_JSON?.trim(),
  )
}

/** Log once when push is a no-op because FCM env is missing. */
export function logFcmNoopOnce(log: (msg: string) => void) {
  if (noopLogged) return
  noopLogged = true
  log(
    'FCM non configuré (FCM_PROJECT_ID + FCM_SERVICE_ACCOUNT_JSON) — push no-op',
  )
}

export function parseFcmServiceAccount(
  b64 = process.env.FCM_SERVICE_ACCOUNT_JSON,
): FcmServiceAccount | null {
  if (!b64?.trim()) return null
  try {
    const raw = Buffer.from(b64.trim(), 'base64').toString('utf8')
    const json = JSON.parse(raw) as Partial<FcmServiceAccount>
    if (!json.client_email || !json.private_key) return null
    return {
      client_email: json.client_email,
      private_key: String(json.private_key).replace(/\\n/g, '\n'),
      project_id: json.project_id,
    }
  } catch {
    return null
  }
}

function b64url(input: Buffer | string): string {
  const buf = typeof input === 'string' ? Buffer.from(input) : input
  return buf.toString('base64url')
}

async function fetchAccessToken(sa: FcmServiceAccount): Promise<string> {
  const now = Math.floor(Date.now() / 1000)
  if (cached && cached.expiresAtMs > Date.now() + 60_000) {
    return cached.accessToken
  }

  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))
  const claim = b64url(
    JSON.stringify({
      iss: sa.client_email,
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
    }),
  )
  const unsigned = `${header}.${claim}`
  const sign = createSign('RSA-SHA256')
  sign.update(unsigned)
  sign.end()
  const signature = sign.sign(sa.private_key, 'base64url')
  const assertion = `${unsigned}.${signature}`

  const body = new URLSearchParams({
    grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
    assertion,
  })
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  })
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new Error(`FCM OAuth token failed (${res.status}): ${text.slice(0, 200)}`)
  }
  const data = (await res.json()) as { access_token: string; expires_in?: number }
  const expiresIn = Number(data.expires_in) || 3600
  cached = {
    accessToken: data.access_token,
    expiresAtMs: Date.now() + expiresIn * 1000,
  }
  return data.access_token
}

export async function sendFcmHttpV1(args: {
  token: string
  title: string
  body: string
  data?: Record<string, string>
}): Promise<void> {
  const projectId = process.env.FCM_PROJECT_ID?.trim()
  const sa = parseFcmServiceAccount()
  if (!projectId || !sa) {
    throw new Error('FCM not configured')
  }
  const accessToken = await fetchAccessToken(sa)
  const res = await fetch(
    `https://fcm.googleapis.com/v1/projects/${projectId}/messages:send`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        message: {
          token: args.token,
          notification: { title: args.title, body: args.body },
          data: args.data,
        },
      }),
    },
  )
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new Error(`FCM send failed (${res.status}): ${text.slice(0, 300)}`)
  }
}
