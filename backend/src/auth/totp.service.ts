import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from 'crypto'
import { PlatformRole } from '@prisma/client'

import { APP_CREDENTIALS_ENCRYPTION_KEY } from '../apps/core/credentials-crypto'
import { PrismaService } from '../prisma/prisma.service'

const PREFIX = 'totp:gcm1:'

/**
 * Préparation TOTP 2FA pour SUPER_ADMIN.
 * Les endpoints existent ; l’obligation au login sera activée plus tard.
 */
@Injectable()
export class TotpService {
  private readonly key: Buffer

  constructor(
    private readonly prisma: PrismaService,
    config: ConfigService,
  ) {
    const secret = config.get<string>(APP_CREDENTIALS_ENCRYPTION_KEY)?.trim()
    if (!secret) {
      this.key = Buffer.alloc(0)
    } else {
      this.key = createHash('sha256').update(secret, 'utf8').digest()
    }
  }

  /** Génère un secret Base32 et un URI otpauth (pas encore activé). */
  async beginSetup(userId: string) {
    await this.assertSuperAdmin(userId)
    this.assertCryptoReady()
    const secret = randomBytes(20).toString('base64url').replace(/=/g, '').slice(0, 32)
    const enc = this.encryptSecret(secret)
    await this.prisma.user.update({
      where: { id: userId },
      data: { totpSecretEnc: enc, totpEnabled: false, totpVerifiedAt: null },
    })
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { email: true },
    })
    const otpauth = `otpauth://totp/AfterLead%20Admin:${encodeURIComponent(user.email)}?secret=${secret}&issuer=AfterLead%20Admin&algorithm=SHA1&digits=6&period=30`
    return {
      secret,
      otpauthUrl: otpauth,
      enabled: false,
      note: 'Confirmez avec POST /auth/admin/totp/enable — obligation login plus tard.',
    }
  }

  async enable(userId: string, code: string) {
    await this.assertSuperAdmin(userId)
    this.assertCryptoReady()
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { totpSecretEnc: true },
    })
    if (!user.totpSecretEnc) throw new BadRequestException('Lancez d’abord /auth/admin/totp/setup')
    const secret = this.decryptSecret(user.totpSecretEnc)
    if (!this.verifyCode(secret, code)) {
      throw new BadRequestException('Code TOTP invalide')
    }
    await this.prisma.user.update({
      where: { id: userId },
      data: { totpEnabled: true, totpVerifiedAt: new Date() },
    })
    return { enabled: true }
  }

  async status(userId: string) {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { totpEnabled: true, totpVerifiedAt: true, platformRole: true, isSuperAdmin: true },
    })
    return {
      enabled: user.totpEnabled,
      verifiedAt: user.totpVerifiedAt,
      requiredLater: user.platformRole === PlatformRole.SUPER_ADMIN || user.isSuperAdmin,
    }
  }

  /** Vérifie un code (pour usage futur au login). */
  async verifyForUser(userId: string, code: string): Promise<boolean> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { totpSecretEnc: true, totpEnabled: true },
    })
    if (!user?.totpEnabled || !user.totpSecretEnc) return false
    try {
      return this.verifyCode(this.decryptSecret(user.totpSecretEnc), code)
    } catch {
      return false
    }
  }

  private async assertSuperAdmin(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { platformRole: true, isSuperAdmin: true },
    })
    if (!user || (user.platformRole !== PlatformRole.SUPER_ADMIN && !user.isSuperAdmin)) {
      throw new ForbiddenException('TOTP réservé aux SUPER_ADMIN')
    }
  }

  private assertCryptoReady() {
    if (!this.key.length) {
      throw new ServiceUnavailableException('APP_CREDENTIALS_ENCRYPTION_KEY requis pour TOTP')
    }
  }

  private encryptSecret(secret: string): string {
    const iv = randomBytes(12)
    const cipher = createCipheriv('aes-256-gcm', this.key, iv)
    const encrypted = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()])
    const tag = cipher.getAuthTag()
    return `${PREFIX}${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`
  }

  private decryptSecret(stored: string): string {
    if (!stored.startsWith(PREFIX)) throw new BadRequestException('Secret TOTP invalide')
    const [ivB64, tagB64, dataB64] = stored.slice(PREFIX.length).split(':')
    const decipher = createDecipheriv('aes-256-gcm', this.key, Buffer.from(ivB64, 'base64'))
    decipher.setAuthTag(Buffer.from(tagB64, 'base64'))
    return Buffer.concat([
      decipher.update(Buffer.from(dataB64, 'base64')),
      decipher.final(),
    ]).toString('utf8')
  }

  /** HOTP/TOTP RFC 6238 — fenêtre ±1 step. */
  private verifyCode(secretUtf8: string, code: string): boolean {
    const step = Math.floor(Date.now() / 1000 / 30)
    for (const delta of [-1, 0, 1]) {
      if (this.hotp(secretUtf8, step + delta) === code) return true
    }
    return false
  }

  private hotp(secret: string, counter: number): string {
    const buf = Buffer.alloc(8)
    buf.writeBigUInt64BE(BigInt(counter))
    const hmac = createHmac('sha1', Buffer.from(secret, 'utf8')).update(buf).digest()
    const offset = hmac[hmac.length - 1] & 0xf
    const bin =
      ((hmac[offset] & 0x7f) << 24) |
      ((hmac[offset + 1] & 0xff) << 16) |
      ((hmac[offset + 2] & 0xff) << 8) |
      (hmac[offset + 3] & 0xff)
    return String(bin % 1_000_000).padStart(6, '0')
  }
}
