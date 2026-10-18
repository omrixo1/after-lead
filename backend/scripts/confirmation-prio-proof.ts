/**
 * Preuve A–H sur tenant dédié `audit-prio-test` (jamais Vea / tenants réels).
 *
 * Ranking défaut : A → B → D → E → F → H → C
 * Ranking montant #1 : H → B → E → C → F → A → D
 *
 *   DATABASE_URL=postgresql://afterlead:afterlead@127.0.0.1:5432/afterlead \
 *   DIRECT_URL=… PRISMA_USE_DIRECT_URL=1 \
 *   npx ts-node --compiler-options '{"module":"CommonJS"}' scripts/confirmation-prio-proof.ts
 */
import { PrismaClient, OrderStatus, Prisma } from '@prisma/client'

import {
  computeClaimTier,
  DEFAULT_CONFIRMATION_SETTINGS,
  DEFAULT_PRIORITY_ORDER,
  sortClaimCandidates,
  type PriorityOrderItem,
  type TenantConfirmationSettingsDto,
} from '../src/confirmation/confirmation.types'
import { assertTestDatabase } from './lib/assert-test-db'

const prisma = new PrismaClient()
const TAG = 'AUDIT-PRIO'
const TEST_TENANT_SLUG = 'audit-prio-test'

type Spec = {
  letter: string
  status: OrderStatus
  createdAt: Date
  callbackAt: Date | null
  attemptCount: number
  total: number
  note: string
}

function hoursAgo(h: number, now: Date) {
  return new Date(now.getTime() - h * 3600_000)
}
function minutesAgo(m: number, now: Date) {
  return new Date(now.getTime() - m * 60_000)
}
function hoursAhead(h: number, now: Date) {
  return new Date(now.getTime() + h * 3600_000)
}

function isEligible(o: Spec, now: Date): boolean {
  if (o.status === OrderStatus.PENDING) return !o.callbackAt || o.callbackAt <= now
  if (o.status === OrderStatus.POSTPONED) return Boolean(o.callbackAt && o.callbackAt <= now)
  return false
}

async function ensureTestTenant() {
  return prisma.tenant.upsert({
    where: { slug: TEST_TENANT_SLUG },
    create: { name: 'Audit Prio Test', slug: TEST_TENANT_SLUG },
    update: {},
  })
}

function runScenario(
  label: string,
  eligible: Array<Spec & { id: string }>,
  settings: TenantConfirmationSettingsDto,
  now: Date,
  expected: string[],
) {
  const ordered = sortClaimCandidates(eligible, settings, now)
  const letters = ordered.map((o) => o.letter)
  console.log(`\n=== ${label} ===`)
  ordered.forEach((o, i) => {
    console.log(
      `${i + 1}. ${o.letter}  tier=${computeClaimTier(o, settings, now)}  total=${o.total}  — ${o.note}`,
    )
  })
  console.log('Serving :', letters.join(' → '))
  console.log('Expected:', expected.join(' → '))
  console.log('Match   :', letters.join() === expected.join() ? 'YES' : 'NO')
  return letters.join() === expected.join()
}

async function main() {
  assertTestDatabase()
  const now = new Date()
  const tenant = await ensureTestTenant()

  const old = await prisma.order.findMany({
    where: {
      tenantId: tenant.id,
      OR: [{ customerName: { startsWith: TAG } }, { externalNumber: { startsWith: TAG } }],
    },
    select: { id: true },
  })
  if (old.length) {
    const ids = old.map((o) => o.id)
    await prisma.confirmationLock.deleteMany({ where: { orderId: { in: ids } } })
    await prisma.confirmationAttempt.deleteMany({ where: { orderId: { in: ids } } })
    await prisma.orderStatusHistory.deleteMany({ where: { orderId: { in: ids } } })
    await prisma.order.deleteMany({ where: { id: { in: ids } } })
  }

  const specs: Spec[] = [
    {
      letter: 'A',
      status: OrderStatus.PENDING,
      createdAt: hoursAgo(5, now),
      callbackAt: minutesAgo(90, now),
      attemptCount: 1,
      total: 50,
      note: 'rappel dû 90 min',
    },
    {
      letter: 'B',
      status: OrderStatus.PENDING,
      createdAt: hoursAgo(4, now),
      callbackAt: minutesAgo(30, now),
      attemptCount: 1,
      total: 200,
      note: 'rappel dû 30 min',
    },
    {
      letter: 'C',
      status: OrderStatus.PENDING,
      createdAt: hoursAgo(30, now),
      callbackAt: null,
      attemptCount: 2,
      total: 80,
      note: 'en attente > 24 h',
    },
    {
      letter: 'D',
      status: OrderStatus.PENDING,
      createdAt: minutesAgo(50, now),
      callbackAt: null,
      attemptCount: 0,
      total: 40,
      note: 'nouvelle',
    },
    {
      letter: 'E',
      status: OrderStatus.PENDING,
      createdAt: minutesAgo(40, now),
      callbackAt: null,
      attemptCount: 0,
      total: 90,
      note: 'nouvelle',
    },
    {
      letter: 'F',
      status: OrderStatus.PENDING,
      createdAt: minutesAgo(25, now),
      callbackAt: null,
      attemptCount: 0,
      total: 70,
      note: 'nouvelle',
    },
    {
      letter: 'G',
      status: OrderStatus.PENDING,
      createdAt: hoursAgo(1, now),
      callbackAt: hoursAhead(2, now),
      attemptCount: 0,
      total: 60,
      note: 'rappel futur (exclu)',
    },
    {
      letter: 'H',
      status: OrderStatus.PENDING,
      createdAt: minutesAgo(10, now),
      callbackAt: null,
      attemptCount: 0,
      total: 300,
      note: 'nouvelle (gros montant)',
    },
  ]

  const created: Array<Spec & { id: string }> = []
  for (const s of specs) {
    const row = await prisma.order.create({
      data: {
        tenantId: tenant.id,
        externalNumber: `${TAG}-${s.letter}`,
        customerName: `${TAG} ${s.letter}`,
        customerPhone: `+21622${String(100000 + s.letter.charCodeAt(0)).slice(-6)}`,
        shippingAddress: 'Tunis',
        shippingCity: 'Tunis',
        status: s.status,
        isCod: true,
        currency: 'TND',
        shippingFee: new Prisma.Decimal(0),
        total: new Prisma.Decimal(s.total),
        lines: [{ title: `Item ${s.letter}`, quantity: 1, unitPrice: s.total }],
        createdAt: s.createdAt,
        callbackAt: s.callbackAt,
        attemptCount: s.attemptCount,
        source: 'manual',
      },
    })
    created.push({ ...s, id: row.id })
  }

  const eligible = created.filter((o) => isEligible(o, now))

  const defaultSettings: TenantConfirmationSettingsDto = {
    ...DEFAULT_CONFIRMATION_SETTINGS,
    slaHours: 24,
    callbackLatenessCapHours: 2,
    prioritizeEnabled: true,
    priorityOrder: DEFAULT_PRIORITY_ORDER.map((i) => ({ ...i, params: { ...i.params } })),
  }

  const amountFirstOrder: PriorityOrderItem[] = [
    { key: 'amount', enabled: true },
    { key: 'callbacks', enabled: true, params: { lateCapHours: 2 } },
    { key: 'new_orders', enabled: true },
    { key: 'sla_waiting', enabled: true, params: { slaHours: 24 } },
    { key: 'retries', enabled: true },
    { key: 'store', enabled: true },
  ]
  const amountFirstSettings: TenantConfirmationSettingsDto = {
    ...defaultSettings,
    priorityOrder: amountFirstOrder,
  }

  console.log(`\nTenant: ${tenant.slug} (dedicated test — not Vea)`)
  console.log(`Now: ${now.toISOString()}`)
  console.log('G excluded from eligible:', !eligible.some((o) => o.letter === 'G') ? 'YES' : 'NO')

  const okDefault = runScenario(
    'Ordre recommandé (défaut)',
    eligible,
    defaultSettings,
    now,
    ['A', 'B', 'D', 'E', 'F', 'H', 'C'],
  )
  const okAmount = runScenario(
    'Montant élevé en #1',
    eligible,
    amountFirstSettings,
    now,
    ['H', 'B', 'E', 'C', 'F', 'A', 'D'],
  )

  const idxDefault = (l: string) =>
    sortClaimCandidates(eligible, defaultSettings, now)
      .map((o) => o.letter)
      .indexOf(l)
  console.log(
    '\nInvariant défaut F < H < C:',
    idxDefault('F') < idxDefault('H') && idxDefault('H') < idxDefault('C') ? 'YES' : 'NO',
  )

  if (!okDefault || !okAmount) process.exitCode = 1
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
