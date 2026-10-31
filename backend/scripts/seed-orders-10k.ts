/**
 * Seed ~10k COD orders for the first (or SEED_TENANT_ID) tenant — perf p95.
 * Usage: npm run db:seed-10k  (force afterlead_test via .env.test)
 */
import { OrderStatus, PrismaClient } from '@prisma/client'

import { assertTestDatabase } from './lib/assert-test-db'

assertTestDatabase(process.env.DATABASE_URL, { label: 'seed-orders-10k' })

const prisma = new PrismaClient()
const TARGET = Number(process.env.SEED_ORDERS_COUNT || 10_000)
const BATCH = 200

async function main() {
  const tenantId =
    process.env.SEED_TENANT_ID ||
    (
      await prisma.tenant.findFirst({
        orderBy: { createdAt: 'asc' },
        select: { id: true },
      })
    )?.id
  if (!tenantId) throw new Error('Aucun tenant — lancez prisma db seed d’abord')

  const existing = await prisma.order.count({ where: { tenantId, source: 'perf-seed' } })
  const need = Math.max(0, TARGET - existing)
  console.log(`tenant=${tenantId} existing_perf=${existing} need=${need}`)

  const statuses = [
    OrderStatus.PENDING,
    OrderStatus.CONFIRMED,
    OrderStatus.POSTPONED,
    OrderStatus.SHIPPED,
    OrderStatus.CANCELLED,
  ]

  for (let i = 0; i < need; i += BATCH) {
    const n = Math.min(BATCH, need - i)
    const data = Array.from({ length: n }, (_, j) => {
      const k = existing + i + j
      return {
        tenantId,
        source: 'perf-seed',
        externalId: `perf-${k}`,
        externalNumber: `#P${k}`,
        status: statuses[k % statuses.length],
        currency: 'TND',
        total: 40 + (k % 80),
        shippingFee: 7,
        isCod: true,
        customerName: `Client ${k}`,
        customerPhone: `+2169${String(10000000 + (k % 90000000)).padStart(8, '0')}`,
        shippingCity: k % 2 ? 'Tunis' : 'Sfax',
        shippingAddress: `${k} rue Perf`,
        shippingGov: k % 2 ? 'Tunis' : 'Sfax',
        lines: [{ title: 'Produit perf', quantity: 1, unitPrice: 40 + (k % 80) }],
        createdAt: new Date(Date.now() - (k % 90) * 86400000),
      }
    })
    await prisma.order.createMany({ data, skipDuplicates: true })
    if ((i / BATCH) % 10 === 0) console.log(`… ${Math.min(i + n, need)}/${need}`)
  }

  const total = await prisma.order.count({ where: { tenantId } })
  console.log(`Done. tenant orders total=${total}`)
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(() => prisma.$disconnect())
