import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'crypto'

const IV_BYTES = 12
const TAG_BYTES = 16

export function resolveDeveloperApiEncryptionKey(raw: string | undefined, nodeEnv: string | undefined): Buffer {
  const trimmed = raw?.trim()
  if (trimmed) {
    if (/^[0-9a-fA-F]{64}$/.test(trimmed)) {
      return Buffer.from(trimmed, 'hex')
    }
    const fromBase64 = Buffer.from(trimmed, 'base64')
    if (fromBase64.length === 32) return fromBase64
    throw new Error('DEVELOPER_API_ENCRYPTION_KEY must be 32 bytes (hex 64 chars or base64).')
  }
  if (nodeEnv === 'production') {
    throw new Error('DEVELOPER_API_ENCRYPTION_KEY is required in production.')
  }
  return createHash('sha256').update('erp-dev-developer-api-key').digest()
}

export function encryptDeveloperApiSecret(plain: string, key: Buffer): string {
  const iv = randomBytes(IV_BYTES)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()
  return Buffer.concat([iv, tag, encrypted]).toString('base64')
}

export function decryptDeveloperApiSecret(payload: string, key: Buffer): string {
  const buf = Buffer.from(payload, 'base64')
  if (buf.length <= IV_BYTES + TAG_BYTES) {
    throw new Error('Invalid encrypted developer API secret payload.')
  }
  const iv = buf.subarray(0, IV_BYTES)
  const tag = buf.subarray(IV_BYTES, IV_BYTES + TAG_BYTES)
  const encrypted = buf.subarray(IV_BYTES + TAG_BYTES)
  const decipher = createDecipheriv('aes-256-gcm', key, iv)
  decipher.setAuthTag(tag)
  return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8')
}

export function maskDeveloperApiSecret(secret: string): string {
  const s = secret.trim()
  if (!s) return ''
  if (s.length <= 12) return `${s.slice(0, 4)}…`
  return `${s.slice(0, 8)}…${s.slice(-4)}`
}

export function createDeveloperApiToken(prefix: string): string {
  const seed = `${prefix}:${Date.now()}:${randomBytes(24).toString('hex')}`
  const hash = createHash('sha256').update(seed).digest('hex')
  return `${prefix}_${hash}`
}
