import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import * as bcrypt from 'bcrypt'
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
} from 'crypto'
import { PlatformRole } from '@prisma/client'

import { APP_CREDENTIALS_ENCRYPTION_KEY } from '../apps/core/credentials-crypto'
import { apiMessage } from '../common/api-text'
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
      select: { id: true, email: true },
    })
    const otpauth = `otpauth://totp/AfterLead%20Admin:${encodeURIComponent(user.email ?? user.id)}?secret=${secret}&issuer=AfterLead%20Admin&algorithm=SHA1&digits=6&period=30`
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
    if (!user.totpSecretEnc) throw new BadRequestException(apiMessage('auth.totpSetupFirst'))
    const secret = this.decryptSecret(user.totpSecretEnc)
    if (!this.verifyCode(secret, code)) {
      throw new BadRequestException(apiMessage('auth.totpInvalid'))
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

  /* ------------------------------------------------------------------ */
  /* 2FA marchande (Réglages → Sécurité) — vrai Base32 RFC 6238.         */
  /* ------------------------------------------------------------------ */

  /** Démarre l’activation : secret Base32 + URI otpauth (non activé). */
  async beginMerchantSetup(userId: string) {
    this.assertCryptoReady()
    const secret = base32Encode(randomBytes(20))
    await this.prisma.user.update({
      where: { id: userId },
      data: {
        totpSecretEnc: this.encryptSecret(`b32:${secret}`),
        totpEnabled: false,
        totpVerifiedAt: null,
        totpBackupCodes: [],
      },
    })
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { id: true, email: true },
    })
    const otpauthUrl = `otpauth://totp/AfterLead:${encodeURIComponent(user.email ?? user.id)}?secret=${secret}&issuer=AfterLead&algorithm=SHA1&digits=6&period=30`
    return { secret, otpauthUrl, enabled: false }
  }

  /** Confirme l’activation avec un code, génère les codes de secours. */
  async enableMerchant(userId: string, code: string) {
    this.assertCryptoReady()
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { totpSecretEnc: true },
    })
    if (!user.totpSecretEnc) {
      throw new BadRequestException(apiMessage('auth.totpConfigFirst'))
    }
    if (!this.verifyMerchantCode(user.totpSecretEnc, code)) {
      throw new BadRequestException(apiMessage('auth.totpInvalidCheckClock'))
    }
    const backupCodes = generateBackupCodes()
    await this.prisma.user.update({
      where: { id: userId },
      data: {
        totpEnabled: true,
        totpVerifiedAt: new Date(),
        totpBackupCodes: backupCodes.map(hashBackupCode),
      },
    })
    return { enabled: true, backupCodes }
  }

  /** Régénère les codes de secours (code TOTP requis). */
  async regenerateBackupCodes(userId: string, code: string) {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { totpSecretEnc: true, totpEnabled: true },
    })
    if (!user.totpEnabled || !user.totpSecretEnc) {
      throw new BadRequestException(apiMessage('auth.totpNotEnabled'))
    }
    if (!this.verifyMerchantCode(user.totpSecretEnc, code)) {
      throw new BadRequestException(apiMessage('auth.invalidCode'))
    }
    const backupCodes = generateBackupCodes()
    await this.prisma.user.update({
      where: { id: userId },
      data: { totpBackupCodes: backupCodes.map(hashBackupCode) },
    })
    return { backupCodes }
  }

  /** Désactivation : mot de passe + code TOTP ou code de secours. */
  async disableMerchant(userId: string, password: string, code: string) {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { passwordHash: true, totpSecretEnc: true, totpEnabled: true },
    })
    const ok = await bcrypt.compare(password, user.passwordHash)
    if (!ok) throw new UnauthorizedException(apiMessage('auth.wrongPassword'))
    if (!user.totpEnabled) return { enabled: false }
    const codeOk =
      (user.totpSecretEnc && this.verifyMerchantCode(user.totpSecretEnc, code)) ||
      (await this.consumeBackupCode(userId, code))
    if (!codeOk) throw new BadRequestException(apiMessage('auth.invalidCode'))
    await this.prisma.user.update({
      where: { id: userId },
      data: {
        totpEnabled: false,
        totpSecretEnc: null,
        totpVerifiedAt: null,
        totpBackupCodes: [],
      },
    })
    return { enabled: false }
  }

  async merchantStatus(userId: string) {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { totpEnabled: true, totpVerifiedAt: true, totpBackupCodes: true },
    })
    const codes = Array.isArray(user.totpBackupCodes) ? user.totpBackupCodes : []
    return {
      enabled: user.totpEnabled,
      verifiedAt: user.totpVerifiedAt,
      backupCodesRemaining: codes.length,
    }
  }

  /** Vérifie un code au login : TOTP ou code de secours (consommé). */
  async verifyMerchantLogin(userId: string, code: string): Promise<boolean> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { totpSecretEnc: true, totpEnabled: true },
    })
    if (!user?.totpEnabled || !user.totpSecretEnc) return false
    try {
      if (this.verifyMerchantCode(user.totpSecretEnc, code)) return true
    } catch {
      // secret illisible : essayer les codes de secours
    }
    return this.consumeBackupCode(userId, code)
  }

  private verifyMerchantCode(storedEnc: string, code: string): boolean {
    const raw = this.decryptSecret(storedEnc)
    const secret = raw.startsWith('b32:') ? raw.slice(4) : raw
    const key = raw.startsWith('b32:') ? base32Decode(secret) : Buffer.from(secret, 'utf8')
    const clean = code.replace(/\s/g, '')
    if (!/^\d{6}$/.test(clean)) return false
    const step = Math.floor(Date.now() / 1000 / 30)
    for (const delta of [-1, 0, 1]) {
      if (hotpWithKey(key, step + delta) === clean) return true
    }
    return false
  }

  private async consumeBackupCode(userId: string, code: string): Promise<boolean> {
    const normalized = code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '')
    if (normalized.length < 8) return false
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { totpBackupCodes: true },
    })
    const hashes = Array.isArray(user?.totpBackupCodes)
      ? (user.totpBackupCodes as string[])
      : []
    const hash = hashBackupCode(normalized)
    if (!hashes.includes(hash)) return false
    await this.prisma.user.update({
      where: { id: userId },
      data: { totpBackupCodes: hashes.filter((h) => h !== hash) },
    })
    return true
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
      throw new ForbiddenException(apiMessage('auth.totpSuperAdminOnly'))
    }
  }

  private assertCryptoReady() {
    if (!this.key.length) {
      throw new ServiceUnavailableException(apiMessage('auth.totpEncryptionKeyRequired'))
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
    if (!stored.startsWith(PREFIX)) throw new BadRequestException(apiMessage('auth.totpSecretInvalid'))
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
    return hotpWithKey(Buffer.from(secret, 'utf8'), counter)
  }
}

/* ------------------------- Helpers RFC 6238 ------------------------- */

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'

export function base32Encode(buf: Buffer): string {
  let bits = 0
  let value = 0
  let out = ''
  for (const byte of buf) {
    value = (value << 8) | byte
    bits += 8
    while (bits >= 5) {
      out += BASE32_ALPHABET[(value >>> (bits - 5)) & 31]
      bits -= 5
    }
  }
  if (bits > 0) out += BASE32_ALPHABET[(value << (5 - bits)) & 31]
  return out
}

export function base32Decode(input: string): Buffer {
  const clean = input.toUpperCase().replace(/[^A-Z2-7]/g, '')
  let bits = 0
  let value = 0
  const bytes: number[] = []
  for (const ch of clean) {
    value = (value << 5) | BASE32_ALPHABET.indexOf(ch)
    bits += 5
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255)
      bits -= 8
    }
  }
  return Buffer.from(bytes)
}

export function hotpWithKey(key: Buffer, counter: number): string {
  const buf = Buffer.alloc(8)
  buf.writeBigUInt64BE(BigInt(counter))
  const hmac = createHmac('sha1', key).update(buf).digest()
  const offset = hmac[hmac.length - 1] & 0xf
  const bin =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff)
  return String(bin % 1_000_000).padStart(6, '0')
}

/** Code TOTP courant pour un secret Base32 (tests, débogage). */
export function currentTotpCode(secretBase32: string, atMs = Date.now()): string {
  return hotpWithKey(base32Decode(secretBase32), Math.floor(atMs / 1000 / 30))
}

const BACKUP_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'

export function generateBackupCodes(count = 8): string[] {
  return Array.from({ length: count }, () => {
    const raw = randomBytes(8)
    const chars = [...raw].map((b) => BACKUP_ALPHABET[b % BACKUP_ALPHABET.length]).join('')
    return `${chars.slice(0, 4)}-${chars.slice(4, 8)}`
  })
}

export function hashBackupCode(code: string): string {
  const normalized = code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '')
  return createHash('sha256').update(`backup:${normalized}`, 'utf8').digest('hex')
}
