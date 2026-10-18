/**
 * Backfill: chiffre OrderScanToken.rawToken encore en clair.
 * Usage: cd backend && npx ts-node --compiler-options '{"module":"CommonJS"}' scripts/encrypt-order-scan-tokens.ts
 */
import { ConfigService } from '@nestjs/config'
import { NestFactory } from '@nestjs/core'

import { AppModule } from '../src/app.module'
import { CredentialsCryptoService } from '../src/apps/core/credentials-crypto'
import { PrismaService } from '../src/prisma/prisma.service'
import { ScanTokenService } from '../src/scan/scan-token.service'

async function main() {
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn', 'log'],
  })
  try {
    const prisma = app.get(PrismaService)
    const crypto = app.get(CredentialsCryptoService)
    const tokens = new ScanTokenService(prisma, app.get(ConfigService), crypto)
    const result = await tokens.encryptExistingRawTokens()
    console.log(
      `OrderScanToken rawToken: scanned=${result.scanned} encrypted=${result.encrypted}`,
    )
  } finally {
    await app.close()
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
