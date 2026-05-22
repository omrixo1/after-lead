import { Injectable } from '@nestjs/common'
import type { MetaIntegration } from '@prisma/client'

import { TokenEncryptionService } from '../common/crypto/token-encryption.service'
import { PrismaService } from '../prisma/prisma.service'

@Injectable()
export class MetaTokenService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly encryption: TokenEncryptionService,
  ) {}

  encryptForStorage(plaintext: string): string {
    if (!plaintext) return ''
    return this.encryption.encrypt(plaintext)
  }

  decryptFromStorage(stored: string): string {
    return this.encryption.decrypt(stored)
  }

  decryptIntegration(row: MetaIntegration): string {
    return this.decryptFromStorage(row.accessToken)
  }

  async markTokenExpired(tenantId: string): Promise<void> {
    await this.prisma.metaIntegration.updateMany({
      where: { tenantId },
      data: { status: 'TOKEN_EXPIRED' },
    })
  }
}
