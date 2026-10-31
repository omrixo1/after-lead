/**
 * Perf Accueil : seed 50 000 commandes (tenant jetable) + mesure de
 * GET /dashboard/overview (service appelé directement, 5 runs, p95).
 * Usage : npm run dashboard:perf  (doit pointer vers *_test local)
 * Le tenant jetable est supprimé à la fin (commandes en cascade).
 */
import { OrderStatus, PrismaClient } from '@prisma/client'

import { DashboardService } from '../src/dashboard/dashboard.service'
import { assertTestDatabase } from './lib/assert-test-db'

assertTestDatabase(process.env.DATABASE_URL ?? process.env.DIRECT_URL, {
  label: 'dashboard-perf',
})

const prisma = new PrismaClient()
const COUNT = Number(process.env.PERF_ORDERS ?? 50_000)
const DAY = 86_400_000

async function main() {
  const stamp = Date.now()
  const tenant = await prisma.tenant.create({
    data: { name: `Perf Dashboard ${stamp}`, slug: `perf-dash-${stamp}` },
  })
  console.log(`tenant jetable : ${tenant.id}`)
  try {
    const statuses = [
      OrderStatus.PENDING, OrderStatus.CONFIRMED, OrderStatus.SHIPPED,
      OrderStatus.DELIVERED, OrderStatus.PAID, OrderStatus.RETURNED,
      OrderStatus.CANCELLED, OrderStatus.OUT_FOR_DELIVERY,
    ]
    const govs = ['Tunis', 'Ariana', 'Sfax', 'Sousse', 'Nabeul']
    for (let i = 0; i < COUNT; i += 1000) {
      const n = Math.min(1000, COUNT - i)
      await prisma.order.createMany({
        data: Array.from({ length: n }, (_, j) => {
          const k = i + j
          const status = statuses[k % statuses.length]!
          return {
            tenantId: tenant.id,
            source: 'perf-seed',
            externalId: `perf-${k}`,
            status,
            currency: 'TND',
            total: 40 + (k % 120),
            shippingFee: 7,
            deliveryFee: k % 3 === 0 ? null : 7,
            isCod: true,
            customerName: `Client ${k % 5000}`,
            customerPhone: `+216${20_000_000 + (k % 5000)}`,
            shippingGov: govs[k % govs.length],
            carrier: k % 2 ? 'intigo' : 'shipper',
            confirmedAt: status === OrderStatus.PENDING ? null : new Date(Date.now() - (k % 89) * DAY),
            lines: [{ title: `Produit ${k % 40}`, sku: `SKU-${k % 40}`, quantity: 1 + (k % 3), unitPrice: 40 }],
            createdAt: new Date(Date.now() - (k % 90) * DAY),
          }
        }),
      })
    }
    const orders = await prisma.order.findMany({
      where: { tenantId: tenant.id },
      select: { id: true, createdAt: true },
      take: COUNT,
    })
    for (let i = 0; i < orders.length; i += 1000) {
      const batch = orders.slice(i, i + 1000)
      await prisma.orderStatusHistory.createMany({
        data: batch.map((o, j) => ({
          orderId: o.id,
          toStatus: (i + j) % 3 === 0 ? OrderStatus.DELIVERED : OrderStatus.CONFIRMED,
          enteredAt: new Date(o.createdAt.getTime() + DAY),
        })),
      })
    }
    console.log(`seed terminé : ${COUNT} commandes + ${orders.length} lignes d’historique`)

    const filters = {
      preset: '30d' as const,
      from: new Date(Date.now() - 30 * DAY),
      to: new Date(Date.now() + DAY),
      dateBase: 'created' as const,
      memberIds: [],
      connectionId: null,
      provider: null,
    }
    // Instance fraîche à chaque run (cache 60 s vide), warm-up exclu.
    const runOnce = async () => {
      const service = new DashboardService(prisma as never)
      const t0 = Date.now()
      await service.getOverview({ tenantId: tenant.id, filters, actorUserId: 'perf', actorRole: 'OWNER' })
      return Date.now() - t0
    }
    await runOnce()
    const times: number[] = []
    for (let run = 0; run < 5; run += 1) times.push(await runOnce())
    const sorted = [...times].sort((a, b) => a - b)
    const p95 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))]!
    console.log(`overview ×5 (froid, hors warm-up) : ${times.join(' ms, ')} ms — p95 ≈ ${p95} ms (cible < 500 ms)`)
    const cached = new DashboardService(prisma as never)
    await cached.getOverview({ tenantId: tenant.id, filters, actorUserId: 'perf', actorRole: 'OWNER' })
    const t0 = Date.now()
    await cached.getOverview({ tenantId: tenant.id, filters, actorUserId: 'perf', actorRole: 'OWNER' })
    console.log(`overview en cache (60 s) : ${Date.now() - t0} ms`)
  } finally {
    await prisma.tenant.delete({ where: { id: tenant.id } }).catch(() => undefined)
    console.log('tenant jetable supprimé')
    await prisma.$disconnect()
  }
}

main().catch((err) => {
  console.error(err)
  process.exitCode = 1
})
