/**
 * Répare PACKING / READY_TO_SHIP sans bordereau et/ou sans réservation.
 *
 * Usage:
 *   cd backend && npx ts-node --compiler-options '{"module":"CommonJS"}' scripts/repair-orphan-fulfillment.ts
 *   TENANT_ID=... DRY_RUN=1 npx ts-node ...
 */
import { NestFactory } from '@nestjs/core'

import { AppModule } from '../src/app.module'
import { ShipmentService } from '../src/shipping/shipment.service'

async function main() {
  const dryRun = process.env.DRY_RUN === '1' || process.env.DRY_RUN === 'true'
  const tenantId = process.env.TENANT_ID?.trim() || null

  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn', 'log'],
  })
  try {
    const shipments = app.get(ShipmentService)
    const report = await shipments.repairOrphanFulfillmentOrders(tenantId, {
      actorUserId: 'repair-script',
      dryRun,
    })

    console.log(
      JSON.stringify(
        {
          dryRun,
          tenantId,
          scanned: report.scanned,
          fixed: report.fixed,
          awaitingStock: report.awaitingStock,
          skipped: report.skipped,
          failed: report.failed,
          rows: report.rows,
        },
        null,
        2,
      ),
    )
  } finally {
    await app.close()
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
