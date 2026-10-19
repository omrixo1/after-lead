/**
 * Backfill: chiffre OrderScanToken.rawToken encore en clair.
 * Usage:
 *   npm run encrypt:scan-tokens -- --dry-run
 *   npm run encrypt:scan-tokens
 */
import { ConfigService } from '@nestjs/config'
import { NestFactory } from '@nestjs/core'

import { AppModule } from '../src/app.module'
import { CredentialsCryptoService } from '../src/apps/core/credentials-crypto'
import { PrismaService } from '../src/prisma/prisma.service'
import { ScanTokenService } from '../src/scan/scan-token.service'

async function main() {
  const dryRun = process.argv.includes('--dry-run')
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn', 'log'],
  })
  try {
    const prisma = app.get(PrismaService)
    const crypto = app.get(CredentialsCryptoService)
    const tokens = new ScanTokenService(prisma, app.get(ConfigService), crypto)

    const rows = await prisma.orderScanToken.findMany({
      where: { rawToken: { not: null } },
      select: { id: true, rawToken: true },
    })
    let wouldEncrypt = 0
    let skipped = 0
    let errors = 0
    for (const row of rows) {
      if (!row.rawToken) {
        skipped += 1
        continue
      }
      if (crypto.isEncrypted(row.rawToken)) {
        skipped += 1
        continue
      }
      try {
        // Validate we can seal (and round-trip in dry-run).
        const sealed = crypto.encryptUtf8(row.rawToken)
        const roundTrip = crypto.decryptUtf8(sealed)
        if (roundTrip !== row.rawToken) throw new Error('round-trip mismatch')
        wouldEncrypt += 1
      } catch (e) {
        errors += 1
        console.error(`error id=${row.id}:`, e instanceof Error ? e.message : e)
      }
    }

    if (dryRun) {
      console.log(
        `DRY-RUN OrderScanToken rawToken: scanned=${rows.length} wouldEncrypt=${wouldEncrypt} skipped=${skipped} errors=${errors}`,
      )
      return
    }

    const result = await tokens.encryptExistingRawTokens()
    const afterSkipped = result.scanned - result.encrypted
    console.log(
      `APPLIED OrderScanToken rawToken: scanned=${result.scanned} encrypted=${result.encrypted} skipped=${afterSkipped} errors=${errors}`,
    )
  } finally {
    await app.close()
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
