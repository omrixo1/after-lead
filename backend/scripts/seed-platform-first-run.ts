/**
 * Idempotent platform first-run seeds for an empty production DB.
 * Tenant-scoped defaults (order stages, warehouses, stock rules, …) are created
 * when a merchant tenant is provisioned from the admin dashboard — not here.
 *
 * Usage: npm run seed:platform-first-run
 */
import { PrismaClient } from '@prisma/client'
import * as dotenv from 'dotenv'
import * as path from 'path'

dotenv.config({ path: path.join(__dirname, '../.env') })

const prisma = new PrismaClient()
const AI_SINGLETON_ID = 'default'

async function main() {
  const seeded: string[] = []
  const skipped: string[] = []

  const ai = await prisma.aiPlatformSettings.upsert({
    where: { id: AI_SINGLETON_ID },
    create: {
      id: AI_SINGLETON_ID,
      enabled: true,
      featureAssistant: true,
      featureBuilder: false,
      featureInsights: false,
    },
    update: {},
  })
  seeded.push(`AiPlatformSettings id=${ai.id} (assistant on)`)

  const carrierRegions = await prisma.carrierRegion.count()
  if (carrierRegions === 0) {
    skipped.push(
      'CarrierRegion — empty; sync from Intigo/Shipper when a carrier account is connected (no static seed)',
    )
  } else {
    skipped.push(`CarrierRegion — already ${carrierRegions} rows (left untouched)`)
  }

  skipped.push(
    'TN governorates — code catalogue (TN_GOVERNORATES), not a DB table',
  )
  skipped.push(
    'Order stages / inventory settings / stock rules / warehouses — seeded per tenant on create (seedTenantDefaults)',
  )
  skipped.push('Merchant tenants — create from admin dashboard only')

  console.log('Platform first-run seed OK')
  console.log('Seeded:')
  for (const line of seeded) console.log(`  + ${line}`)
  console.log('Skipped (not platform-global or N/A on empty DB):')
  for (const line of skipped) console.log(`  · ${line}`)
}

main()
  .then(async () => prisma.$disconnect())
  .catch(async (error: unknown) => {
    console.error(error instanceof Error ? error.message : error)
    await prisma.$disconnect()
    process.exit(1)
  })
