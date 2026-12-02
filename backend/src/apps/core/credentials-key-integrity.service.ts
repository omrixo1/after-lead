import { Injectable, Logger, OnModuleInit } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'

import { PrismaService } from '../../prisma/prisma.service'
import {
  APP_CREDENTIALS_ENCRYPTION_KEY,
  CredentialsCryptoService,
  CredentialsUndecryptableError,
} from './credentials-crypto'

export const APP_CREDENTIALS_KEY_FINGERPRINT = 'APP_CREDENTIALS_KEY_FINGERPRINT'
export const APP_CREDENTIALS_KEY_STRICT = 'APP_CREDENTIALS_KEY_STRICT'

/**
 * Boot guard: refuse / warn when APP_CREDENTIALS_ENCRYPTION_KEY cannot open
 * existing ciphertext (typical local key ≠ prod key while sharing Supabase).
 */
@Injectable()
export class CredentialsKeyIntegrityService implements OnModuleInit {
  private readonly logger = new Logger('CredentialsKey')

  constructor(
    private readonly config: ConfigService,
    private readonly crypto: CredentialsCryptoService,
    private readonly prisma: PrismaService,
  ) {}

  async onModuleInit() {
    const fp = this.crypto.keyFingerprint()
    this.logger.log(`credentials key fingerprint=${fp}`)

    const expected = this.config.get<string>(APP_CREDENTIALS_KEY_FINGERPRINT)?.trim()
    if (expected && expected !== fp) {
      const msg =
        `[crypto] ${APP_CREDENTIALS_KEY_FINGERPRINT}=${expected} does not match running key fingerprint=${fp}. ` +
        `APP_CREDENTIALS_ENCRYPTION_KEY is wrong for this environment — encrypted secrets (Shopify, Intigo, …) will be unreadable.`
      this.failOrWarn(msg)
      return
    }

    // tenant-scope-ignore: boot canary — any encrypted row proves the running key can open prod ciphertext
    const sample = await this.prisma.appConnection.findFirst({
      where: { credentialsEnc: { startsWith: 'enc:gcm1:' } },
      select: { id: true, credentialsEnc: true, provider: true },
      orderBy: { updatedAt: 'desc' },
    })
    if (!sample?.credentialsEnc) return

    try {
      this.crypto.decryptUtf8(sample.credentialsEnc)
    } catch (err) {
      if (!(err instanceof CredentialsUndecryptableError)) throw err
      const msg =
        `[crypto] Cannot decrypt existing AppConnection credentials (provider=${sample.provider}). ` +
        `Local ${APP_CREDENTIALS_ENCRYPTION_KEY} ≠ the key that encrypted prod data (fingerprint=${fp}). ` +
        `Anything you encrypt from this process (e.g. Intigo API key on vea) will NOT decrypt in production. ` +
        `Fix: copy the production key into backend/.env, or set ${APP_CREDENTIALS_KEY_FINGERPRINT}=${fp} only after aligning keys.`
      this.failOrWarn(msg)
    }
  }

  private failOrWarn(msg: string) {
    const strict =
      this.config.get<string>(APP_CREDENTIALS_KEY_STRICT)?.trim() === '1' ||
      process.env.NODE_ENV === 'production'
    if (strict) {
      this.logger.error(msg)
      this.logger.error(`[crypto] Refusing to start (NODE_ENV=production or ${APP_CREDENTIALS_KEY_STRICT}=1).`)
      // eslint-disable-next-line n/no-process-exit
      process.exit(1)
    }
    // Local against Supabase: loud banner, keep serving so UI work can continue.
    // eslint-disable-next-line no-console
    console.error('\n' + '!'.repeat(72) + `\n${msg}\n` + '!'.repeat(72) + '\n')
    this.logger.error(msg)
  }
}
