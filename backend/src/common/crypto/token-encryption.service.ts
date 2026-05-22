import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'crypto'

import { Injectable, ServiceUnavailableException } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'

const PREFIX = 'enc:v1:'

@Injectable()
export class TokenEncryptionService {
  private readonly key: Buffer

  constructor(private readonly config: ConfigService) {
    const secret =
      this.config.get<string>('TOKEN_ENCRYPTION_KEY')?.trim() ||
      this.config.get<string>('JWT_SECRET')?.trim()
    if (!secret) {
      throw new ServiceUnavailableException(
        'TOKEN_ENCRYPTION_KEY ou JWT_SECRET requis pour chiffrer les tokens.',
      )
    }
    this.key = createHash('sha256').update(secret, 'utf8').digest()
  }

  encrypt(plaintext: string): string {
    if (!plaintext) return ''
    const iv = randomBytes(16)
    const cipher = createCipheriv('aes-256-cbc', this.key, iv)
    const encrypted = Buffer.concat([
      cipher.update(plaintext, 'utf8'),
      cipher.final(),
    ])
    return `${PREFIX}${iv.toString('base64')}:${encrypted.toString('base64')}`
  }

  decrypt(stored: string): string {
    if (!stored) return ''
    if (!stored.startsWith(PREFIX)) {
      return stored
    }
    const payload = stored.slice(PREFIX.length)
    const sep = payload.indexOf(':')
    if (sep < 0) {
      throw new ServiceUnavailableException('Token chiffré invalide.')
    }
    const iv = Buffer.from(payload.slice(0, sep), 'base64')
    const data = Buffer.from(payload.slice(sep + 1), 'base64')
    const decipher = createDecipheriv('aes-256-cbc', this.key, iv)
    return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8')
  }

  isEncrypted(stored: string): boolean {
    return stored.startsWith(PREFIX)
  }
}
