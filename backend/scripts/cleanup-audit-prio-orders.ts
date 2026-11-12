/**
 * Supprime toutes les commandes AUDIT-PRIO-* (et locks / attempts liés) de tous les tenants.
 * Ne touche pas aux vraies commandes métier.
 *
 *   DATABASE_URL=... DIRECT_URL=... PRISMA_USE_DIRECT_URL=1 \
 *   npx ts-node --compiler-options '{"module":"CommonJS"}' scripts/cleanup-audit-prio-orders.ts
 */
import { PrismaClient } from '@prisma/client'

import { assertTestDatabase } from './lib/assert-test-db'

assertTestDatabase(process.env.DATABASE_URL, { label: 'cleanup-audit-prio-orders' })
assertTestDatabase(process.env.DIRECT_URL, { label: 'cleanup-audit-prio-orders' })

const prisma = new PrismaClient()
const TAG = 'AUDIT-PRIO'

async function main() {
  const orders = await prisma.order.findMany({
    where: {
      OR: [
        { customerName: { startsWith: TAG } },
        { externalNumber: { startsWith: TAG } },
      ],
    },
    select: { id: true, tenantId: true, externalNumber: true },
  })
  if (!orders.length) {
    console.log('Aucune commande AUDIT-PRIO à supprimer.')
    return
  }
  const ids = orders.map((o) => o.id)
  console.log(`Suppression de ${ids.length} commande(s) AUDIT-PRIO…`)

  const locks = await prisma.confirmationLock.deleteMany({ where: { orderId: { in: ids } } })
  const attempts = await prisma.confirmationAttempt.deleteMany({ where: { orderId: { in: ids } } })
  let movements = { count: 0 }
  try {
    movements = await prisma.inventoryMovement.deleteMany({
      where: { orderId: { in: ids } },
    })
  } catch {
    /* table / colonne absente selon schéma */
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
