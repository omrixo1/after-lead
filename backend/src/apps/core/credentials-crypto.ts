import { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } from 'crypto'

import { Injectable, ServiceUnavailableException } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { apiMessage } from '../../common/api-text'

const PREFIX = 'enc:gcm1:'
export const APP_CREDENTIALS_ENCRYPTION_KEY = 'APP_CREDENTIALS_ENCRYPTION_KEY'

/** Ciphertext that this key cannot open (other key or corrupted): the secret must be re-entered. */
export class CredentialsUndecryptableError extends ServiceUnavailableException {
  constructor() {
    super(apiMessage('apps.credentialsReconnect'))
  }
}

/** AES-256-GCM pour les credentials AppConnection. Clé obligatoire — pas de fallback. */
@Injectable()
export class CredentialsCryptoService {
  private readonly key: Buffer

  constructor(private readonly config: ConfigService) {
    const secret = this.config.get<string>(APP_CREDENTIALS_ENCRYPTION_KEY)?.trim()
    if (!secret) {
      throw new Error(`${APP_CREDENTIALS_ENCRYPTION_KEY} manquant — le serveur ne peut pas démarrer.`)
    }
    this.key = createHash('sha256').update(secret, 'utf8').digest()
  }

  encryptJson(value: Record<string, unknown>): string {
    return this.encryptUtf8(JSON.stringify(value))
  }

  decryptJson<T extends Record<string, unknown> = Record<string, unknown>>(stored: string): T {
    const plain = this.decryptUtf8(stored)
    return JSON.parse(plain) as T
  }

  /** AES-256-GCM pour secrets UTF-8 (ex. OrderScanToken.rawToken). */
  encryptUtf8(plaintext: string): string {
    const iv = randomBytes(12)
    const cipher = createCipheriv('aes-256-gcm', this.key, iv)
    const encrypted = Buffer.concat([cipher.update(Buffer.from(plaintext, 'utf8')), cipher.final()])
    const tag = cipher.getAuthTag()
    return `${PREFIX}${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`
  }

  decryptUtf8(stored: string): string {
    if (!stored.startsWith(PREFIX)) {
      throw new ServiceUnavailableException(apiMessage('apps.encryptedCredsInvalid'))
    }
    const parts = stored.slice(PREFIX.length).split(':')
    if (parts.length !== 3) throw new ServiceUnavailableException(apiMessage('apps.encryptedCredsInvalid'))
    const [ivB64, tagB64, dataB64] = parts
    const iv = Buffer.from(ivB64, 'base64')
    const tag = Buffer.from(tagB64, 'base64')
    const data = Buffer.from(dataB64, 'base64')
    try {
      const decipher = createDecipheriv('aes-256-gcm', this.key, iv)
      decipher.setAuthTag(tag)
      return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8')
    } catch {
      throw new CredentialsUndecryptableError()
    }
  }

  isEncrypted(stored: string | null | undefined): boolean {
    return typeof stored === 'string' && stored.startsWith(PREFIX)
  }

  /** Stable short fingerprint of the derived AES key (safe to log / compare across hosts). */
  keyFingerprint(): string {
    return createHash('sha256').update(this.key).digest('hex').slice(0, 16)
  }
}

export function safeEqualBase64(a: string, b: string): boolean {
  try {
    const ba = Buffer.from(a)
    const bb = Buffer.from(b)
    if (ba.length !== bb.length) return false
    return timingSafeEqual(ba, bb)
  } catch {
    return false
  }
}

export function safeEqualUtf8(a: string, b: string): boolean {
  const ba = Buffer.from(a, 'utf8')
  const bb = Buffer.from(b, 'utf8')
  if (ba.length !== bb.length) return false
  return timingSafeEqual(ba, bb)
}
