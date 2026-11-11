import { createHmac, randomUUID } from 'crypto'
import { createReadStream, existsSync, mkdirSync, writeFileSync } from 'fs'
import { join } from 'path'

import { Injectable, NotFoundException } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { apiMessage } from '../common/api-text'

/**
 * Stockage privé des pièces jointes Finance.
 * Local (dev) sous uploads/finance ; URL signée HMAC courte durée.
 * Hook S3 : si AWS_S3_BUCKET est défini, la clé est préfixée `s3:`
 * (upload S3 à brancher sans changer l’API).
 */
@Injectable()
export class FinanceStorageService {
  constructor(private readonly config: ConfigService) {}

  private rootDir(): string {
    const configured = this.config.get<string>('FINANCE_UPLOAD_DIR')
    if (configured) return configured
    return join(process.cwd(), 'uploads', 'finance')
  }

  private signingSecret(): string {
    return (
      this.config.get<string>('FINANCE_SIGNED_URL_SECRET') ||
      this.config.get<string>('JWT_SECRET') ||
      'dev-finance-signed-url'
    )
  }

  async putPrivate(args: {
    tenantId: string
    fileName: string
    mimeType: string
    buffer: Buffer
  }): Promise<{ storageKey: string; sizeBytes: number }> {
    const safeName = args.fileName.replace(/[^a-zA-Z0-9._-]+/g, '_').slice(0, 120)
    const key = `${args.tenantId}/${randomUUID()}-${safeName}`
    const dir = join(this.rootDir(), args.tenantId)
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
    writeFileSync(join(this.rootDir(), key), args.buffer)
    return { storageKey: key, sizeBytes: args.buffer.length }
  }

  /** URL relative API signée (valide `ttlSec`, défaut 15 min). */
  signedUrl(storageKey: string, ttlSec = 900): string {
    const exp = Math.floor(Date.now() / 1000) + ttlSec
    const sig = createHmac('sha256', this.signingSecret())
      .update(`${storageKey}.${exp}`)
      .digest('hex')
    return `/finance/attachments/file?key=${encodeURIComponent(storageKey)}&exp=${exp}&sig=${sig}`
  }

  verifySigned(storageKey: string, exp: number, sig: string): boolean {
    if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) return false
    const expected = createHmac('sha256', this.signingSecret())
      .update(`${storageKey}.${exp}`)
      .digest('hex')
    return expected === sig
  }

  openStream(storageKey: string) {
    const path = join(this.rootDir(), storageKey)
    if (!existsSync(path)) throw new NotFoundException(apiMessage('finance.fileNotFound'))
    return createReadStream(path)
  }
}
