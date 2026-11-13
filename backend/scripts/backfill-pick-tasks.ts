/**
 * PACKING orders (WMS tenants) without a pick task: report, then create the missing tasks.
 *
 * Report (read-only, default):
 *   cd backend && npm run backfill:pick-tasks
 *   TENANT_ID=... npm run backfill:pick-tasks
 * Apply (writes pick tasks / waves — prod only after an explicit OK on the report):
 *   APPLY=1 TENANT_ID=... npm run backfill:pick-tasks
 */
import { NestFactory } from '@nestjs/core'
import { PrismaClient } from '@prisma/client'

import { findPackingWithoutPickTask } from '../src/inventory/wms-pick-backfill'

async function report(tenantId: string | null) {
  const prisma = new PrismaClient()
  try {
    const missing = await findPackingWithoutPickTask(prisma, tenantId)
    const tenants = await prisma.tenant.findMany({
      where: { id: { in: [...new Set(missing.map((o) => o.tenantId))] } },
      select: { id: true, name: true },
    })
    const names = new Map(tenants.map((t) => [t.id, t.name]))
    console.log(
      JSON.stringify(
        {
          mode: 'report (read-only)',
          tenantId,
          missing: missing.length,
          orders: missing.map((o) => ({
            tenant: names.get(o.tenantId) ?? o.tenantId,
            order: o.externalNumber ?? o.id,
            orderId: o.id,
            warehouseId: o.warehouseId,
            packingSince: o.updatedAt.toISOString(),
          })),
        },
        null,
        2,
      ),
    )
  } finally {
    await prisma.$disconnect()
  }
}

async function apply(tenantId: string | null) {
  const { AppModule } = await import('../src/app.module')
  const { WmsPickService } = await import('../src/inventory/wms-pick.service')
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn', 'log'] })
  try {
    const out = await app.get(WmsPickService).backfillPickTasks(tenantId)
    console.log(JSON.stringify({ mode: 'apply', tenantId, tenants: out }, null, 2))
  } finally {
    await app.close()
  }
}

async function main() {
  const tenantId = process.env.TENANT_ID?.trim() || null
  if (process.env.APPLY === '1') await apply(tenantId)
  else await report(tenantId)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
