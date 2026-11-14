import { createHmac, randomUUID } from 'crypto'
import { createReadStream, existsSync, mkdirSync, writeFileSync } from 'fs'
import { join } from 'path'

import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'

import { apiMessage } from '../common/api-text'

const MAX_BYTES = 5_000_000
const MIME_EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }

/** Photos de casse WMS (retours dotation) : stockage privé local + URL signée HMAC. */
@Injectable()
export class WmsPhotoStorageService {
  constructor(private readonly config: ConfigService) {}

  private rootDir(): string {
    return this.config.get<string>('WMS_PHOTO_UPLOAD_DIR') || join(process.cwd(), 'uploads', 'wms-damage')
  }

  private secret(): string {
    return this.config.get<string>('JWT_SECRET') || 'dev-wms-photo-signed-url'
  }

  put(tenantId: string, body: { mimeType?: string; contentBase64?: string }) {
    const ext = MIME_EXT[String(body?.mimeType)]
    const buffer = body?.contentBase64 ? Buffer.from(body.contentBase64, 'base64') : null
    if (!ext || !buffer?.length || buffer.length > MAX_BYTES) {
      throw new BadRequestException(apiMessage('handout.photoInvalid'))
    }
    const key = `${tenantId}/${randomUUID()}.${ext}`
    const dir = join(this.rootDir(), tenantId)
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
    writeFileSync(join(this.rootDir(), key), buffer)
    return { key, mimeType: String(body.mimeType), url: this.signedUrl(key) }
  }

  signedUrl(key: string, ttlSec = 3600): string {
    const exp = Math.floor(Date.now() / 1000) + ttlSec
    const sig = createHmac('sha256', this.secret()).update(`${key}.${exp}`).digest('hex')
    return `/inventory/wms/handouts/photos/file?key=${encodeURIComponent(key)}&exp=${exp}&sig=${sig}`
  }

  openSigned(key: string, exp: number, sig: string) {
    const expected = createHmac('sha256', this.secret()).update(`${key}.${exp}`).digest('hex')
    if (!key || key.includes('..') || !Number.isFinite(exp) || exp < Date.now() / 1000 || expected !== sig) {
      throw new NotFoundException(apiMessage('handout.photoInvalid'))
    }
    const path = join(this.rootDir(), key)
    if (!existsSync(path)) throw new NotFoundException(apiMessage('handout.photoInvalid'))
    return createReadStream(path)
  }
}
