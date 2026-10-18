/**
 * Nettoie les customerName (suffixe « - » / tirets orphelins).
 * Usage: cd backend && npx ts-node --compiler-options '{"module":"CommonJS"}' scripts/backfill-customer-names.ts
 */
import { PrismaClient } from '@prisma/client'

import { cleanCustomerName } from '../src/apps/core/normalized-order'

async function main() {
  const prisma = new PrismaClient()
  // Scan large : on filtre en mémoire pour couvrir « dali - », « dali- », tirets unicode
  const rows = await prisma.order.findMany({
    select: { id: true, customerName: true },
  })

  let updated = 0
  let scanned = 0
  for (const row of rows) {
    scanned += 1
    const next = cleanCustomerName(row.customerName)
    if (!next || next === row.customerName) continue
    await prisma.order.update({
      where: { id: row.id },
      data: { customerName: next },
    })
    updated += 1
    if (updated <= 20) {
      console.log(`  « ${row.customerName} » → « ${next} »`)
    }
  }

  console.log(`Backfill customer names: ${updated}/${scanned} mises à jour`)
  await prisma.$disconnect()
}

main().catch(async (err) => {
  console.error(err)
  process.exit(1)
})
