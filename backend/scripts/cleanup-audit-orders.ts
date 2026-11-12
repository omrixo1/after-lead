/**
 * Supprime toutes les commandes AUDIT-* (et dépendances) de tous les tenants.
 *
 *   DATABASE_URL=… DIRECT_URL=… PRISMA_USE_DIRECT_URL=1 \
 *   npx ts-node --compiler-options '{"module":"CommonJS"}' scripts/cleanup-audit-orders.ts
 */
import { PrismaClient } from '@prisma/client'

import { assertTestDatabase } from './lib/assert-test-db'

assertTestDatabase(process.env.DATABASE_URL, { label: 'cleanup-audit-orders' })
assertTestDatabase(process.env.DIRECT_URL, { label: 'cleanup-audit-orders' })

const prisma = new PrismaClient()

async function main() {
  const orders = await prisma.order.findMany({
    where: {
      OR: [
        { customerName: { startsWith: 'AUDIT' } },
        { externalNumber: { startsWith: 'AUDIT' } },
        { externalId: { startsWith: 'AUDIT' } },
      ],
    },
    select: { id: true, tenantId: true, externalNumber: true, customerName: true },
  })
  if (!orders.length) {
    console.log('Aucune commande AUDIT-* à supprimer.')
    return
  }
  const ids = orders.map((o) => o.id)
  console.log(`Suppression de ${ids.length} commande(s) AUDIT-*…`)

  const scanTokens = await prisma.orderScanToken.deleteMany({ where: { orderId: { in: ids } } })
  const manifestItems = await prisma.shippingManifestItem.deleteMany({
    where: { orderId: { in: ids } },
  })
  const locks = await prisma.confirmationLock.deleteMany({ where: { orderId: { in: ids } } })
  const attempts = await prisma.confirmationAttempt.deleteMany({ where: { orderId: { in: ids } } })
  let movements = { count: 0 }
  try {
    movements = await prisma.inventoryMovement.deleteMany({ where: { orderId: { in: ids } } })
  } catch {
    /* schéma sans orderId */
  }
  let cash = { count: 0 }
  try {
    cash = await prisma.courierCashEntry.deleteMany({ where: { orderId: { in: ids } } })
  } catch {
    /* ignore */
  }
  const history = await prisma.orderStatusHistory.deleteMany({ where: { orderId: { in: ids } } })
  const deleted = await prisma.order.deleteMany({ where: { id: { in: ids } } })

  console.log(
    JSON.stringify(
      {
        orders: deleted.count,
        locks: locks.count,
        attempts: attempts.count,
        movements: movements.count,
        statusHistory: history.count,
        scanTokens: scanTokens.count,
        manifestItems: manifestItems.count,
        courierCash: cash.count,
        sample: orders.slice(0, 5).map((o) => o.externalNumber || o.customerName),
        tenants: [...new Set(orders.map((o) => o.tenantId))],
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
