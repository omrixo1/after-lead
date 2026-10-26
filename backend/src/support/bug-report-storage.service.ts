import { createHmac, randomUUID } from 'crypto'
import { createReadStream, existsSync, mkdirSync, writeFileSync } from 'fs'
import { join } from 'path'

import { Injectable, NotFoundException } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'

/** Stockage privé des pièces jointes signalements (local + URLs signées HMAC). */
@Injectable()
export class BugReportStorageService {
  constructor(private readonly config: ConfigService) {}

  private rootDir(): string {
    const configured = this.config.get<string>('BUG_REPORT_UPLOAD_DIR')
    if (configured) return configured
    return join(process.cwd(), 'uploads', 'bug-reports')
  }

  private signingSecret(): string {
    return (
      this.config.get<string>('BUG_REPORT_SIGNED_URL_SECRET') ||
      this.config.get<string>('JWT_SECRET') ||
      'dev-bug-report-signed-url'
    )
  }

  async putPrivate(args: {
    scope: string
    fileName: string
    mimeType: string
    buffer: Buffer
  }): Promise<{ storageKey: string; sizeBytes: number }> {
    const safeName = args.fileName.replace(/[^a-zA-Z0-9._-]+/g, '_').slice(0, 120)
    const key = `${args.scope}/${randomUUID()}-${safeName}`
    const dir = join(this.rootDir(), args.scope)
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
    writeFileSync(join(this.rootDir(), key), args.buffer)
    return { storageKey: key, sizeBytes: args.buffer.length }
  }

  signedUrl(storageKey: string, ttlSec = 900): string {
    const exp = Math.floor(Date.now() / 1000) + ttlSec
    const sig = createHmac('sha256', this.signingSecret())
      .update(`${storageKey}.${exp}`)
      .digest('hex')
    return `/support/bug-reports/file?key=${encodeURIComponent(storageKey)}&exp=${exp}&sig=${sig}`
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
    if (!existsSync(path)) throw new NotFoundException('Fichier introuvable')
    return createReadStream(path)
  }
}
