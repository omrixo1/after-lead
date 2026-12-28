import { createHmac, randomUUID } from 'crypto'
import { createReadStream, existsSync, mkdirSync, writeFileSync } from 'fs'
import { join } from 'path'

import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'

import { apiMessage } from '../common/api-text'

const MAX_BYTES = 5_000_000
const MIME_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
}

/** Private signature / signed-scan files for internal releases. */
@Injectable()
export class InternalReleaseStorageService {
  constructor(private readonly config: ConfigService) {}

  private rootDir(): string {
    return this.config.get<string>('INTERNAL_RELEASE_UPLOAD_DIR') || join(process.cwd(), 'uploads', 'internal-releases')
  }

  put(tenantId: string, body: { mimeType?: string; contentBase64?: string; fileName?: string }) {
    const mime = String(body?.mimeType ?? '')
    const ext = MIME_EXT[mime]
    const raw = String(body?.contentBase64 ?? '').replace(/^data:[^;]+;base64,/, '')
    const buffer = raw ? Buffer.from(raw, 'base64') : null
    if (!ext || !buffer?.length || buffer.length > MAX_BYTES) {
      throw new BadRequestException(apiMessage('internalRelease.fileInvalid'))
    }
    const key = `${tenantId}/${randomUUID()}.${ext}`
    const dir = join(this.rootDir(), tenantId)
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
    writeFileSync(join(this.rootDir(), key), buffer)
    return { key, mimeType: mime, fileName: String(body.fileName ?? `file.${ext}`).slice(0, 180) }
  }

  open(key: string) {
    if (!key || key.includes('..')) throw new NotFoundException(apiMessage('internalRelease.notFound'))
    const path = join(this.rootDir(), key)
    if (!existsSync(path)) throw new NotFoundException(apiMessage('internalRelease.notFound'))
    return createReadStream(path)
  }

  /** Kept for optional signed links; authenticated download is the default. */
  sign(key: string, ttlSec = 900): string {
    const secret = this.config.get<string>('JWT_SECRET') || 'dev-internal-release'
    const exp = Math.floor(Date.now() / 1000) + ttlSec
    return createHmac('sha256', secret).update(`${key}.${exp}`).digest('hex')
  }
}
