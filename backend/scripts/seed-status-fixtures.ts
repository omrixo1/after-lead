/**
 * Fixtures AUDIT pour gap-verify / QA : une commande par statut critique
 * (AWAITING_STOCK, READY_TO_SHIP, DELIVERED, …) afin d’éviter les soft-skips.
 *
 *   DATABASE_URL=… DIRECT_URL=… PRISMA_USE_DIRECT_URL=1 \
 *   npx ts-node --compiler-options '{"module":"CommonJS"}' scripts/seed-status-fixtures.ts
 */
import { OrderStatus, PrismaClient } from '@prisma/client'

import { assertTestDatabase } from './lib/assert-test-db'

assertTestDatabase(process.env.DATABASE_URL, { label: 'seed-status-fixtures' })

const prisma = new PrismaClient()
const TAG = 'AUDIT-STATUS'

const STATUSES: OrderStatus[] = [
  OrderStatus.PENDING,
  OrderStatus.CONFIRMED,
  OrderStatus.AWAITING_STOCK,
  OrderStatus.PACKING,
  OrderStatus.READY_TO_SHIP,
  OrderStatus.SHIPPED,
  OrderStatus.DELIVERED,
  OrderStatus.CANCELLED,
]

async function main() {

  const tenant =
    (await prisma.tenant.findFirst({ orderBy: { createdAt: 'asc' } })) ??
    (await prisma.tenant.create({
      data: { name: 'Test Fixtures', slug: `test-fixtures-${Date.now()}` },
    }))

  let created = 0
  let kept = 0
  for (const status of STATUSES) {
    const externalId = `${TAG}-${status}`
    const existing = await prisma.order.findFirst({
      where: { tenantId: tenant.id, externalId },
      select: { id: true, status: true },
    })
    if (existing) {
      if (existing.status !== status) {
        await prisma.order.update({
          where: { id: existing.id },
          data: { status },
        })
      }
      kept += 1
      continue
    }
    await prisma.order.create({
      data: {
        tenantId: tenant.id,
        source: 'manual',
        externalId,
        externalNumber: `#${TAG}-${status}`,
        status,
        currency: 'TND',
        total: 50,
        shippingFee: 7,
        isCod: true,
        customerName: `${TAG} ${status}`,
        customerPhone: `+2169${String(80000000 + STATUSES.indexOf(status)).padStart(8, '0')}`,
        shippingCity: 'Tunis',
        shippingAddress: '1 rue fixture',
        shippingGov: 'Tunis',
        lines: [
          {
            title: 'Fixture',
            quantity: 1,
            unitPrice: 43,
            mappingStatus: 'CUSTOM',
            lineType: 'CUSTOM',
          },
        ],
        confirmedAt:
          status === OrderStatus.AWAITING_STOCK ||
          status === OrderStatus.CONFIRMED ||
          status === OrderStatus.PACKING ||
          status === OrderStatus.READY_TO_SHIP ||
          status === OrderStatus.SHIPPED ||
          status === OrderStatus.DELIVERED
            ? new Date()
            : null,
      },
    })
    created += 1
  }

  console.log(
    JSON.stringify(
      {
        tenantId: tenant.id,
        tenantSlug: tenant.slug,
        created,
        kept,
        statuses: STATUSES,
      },
      null,
      2,
    ),
  )
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(() => prisma.$disconnect())
