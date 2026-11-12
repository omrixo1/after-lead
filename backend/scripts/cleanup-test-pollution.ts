/**
 * Inventaire + nettoyage des données Jest / e2e accidentellement écrites
 * sur une DB distante (ex. Supabase).
 *
 * DRY-RUN par défaut. Pour appliquer :
 *   CONFIRM_CLEANUP_TEST_POLLUTION=YES npm run db:cleanup-test-pollution -- --execute
 *
 * Ne touche JAMAIS les comptes protégés ni leurs tenants.
 */
import { config as loadDotenv } from 'dotenv'
import { resolve } from 'path'
import * as readline from 'readline'

loadDotenv({ path: resolve(__dirname, '../.env') })

import { PrismaClient } from '@prisma/client'

import { databaseSchema, describeDatabaseMode, parseDatabaseUrl } from '../src/prisma/db-url'
import { assertTestDatabase } from './lib/assert-test-db'

const PROTECTED_EMAILS = [
  'omrixo@erp.com',
  'omri@erp.com',
  'omrixo.dali97@gmail.com',
  'walid@erp.com',
  'test@afterlead.io',
  'test@gmail.com',
].map((e) => e.toLowerCase())

const PROTECTED = new Set(PROTECTED_EMAILS)

function argFlag(name: string): boolean {
  return process.argv.includes(name)
}

async function promptYes(question: string): Promise<boolean> {
  if (process.env.CONFIRM_CLEANUP_TEST_POLLUTION === 'YES') return true
  const rl = readline.createInterface({ input: process.stdin, output: process.stderr })
  const answer = await new Promise<string>((resolve) => {
    rl.question(question, (a) => {
      rl.close()
      resolve(a)
    })
  })
  return /^y(es)?$/i.test(answer.trim())
}

async function main() {
  const execute = argFlag('--execute')
  // Session pooler (5432) peut saturer (EMAXCONNSESSION) → forcer l’URL transactionnelle.
  if (process.env.CLEANUP_USE_TX_POOLER === '1') {
    delete process.env.DIRECT_URL
  }
  const url =
    process.env.CLEANUP_USE_TX_POOLER === '1'
      ? process.env.DATABASE_URL
      : process.env.DIRECT_URL || process.env.DATABASE_URL
  if (!url) throw new Error('DATABASE_URL / DIRECT_URL requis')
  // Prefer direct for deletes (no pgbouncer transaction mode), sauf forçage pooler TX.
  if (process.env.CLEANUP_USE_TX_POOLER !== '1' && process.env.DIRECT_URL) {
    process.env.DATABASE_URL = process.env.DIRECT_URL
  } else {
    process.env.DATABASE_URL = url
  }

  const info = describeDatabaseMode(url)
  const parsed = parseDatabaseUrl(url)
  console.log('─'.repeat(60))
  console.log(`Cible DB : host=${parsed.host} port=${parsed.port} database=${parsed.database} mode=${info.mode}`)
  console.log(`Mode     : ${execute ? 'EXECUTE (suppressions)' : 'DRY-RUN (aucune écriture)'}`)
  console.log('Protégés :', PROTECTED_EMAILS.join(', '))
  console.log('─'.repeat(60))

  console.log(`Schema   : ${databaseSchema(url)}`)
  // Deletes only ever run on the test schema; on `public` this script is a read-only report.
  if (execute) assertTestDatabase(url, { label: 'cleanup-test-pollution --execute' })

  const prisma = new PrismaClient()

  try {
    const testUsers = (
      await prisma.user.findMany({
        where: {
          OR: [
            { email: { endsWith: '@example.com' } },
            { email: { endsWith: '@local.test' } },
            { email: { endsWith: '@wms-demo.test' } },
            { email: { startsWith: 'e2e.' } },
            { email: { startsWith: 'cq.' } },
            { email: { startsWith: 'creq.' } },
            { email: { startsWith: 'jwt.' } },
            { email: { startsWith: 'orders.' } },
            { email: { startsWith: 'channels.' } },
            { email: { startsWith: 'stock.rules.' } },
            { email: { startsWith: 'manual.sys.' } },
          ],
        },
        select: { id: true, email: true, tenantId: true, fullName: true, createdAt: true },
        orderBy: { createdAt: 'asc' },
      })
    ).filter((u) => !PROTECTED.has(u.email.toLowerCase()))

    const protectedUsers = await prisma.user.findMany({
      where: { email: { in: PROTECTED_EMAILS } },
      select: { tenantId: true, email: true },
    })
    const protectedTenantIds = new Set(
      protectedUsers.map((u) => u.tenantId).filter((id): id is string => Boolean(id)),
    )

    const slugTenants = await prisma.tenant.findMany({
      where: {
        OR: [
          { slug: { startsWith: 'cq-' } },
          { slug: { startsWith: 'e2e-' } },
          { slug: { startsWith: 'cq-other-' } },
          { name: { startsWith: 'CQ ' } },
          { name: { startsWith: 'CQ Other' } },
          { slug: { startsWith: 'test-fixtures-' } },
        ],
      },
      select: { id: true, slug: true, name: true },
    })

    const tenantIdsFromUsers = testUsers.map((u) => u.tenantId).filter((id): id is string => Boolean(id))
    const candidateTenantIds = [
      ...new Set([...tenantIdsFromUsers, ...slugTenants.map((t) => t.id)]),
    ].filter((id) => !protectedTenantIds.has(id))

    const userIds = testUsers.map((u) => u.id)

    const counts: Record<string, number> = {
      'User (test emails)': testUsers.length,
      Tenant: await prisma.tenant.count({ where: { id: { in: candidateTenantIds } } }),
      Membership: await prisma.membership.count({
        where: {
          OR: [{ tenantId: { in: candidateTenantIds } }, { userId: { in: userIds } }],
        },
      }),
      Order: await prisma.order.count({ where: { tenantId: { in: candidateTenantIds } } }),
      Product: await prisma.product.count({ where: { tenantId: { in: candidateTenantIds } } }),
      SalesChannel: await prisma.salesChannel.count({
        where: { tenantId: { in: candidateTenantIds } },
      }),
      Boutique: await prisma.boutique.count({ where: { tenantId: { in: candidateTenantIds } } }),
      Warehouse: await prisma.warehouse.count({ where: { tenantId: { in: candidateTenantIds } } }),
      WorkTeam: await prisma.workTeam.count({ where: { tenantId: { in: candidateTenantIds } } }),
      AppConnection: await prisma.appConnection.count({
        where: { tenantId: { in: candidateTenantIds } },
      }),
      ConnectionRequest: await prisma.connectionRequest.count({
        where: { tenantId: { in: candidateTenantIds } },
      }),
      ShipmentLot: await prisma.shipmentLot.count({
        where: { tenantId: { in: candidateTenantIds } },
      }),
      InventoryMovement: await prisma.inventoryMovement.count({
        where: { tenantId: { in: candidateTenantIds } },
      }),
      AuditLog: await prisma.auditLog.count({
        where: {
          OR: [
            { tenantId: { in: candidateTenantIds } },
            { actorUserId: { in: userIds } },
            { userId: { in: userIds } },
          ],
        },
      }),
      AuthSession: await prisma.authSession.count({ where: { userId: { in: userIds } } }),
      LoginHistory: await prisma.loginHistory.count({
        where: {
          OR: [{ userId: { in: userIds } }, { email: { endsWith: '@example.com' } }],
        },
      }),
      TenantInvitation: await prisma.tenantInvitation.count({
        where: { tenantId: { in: candidateTenantIds } },
      }),
    }

    console.log('\nComptes par table (candidats suppression) :')
    for (const [k, v] of Object.entries(counts)) {
      console.log(`  ${k.padEnd(24)} ${v}`)
    }

    console.log('\nUtilisateurs test :')
    for (const u of testUsers) {
      console.log(`  - ${u.email}  tenant=${u.tenantId ?? '∅'}  ${u.fullName ?? ''}  ${u.createdAt.toISOString()}`)
    }

    console.log('\nTenants candidats :')
    const tenants = await prisma.tenant.findMany({
      where: { id: { in: candidateTenantIds } },
      select: { id: true, slug: true, name: true },
    })
    for (const t of tenants) {
      console.log(`  - ${t.slug}  (${t.name})  id=${t.id}`)
    }

    if (!execute) {
      console.log('\nDRY-RUN terminé. Pour supprimer :')
      console.log(
        '  CONFIRM_CLEANUP_TEST_POLLUTION=YES npm run db:cleanup-test-pollution -- --execute',
      )
      return
    }

    const ok = await promptYes(
      `\nConfirmer la SUPPRESSION sur ${parsed.host}/${parsed.database} ? (yes/no) `,
    )
    if (!ok) {
      console.log('Annulé.')
      return
    }

    // 1) Tenants (cascade commandes, stock via warehouses, canaux, …)
    if (candidateTenantIds.length) {
      const delT = await prisma.tenant.deleteMany({ where: { id: { in: candidateTenantIds } } })
      console.log(`Tenants supprimés : ${delT.count}`)
    }

    // 2) Users restants (@example.com orphelins Bulk/Conc, etc.)
    if (userIds.length) {
      await prisma.authSession.deleteMany({ where: { userId: { in: userIds } } })
      await prisma.loginHistory.deleteMany({
        where: {
          OR: [{ userId: { in: userIds } }, { email: { endsWith: '@example.com' } }],
        },
      })
      // Nullify audit actors then delete users
      await prisma.auditLog.updateMany({
        where: { actorUserId: { in: userIds } },
        data: { actorUserId: null },
      })
      const delU = await prisma.user.deleteMany({
        where: {
          id: { in: userIds },
          email: { notIn: PROTECTED_EMAILS },
        },
      })
      console.log(`Users supprimés : ${delU.count}`)
    }

    // Vérif post
    const left = await prisma.user.count({
      where: { email: { endsWith: '@example.com' } },
    })
    console.log(`\nReste @example.com : ${left} (attendu 0)`)
    console.log('Cleanup terminé.')
  } finally {
    await prisma.$disconnect()
  }
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
