import {
  BadRequestException,
  Injectable,
  Logger,
  OnModuleInit,
  UnauthorizedException,
} from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { randomBytes } from 'crypto'
import type { Prisma } from '@prisma/client'

import { PrismaService } from '../prisma/prisma.service'

import {
  createDeveloperApiToken,
  decryptDeveloperApiSecret,
  encryptDeveloperApiSecret,
  maskDeveloperApiSecret,
  resolveDeveloperApiEncryptionKey,
} from './developer-api-crypto.util'
import {
  MAX_DEVELOPER_API_CREDENTIALS,
  type DeveloperApiCredentialCreated,
  type DeveloperApiCredentialPublic,
  type VerifiedDeveloperApiCredential,
} from './developer-api.types'

const DEFAULT_SCOPES = ['ORDERS', 'PRODUCTS'] as const

@Injectable()
export class DeveloperApiCredentialService implements OnModuleInit {
  private readonly logger = new Logger(DeveloperApiCredentialService.name)
  private encryptionKey!: Buffer

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  onModuleInit(): void {
    this.encryptionKey = resolveDeveloperApiEncryptionKey(
      this.config.get<string>('DEVELOPER_API_ENCRYPTION_KEY'),
      this.config.get<string>('NODE_ENV'),
    )
    if (!this.config.get<string>('DEVELOPER_API_ENCRYPTION_KEY')?.trim()) {
      this.logger.warn(
        'DEVELOPER_API_ENCRYPTION_KEY absent — cle de dev utilisee. En production : openssl rand -hex 32',
      )
    }
    void this.migrateLegacyJsonCredentials()
  }

  private toPublic(row: {
    id: string
    name: string
    apiKey: string
    signingSecretEnc: string
    createdAt: Date
    lastUsedAt: Date | null
  }): DeveloperApiCredentialPublic {
    let preview = ''
    try {
      const secret = decryptDeveloperApiSecret(row.signingSecretEnc, this.encryptionKey)
      preview = maskDeveloperApiSecret(secret)
    } catch {
      preview = '••••'
    }
    return {
      id: row.id,
      name: row.name,
      apiKey: row.apiKey,
      secretKeyPreview: preview,
      createdAt: row.createdAt.getTime(),
      lastUsedAt: row.lastUsedAt?.getTime() ?? null,
    }
  }

  private async migrateLegacyJsonCredentials(): Promise<void> {
    const rows = await this.prisma.appSettings.findMany({
      select: { tenantId: true, developerApiCredentials: true },
    })
    for (const row of rows) {
      const legacy = this.readLegacyJson(row.developerApiCredentials)
      if (legacy.length === 0) continue
      const existingCount = await this.prisma.developerApiCredential.count({
        where: { tenantId: row.tenantId },
      })
      if (existingCount > 0) {
        await this.prisma.appSettings.update({
          where: { tenantId: row.tenantId },
          data: { developerApiCredentials: [] as unknown as Prisma.InputJsonValue },
        })
        continue
      }
      for (const cred of legacy.slice(0, MAX_DEVELOPER_API_CREDENTIALS)) {
        await this.prisma.developerApiCredential.create({
          data: {
            id: cred.id,
            tenantId: row.tenantId,
            name: cred.name ?? 'Cle migree',
            apiKey: cred.apiKey,
            signingSecretEnc: encryptDeveloperApiSecret(cred.secretKey, this.encryptionKey),
            scopes: [...DEFAULT_SCOPES] as unknown as Prisma.InputJsonValue,
            allowedIps: [] as unknown as Prisma.InputJsonValue,
            createdAt: new Date(cred.createdAt),
          },
        })
      }
      await this.prisma.appSettings.update({
        where: { tenantId: row.tenantId },
        data: { developerApiCredentials: [] as unknown as Prisma.InputJsonValue },
      })
      this.logger.log(
        `[developer-api] Migrated ${Math.min(legacy.length, MAX_DEVELOPER_API_CREDENTIALS)} legacy credential(s) for tenant ${row.tenantId}`,
      )
    }
  }

  private readLegacyJson(raw: unknown): Array<{
    id: string
    name: string | null
    apiKey: string
    secretKey: string
    createdAt: number
  }> {
    if (!Array.isArray(raw)) return []
    const out: Array<{
      id: string
      name: string | null
      apiKey: string
      secretKey: string
      createdAt: number
    }> = []
    for (const item of raw) {
      if (!item || typeof item !== 'object') continue
      const rec = item as Record<string, unknown>
      const id = typeof rec.id === 'string' ? rec.id.trim() : ''
      const name =
        typeof rec.name === 'string' && rec.name.trim() ? rec.name.trim().slice(0, 64) : null
      const apiKey = typeof rec.apiKey === 'string' ? rec.apiKey.trim() : ''
      const secretKey = typeof rec.secretKey === 'string' ? rec.secretKey.trim() : ''
      const createdAt = typeof rec.createdAt === 'number' ? rec.createdAt : Date.now()
      if (!id || !apiKey || !secretKey) continue
      out.push({ id, name, apiKey, secretKey, createdAt })
    }
    return out
  }

  async listForTenant(tenantId: string): Promise<DeveloperApiCredentialPublic[]> {
    const rows = await this.prisma.developerApiCredential.findMany({
      where: { tenantId: tenantId.trim() },
      orderBy: { createdAt: 'desc' },
    })
    return rows.map((row) => this.toPublic(row))
  }

  async createForTenant(params: {
    tenantId: string
    name: string
  }): Promise<{ credentials: DeveloperApiCredentialPublic[]; created: DeveloperApiCredentialCreated }> {
    const tid = params.tenantId.trim()
    const label = params.name.trim().slice(0, 64)
    if (!label) throw new BadRequestException('Le nom de la clé est requis.')

    const count = await this.prisma.developerApiCredential.count({ where: { tenantId: tid } })
    if (count >= MAX_DEVELOPER_API_CREDENTIALS) {
      throw new BadRequestException(`Maximum ${MAX_DEVELOPER_API_CREDENTIALS} cles atteint.`)
    }

    const apiKey = createDeveloperApiToken('erp')
    const secretKey = createDeveloperApiToken('secret')
    const id = `cred_${randomBytes(8).toString('hex')}`

    const row = await this.prisma.developerApiCredential.create({
      data: {
        id,
        tenantId: tid,
        name: label,
        apiKey,
        signingSecretEnc: encryptDeveloperApiSecret(secretKey, this.encryptionKey),
        scopes: [...DEFAULT_SCOPES] as unknown as Prisma.InputJsonValue,
        allowedIps: [] as unknown as Prisma.InputJsonValue,
      },
    })

    const created: DeveloperApiCredentialCreated = {
      ...this.toPublic(row),
      secretKey,
    }
    const credentials = await this.listForTenant(tid)
    return { credentials, created }
  }

  async deleteForTenant(tenantId: string, id: string): Promise<DeveloperApiCredentialPublic[]> {
    const tid = tenantId.trim()
    const existing = await this.prisma.developerApiCredential.findFirst({
      where: { id: id.trim(), tenantId: tid },
    })
    if (!existing) throw new BadRequestException('Cle introuvable.')
    await this.prisma.developerApiCredential.delete({ where: { id: existing.id } })
    return this.listForTenant(tid)
  }

  async verifyRequest(params: { apiKey: string }): Promise<VerifiedDeveloperApiCredential> {
    const key = params.apiKey.trim()
    if (!key) throw new UnauthorizedException('Missing developer API key')

    const row = await this.prisma.developerApiCredential.findUnique({
      where: { apiKey: key },
    })
    if (!row) throw new UnauthorizedException('Invalid developer API credentials')

    let signingSecret: string
    try {
      signingSecret = decryptDeveloperApiSecret(row.signingSecretEnc, this.encryptionKey)
    } catch {
      throw new UnauthorizedException('Invalid developer API credentials')
    }

    await this.prisma.developerApiCredential.update({
      where: { id: row.id },
      data: { lastUsedAt: new Date() },
    })

    return {
      id: row.id,
      tenantId: row.tenantId,
      name: row.name,
      apiKey: row.apiKey,
      signingSecret,
    }
  }
}
