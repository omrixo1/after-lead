/**
 * Seed ~5 000 commandes PACKING sur le tenant wms-demo (local DB only).
 * Usage: npm run seed:wave-volume -w erp-backend
 */
import { PrismaClient, OrderStatus, StockSourceMode } from '@prisma/client'

import { assertLocalDatabaseHost } from './lib/assert-test-db'

assertLocalDatabaseHost('seed-wave-volume')

const SLUG = 'wms-demo'
const TARGET = 5000

async function main() {
  const prisma = new PrismaClient()
  const tenant = await prisma.tenant.findFirst({ where: { slug: SLUG } })
  if (!tenant) throw new Error(`Tenant ${SLUG} missing — run seed:wms-demo first`)

  await prisma.tenantInventorySettings.upsert({
    where: { tenantId: tenant.id },
    create: {
      tenantId: tenant.id,
      wmsEnabled: true,
      wmsWavePicking: true,
      stockSourceMode: StockSourceMode.AFTER_LEAD,
    },
    update: { wmsEnabled: true, wmsWavePicking: true },
  })

  const warehouse = await prisma.warehouse.findFirst({
    where: { tenantId: tenant.id, archivedAt: null },
    orderBy: { createdAt: 'asc' },
  })
  if (!warehouse) throw new Error('No warehouse on wms-demo')

  const variants = await prisma.variant.findMany({
    where: { product: { tenantId: tenant.id } },
    take: 40,
    select: { id: true },
  })
  if (variants.length < 3) throw new Error('Need ≥3 variants on wms-demo')

  const existing = await prisma.order.count({
    where: { tenantId: tenant.id, status: OrderStatus.PACKING, externalNumber: { startsWith: 'WAVE-SEED-' } },
  })
  const need = Math.max(0, TARGET - existing)
  console.log(`wms-demo PACKING wave-seed: have ${existing}, creating ${need}`)

  const batchSize = 200
  for (let offset = 0; offset < need; offset += batchSize) {
    const n = Math.min(batchSize, need - offset)
    const rows = Array.from({ length: n }, (_, i) => {
      const idx = existing + offset + i
      const v = variants[idx % variants.length]!
      const v2 = variants[(idx + 1) % variants.length]!
      const mode = idx % 10
      const lines =
        mode < 6
          ? [{ variantId: v.id, quantity: 1, title: 'Mono' }]
          : mode < 8
            ? [
                { variantId: v.id, quantity: 1, title: 'A' },
                { variantId: v2.id, quantity: 1, title: 'B' },
              ]
            : [{ variantId: v.id, quantity: 2, title: 'MultiQty' }]
      return {
        tenantId: tenant.id,
        warehouseId: warehouse.id,
        source: 'manual',
        status: OrderStatus.PACKING,
        externalNumber: `WAVE-SEED-${String(idx).padStart(5, '0')}`,
        customerName: `Seed ${idx}`,
        customerPhone: '20000000',
        shippingGov: 'Tunis',
        shippingCity: 'Tunis',
        shippingAddress: '1 rue seed',
        lines,
        confirmedAt: new Date(Date.now() - idx * 1000),
        total: 10,
        shippingFee: 7,
        currency: 'TND',
      }
    })
    await prisma.order.createMany({ data: rows as never, skipDuplicates: true })
    process.stdout.write('.')
  }
  console.log('\nDone.')
  await prisma.$disconnect()
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
