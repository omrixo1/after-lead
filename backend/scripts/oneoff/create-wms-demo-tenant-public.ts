/**
 * ONE-OFF — creates the demo tenant `wms-demo` in schema `public` (live DB) so review servers,
 * manual UI tests and screenshots can follow the demo-tenant-only rule.
 *
 * Additive only: refuses if the tenant or one of its users already exists, so no existing row is
 * ever updated or deleted. Reuses scripts/seed-wms-demo.ts (warehouse, 20 locations, 10 products,
 * FIFO layers, 5 orders, owner + picker users). The password is generated here and written only
 * to backend/.wms-demo.local (gitignored, 0600) — never printed.
 *
 *   npx ts-node --compiler-options '{"module":"CommonJS"}' scripts/oneoff/create-wms-demo-tenant-public.ts
 *       → dry run: read-only checks + plan
 *   CONFIRM_DEMO_TENANT_PUBLIC=YES npx ts-node … (same)   → creates it
 */
import { randomBytes } from 'crypto'
import { existsSync, writeFileSync } from 'fs'
import { resolve } from 'path'

import { config as loadDotenv } from 'dotenv'

loadDotenv({ path: resolve(__dirname, '../../.env') })

import { PrismaClient } from '@prisma/client'

import { databaseRole, databaseSchema, parseDatabaseUrl } from '../../src/prisma/db-url'

const SLUG = 'wms-demo'
const EMAILS = ['owner@wms-demo.test', 'prep@wms-demo.test']
const SECRET_FILE = resolve(__dirname, '../../.wms-demo.local')

function sessionUrl(): string {
  const raw = process.env.DIRECT_URL || process.env.DATABASE_URL
  if (!raw) throw new Error('DIRECT_URL / DATABASE_URL missing in backend/.env')
  const url = new URL(raw)
  url.searchParams.set('connection_limit', '1')
  return url.toString()
}

async function main() {
  const url = sessionUrl()
  const info = parseDatabaseUrl(url)
  const schema = databaseSchema(url)
  console.log(`Target DB: host=${info.host} port=${info.port} schema=${schema} role=${databaseRole(url)}`)
  if (schema !== 'public') throw new Error(`Expected schema public (live data), got "${schema}"`)

  const prisma = new PrismaClient({ datasources: { db: { url } } })
  try {
    const tenant = await prisma.tenant.findUnique({ where: { slug: SLUG }, select: { id: true } })
    const users = await prisma.user.findMany({ where: { email: { in: EMAILS } }, select: { email: true } })
    if (tenant || users.length) {
      throw new Error(
        `Refused: already exists — tenant ${SLUG}: ${tenant ? 'yes' : 'no'}; users: ${users.map((u) => u.email).join(', ') || 'none'}`,
      )
    }
  } finally {
    await prisma.$disconnect()
  }

  console.log(`Plan: tenant "${SLUG}" (WMS Demo), users ${EMAILS.join(' + ')}, 1 warehouse, 20 locations,`)
  console.log('      10 products with FIFO layers, 5 orders (packing / pick / putaway tasks). Nothing else touched.')
  if (process.env.CONFIRM_DEMO_TENANT_PUBLIC !== 'YES') {
    console.log('Dry run only. Re-run with CONFIRM_DEMO_TENANT_PUBLIC=YES to create it.')
    return
  }

  const password = `${randomBytes(18).toString('base64url')}Aa1!`
  writeFileSync(SECRET_FILE, `WMS_DEMO_EMAILS=${EMAILS.join(',')}\nWMS_DEMO_PASSWORD=${password}\n`, { mode: 0o600 })
  if (!existsSync(SECRET_FILE)) throw new Error('Could not write backend/.wms-demo.local')

  process.env.WMS_DEMO_PASSWORD = password
  process.env.DATABASE_URL = url
  process.env.DIRECT_URL = url
  const { seedWmsDemo, disconnectWmsDemo } = await import('../seed-wms-demo')
  try {
    const { tenantId } = await seedWmsDemo()
    console.log(`Created tenant ${SLUG} id=${tenantId}. Credentials: backend/.wms-demo.local`)
  } finally {
    await disconnectWmsDemo()
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e)
  process.exit(1)
})
