import { createHash, createHmac, timingSafeEqual } from 'crypto'

export function sha256Hex(raw: string): string {
  return createHash('sha256').update(raw).digest('hex')
}

export function buildConnectApiSignaturePayload(params: {
  timestamp: string
  method: string
  path: string
  bodyRaw: string
}): string {
  const method = params.method.trim().toUpperCase()
  const path = params.path.split('?')[0] || params.path
  const bodyHash = sha256Hex(params.bodyRaw)
  return `${params.timestamp}\n${method}\n${path}\n${bodyHash}`
}

export function signConnectApiRequest(secret: string, payload: string): string {
  return createHmac('sha256', secret).update(payload).digest('hex')
}

export function verifyConnectApiSignature(
  secret: string,
  payload: string,
  providedSignature: string,
): boolean {
  const expected = signConnectApiRequest(secret, payload)
  const a = Buffer.from(expected, 'utf8')
  const b = Buffer.from(providedSignature.trim(), 'utf8')
  if (a.length !== b.length) return false
  return timingSafeEqual(a, b)
}

export function parseConnectApiTimestamp(raw: string): number | null {
  const trimmed = raw.trim()
  if (!/^\d{10,13}$/.test(trimmed)) return null
  const n = Number.parseInt(trimmed, 10)
  if (!Number.isFinite(n)) return null
  return trimmed.length >= 13 ? Math.floor(n / 1000) : n
}

export function isConnectApiTimestampFresh(
  timestampSec: number,
  nowSec: number,
  maxSkewSec: number,
): boolean {
  return Math.abs(nowSec - timestampSec) <= maxSkewSec
}
